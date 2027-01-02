package ondapixel

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestStoreLazyAndFolders(t *testing.T) {
	dir := t.TempDir()
	s := NewStoreAt(dir)

	// NewStoreAt must NOT touch disk.
	if _, err := os.Stat(filepath.Join(dir, dataFileName)); !os.IsNotExist(err) {
		t.Fatal("expected JSON file not to exist before first write")
	}

	movieDir := filepath.Join(dir, "Movies")
	seriesDir := filepath.Join(dir, "Series")
	if err := os.MkdirAll(movieDir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(seriesDir, 0755); err != nil {
		t.Fatal(err)
	}

	if err := s.AddFolder("movie", movieDir); err != nil {
		t.Fatalf("AddFolder movie failed: %v", err)
	}
	// Duplicate should be ignored.
	if err := s.AddFolder("movie", movieDir); err != nil {
		t.Fatalf("duplicate AddFolder failed: %v", err)
	}
	if err := s.AddFolder("series", seriesDir); err != nil {
		t.Fatalf("AddFolder series failed: %v", err)
	}

	folders, err := s.GetFolders("movie")
	if err != nil || len(folders) != 1 {
		t.Fatalf("expected 1 movie folder, got %v (err=%v)", folders, err)
	}

	// Reload from disk with a new Store instance.
	s2 := NewStoreAt(dir)
	snap, err := s2.Snapshot()
	if err != nil {
		t.Fatalf("Snapshot failed: %v", err)
	}
	if len(snap.MovieFolders) != 1 || len(snap.SeriesFolders) != 1 {
		t.Fatalf("unexpected folders after reload: %+v", snap)
	}

	if err := s2.RemoveFolder("movie", movieDir); err != nil {
		t.Fatalf("RemoveFolder failed: %v", err)
	}
	folders, _ = s2.GetFolders("movie")
	if len(folders) != 0 {
		t.Fatalf("expected 0 movie folders after remove, got %v", folders)
	}
}

func TestCleanMovieTitleAndEpisodeParse(t *testing.T) {
	title, year := cleanMovieTitle("O.Agente.Secreto.2025.1080p.WEB-DL.DUAL")
	if title != "O Agente Secreto" || year != "2025" {
		t.Fatalf("got title=%q year=%q", title, year)
	}

	s, e := parseEpisodeInfo("Severance.S02E03.1080p.mkv")
	if s != 2 || e != 3 {
		t.Fatalf("expected S02E03, got S%02dE%02d", s, e)
	}
	s, e = parseEpisodeInfo("Show.1x07.mp4")
	if s != 1 || e != 7 {
		t.Fatalf("expected S01E07, got S%02dE%02d", s, e)
	}
	s, e = parseEpisodeInfo("Anime Ep 12.mkv")
	if s != 1 || e != 12 {
		t.Fatalf("expected S01E12, got S%02dE%02d", s, e)
	}
}

func TestPickBestMovieMatch(t *testing.T) {
	candidates := []tmdbMovieCandidate{
		{ID: 1, Title: "O Agente Secreto", ReleaseDate: "1996-01-01", VoteCount: 20, Popularity: 2},
		{ID: 2, Title: "O Agente Secreto", ReleaseDate: "2025-11-06", VoteCount: 150, Popularity: 25},
	}
	best, ok := pickBestMovieMatch(candidates, "O Agente Secreto", "", "2025")
	if !ok || best.ID != 2 {
		t.Fatalf("expected id=2, got ok=%v best=%+v", ok, best)
	}
}

func TestScanProgressAllowedPathAndThumbs(t *testing.T) {
	dir := t.TempDir()
	movieDir := filepath.Join(dir, "Movies")
	seriesDir := filepath.Join(dir, "Series", "Severance")
	if err := os.MkdirAll(movieDir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(seriesDir, 0755); err != nil {
		t.Fatal(err)
	}

	// Create a valid 51 MB sparse movie file and a small junk file (<50 MB).
	moviePath := filepath.Join(movieDir, "Matrix.1999.1080p.mkv")
	mf, err := os.Create(moviePath)
	if err != nil {
		t.Fatal(err)
	}
	if err := mf.Truncate(51 * 1024 * 1024); err != nil {
		mf.Close()
		t.Fatal(err)
	}
	mf.Close()

	junkPath := filepath.Join(movieDir, "sample.mp4")
	if err := os.WriteFile(junkPath, []byte("tiny"), 0644); err != nil {
		t.Fatal(err)
	}

	epPath := filepath.Join(seriesDir, "Severance.S01E01.mkv")
	if err := os.WriteFile(epPath, []byte("episode-data"), 0644); err != nil {
		t.Fatal(err)
	}

	s := NewStoreAt(dir)
	if err := s.AddFolder("movie", movieDir); err != nil {
		t.Fatal(err)
	}
	if err := s.AddFolder("series", filepath.Join(dir, "Series")); err != nil {
		t.Fatal(err)
	}

	changed, err := s.ScanAll()
	if err != nil || !changed {
		t.Fatalf("ScanAll failed: changed=%v err=%v", changed, err)
	}

	movies, err := s.GetAllMovies()
	if err != nil || len(movies) != 1 {
		t.Fatalf("expected 1 movie (junk filtered), got %+v err=%v", movies, err)
	}
	if movies[0].Title != "Matrix" || movies[0].ReleaseDate != "1999" {
		t.Fatalf("unexpected movie metadata: %+v", movies[0])
	}

	series, err := s.GetAllSeries()
	if err != nil || len(series) != 1 || len(series[0].Seasons) != 1 || len(series[0].Seasons[0].Episodes) != 1 {
		t.Fatalf("unexpected series structure: %+v err=%v", series, err)
	}
	ep := series[0].Seasons[0].Episodes[0]

	if !s.IsAllowedMediaPath(moviePath) || !s.IsAllowedMediaPath(epPath) {
		t.Fatal("expected registered media paths to be allowed")
	}
	if s.IsAllowedMediaPath(filepath.Join(dir, "secret.mkv")) {
		t.Fatal("expected unregistered path to be denied")
	}

	if err := s.SaveMovieProgress(movies[0].ID, 120, 7200); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveEpisodeProgress(ep.ID, 45, 3000); err != nil {
		t.Fatal(err)
	}
	updatedMovie, _ := s.GetMovieByID(movies[0].ID)
	if updatedMovie.CurrentTime != 120 || updatedMovie.Duration != 7200 {
		t.Fatalf("unexpected saved movie progress: %+v", updatedMovie)
	}

	// Thumbnail validation and persistence.
	imgBytes := []byte("fake-jpeg-bytes")
	dataURL := "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(imgBytes)
	thumbURL, err := s.SaveEpisodeThumbnail(ep.ID, dataURL)
	if err != nil || thumbURL == "" {
		t.Fatalf("SaveEpisodeThumbnail failed: url=%q err=%v", thumbURL, err)
	}
	if _, err := s.ThumbFilePath("../evil.jpg"); err == nil {
		t.Fatal("expected traversal thumbnail name to be rejected")
	}
	validThumb, err := s.ThumbFilePath("ep_1.jpg")
	if err != nil || filepath.Base(validThumb) != "ep_1.jpg" {
		t.Fatalf("expected valid thumb path, got %q err=%v", validThumb, err)
	}
}

func TestBrowseFolders(t *testing.T) {
	dir := t.TempDir()
	sub := filepath.Join(dir, "Filmes")
	hidden := filepath.Join(dir, ".hidden")
	if err := os.MkdirAll(sub, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(hidden, 0755); err != nil {
		t.Fatal(err)
	}

	root, err := BrowseFolders("")
	if err != nil || !root.IsRoot || len(root.Entries) == 0 {
		t.Fatalf("expected non-empty root listing, got %+v err=%v", root, err)
	}

	listing, err := BrowseFolders(dir)
	if err != nil {
		t.Fatalf("BrowseFolders failed: %v", err)
	}
	if listing.IsRoot || len(listing.Entries) != 1 || listing.Entries[0].Name != "Filmes" {
		t.Fatalf("expected only Filmes entry (hidden skipped), got %+v", listing)
	}
}

func TestLoopbackStreamServer(t *testing.T) {
	dir := t.TempDir()
	epPath := filepath.Join(dir, "video.mp4")
	payload := []byte("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ")
	if err := os.WriteFile(epPath, payload, 0644); err != nil {
		t.Fatal(err)
	}

	s := NewStoreAt(dir)
	defer s.ShutdownStreamServer(context.Background())

	s.mu.Lock()
	_ = s.ensureLoadedLocked()
	s.data.Movies = append(s.data.Movies, Movie{ID: 1, Title: "Test", FilePath: epPath})
	s.mu.Unlock()

	baseURL, err := s.EnsureStreamServer()
	if err != nil || baseURL == "" {
		t.Fatalf("EnsureStreamServer failed: url=%q err=%v", baseURL, err)
	}

	// Range request must return 206 Partial Content.
	req, _ := http.NewRequest(http.MethodGet, baseURL+"/stream?path="+url.QueryEscape(epPath), nil)
	req.Header.Set("Range", "bytes=0-9")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusPartialContent || string(body) != "0123456789" {
		t.Fatalf("expected 206 and first 10 bytes, got status=%d body=%q", resp.StatusCode, string(body))
	}

	// Disallowed path must return 403 Forbidden.
	forbResp, err := http.Get(baseURL + "/stream?path=" + url.QueryEscape(filepath.Join(dir, "nope.mp4")))
	if err != nil {
		t.Fatal(err)
	}
	forbResp.Body.Close()
	if forbResp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for unregistered path, got %d", forbResp.StatusCode)
	}

	// Thumbnail endpoint must serve saved JPEG.
	dataURL := "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString([]byte("jpgdata"))
	thumbRel, err := s.SaveEpisodeThumbnail(1, dataURL)
	if err != nil {
		t.Fatal(err)
	}
	thumbResp, err := http.Get(baseURL + thumbRel)
	if err != nil {
		t.Fatal(err)
	}
	thumbBody, _ := io.ReadAll(thumbResp.Body)
	thumbResp.Body.Close()
	if thumbResp.StatusCode != http.StatusOK || string(thumbBody) != "jpgdata" {
		t.Fatalf("expected 200 and jpgdata, got status=%d body=%q", thumbResp.StatusCode, string(thumbBody))
	}

	// Subtitle endpoint must convert .srt (including Latin-1 PT-BR accents) to WebVTT.
	srtLatin1 := []byte("1\r\n00:00:01,250 --> 00:00:03,500\r\nOl\xe1, aten\xe7\xe3o!\r\n")
	srtPath := filepath.Join(dir, "video.pt-BR.srt")
	if err := os.WriteFile(srtPath, srtLatin1, 0644); err != nil {
		t.Fatal(err)
	}
	subs, err := s.ListSubtitles(epPath)
	if err != nil || len(subs) != 1 || subs[0].Language != "pt-BR" {
		t.Fatalf("expected 1 pt-BR subtitle, got %+v err=%v", subs, err)
	}
	subResp, err := http.Get(baseURL + "/subtitle?path=" + url.QueryEscape(srtPath))
	if err != nil {
		t.Fatal(err)
	}
	subBody, _ := io.ReadAll(subResp.Body)
	subResp.Body.Close()
	subText := string(subBody)
	if subResp.StatusCode != http.StatusOK || !strings.HasPrefix(subText, "WEBVTT") || !strings.Contains(subText, "00:00:01.250 --> 00:00:03.500") || !strings.Contains(subText, "Olá, atenção!") {
		t.Fatalf("unexpected WebVTT output (status=%d): %q", subResp.StatusCode, subText)
	}

	// Disallowed subtitle outside registered movie directory must return 403.
	outsideDir := t.TempDir()
	outsideSub := filepath.Join(outsideDir, "evil.srt")
	if err := os.WriteFile(outsideSub, []byte("1\n00:00:00,000 --> 00:00:01,000\nhi\n"), 0644); err != nil {
		t.Fatal(err)
	}
	badSubResp, err := http.Get(baseURL + "/subtitle?path=" + url.QueryEscape(outsideSub))
	if err != nil {
		t.Fatal(err)
	}
	badSubResp.Body.Close()
	if badSubResp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for outside subtitle, got %d", badSubResp.StatusCode)
	}
}

func ebmlElem(id uint64, payload []byte) []byte {
	var idBytes []byte
	tmp := id
	for tmp > 0 {
		idBytes = append([]byte{byte(tmp & 0xFF)}, idBytes...)
		tmp >>= 8
	}
	sz := len(payload)
	var szBytes []byte
	if sz < 127 {
		szBytes = []byte{byte(0x80 | sz)}
	} else {
		szBytes = []byte{byte(0x40 | (sz >> 8)), byte(sz & 0xFF)}
	}
	var out bytes.Buffer
	out.Write(idBytes)
	out.Write(szBytes)
	out.Write(payload)
	return out.Bytes()
}

func ebmlUint(id uint64, val uint64) []byte {
	var b [8]byte
	binary.BigEndian.PutUint64(b[:], val)
	i := 0
	for i < 7 && b[i] == 0 {
		i++
	}
	return ebmlElem(id, b[i:])
}

func ebmlStr(id uint64, s string) []byte {
	return ebmlElem(id, []byte(s))
}

func buildSimpleBlock(trackNum byte, relMs int16, text string) []byte {
	var b bytes.Buffer
	b.WriteByte(0x80 | trackNum)
	var tb [2]byte
	binary.BigEndian.PutUint16(tb[:], uint16(relMs))
	b.Write(tb[:])
	b.WriteByte(0x00) // flags
	b.WriteString(text)
	return b.Bytes()
}

func TestSyntheticMKVProbeExtractAndPatch(t *testing.T) {
	infoElem := ebmlElem(ebmlIDInfo, ebmlUint(ebmlIDTimestampScale, 1000000))

	videoTrack := ebmlElem(ebmlIDTrackEntry, bytes.Join([][]byte{
		ebmlUint(ebmlIDTrackNumber, 1),
		ebmlUint(ebmlIDTrackType, 1),
		ebmlStr(ebmlIDCodecID, "V_MPEG4/ISO/AVC"),
		ebmlElem(ebmlIDVideo, append(ebmlUint(ebmlIDPixelWidth, 1920), ebmlUint(ebmlIDPixelHeight, 1080)...)),
	}, nil))
	audioTrack1 := ebmlElem(ebmlIDTrackEntry, bytes.Join([][]byte{
		ebmlUint(ebmlIDTrackNumber, 2),
		ebmlUint(ebmlIDTrackType, 2),
		ebmlStr(ebmlIDCodecID, "A_EAC3"),
		ebmlStr(ebmlIDLanguageBCP47, "pt-BR"),
		ebmlStr(ebmlIDName, "PT-BR 5.1"),
		ebmlElem(ebmlIDAudio, ebmlUint(ebmlIDChannels, 6)),
	}, nil))
	audioTrack2 := ebmlElem(ebmlIDTrackEntry, bytes.Join([][]byte{
		ebmlUint(ebmlIDTrackNumber, 3),
		ebmlUint(ebmlIDTrackType, 2),
		ebmlStr(ebmlIDCodecID, "A_AAC"),
		ebmlStr(ebmlIDLanguageBCP47, "en-US"),
		ebmlStr(ebmlIDName, "Inglês 5.1"),
		ebmlElem(ebmlIDAudio, ebmlUint(ebmlIDChannels, 6)),
	}, nil))
	subTrackUTF8 := ebmlElem(ebmlIDTrackEntry, bytes.Join([][]byte{
		ebmlUint(ebmlIDTrackNumber, 4),
		ebmlUint(ebmlIDTrackType, 17),
		ebmlStr(ebmlIDCodecID, "S_TEXT/UTF8"),
		ebmlStr(ebmlIDLanguageBCP47, "pt-BR"),
		ebmlStr(ebmlIDName, "PT-BR FULL"),
	}, nil))
	subTrackASS := ebmlElem(ebmlIDTrackEntry, bytes.Join([][]byte{
		ebmlUint(ebmlIDTrackNumber, 5),
		ebmlUint(ebmlIDTrackType, 17),
		ebmlStr(ebmlIDCodecID, "S_TEXT/ASS"),
		ebmlStr(ebmlIDLanguageBCP47, "en"),
		ebmlStr(ebmlIDName, "EN ASS"),
	}, nil))

	tracksElem := ebmlElem(ebmlIDTracks, bytes.Join([][]byte{
		videoTrack, audioTrack1, audioTrack2, subTrackUTF8, subTrackASS,
	}, nil))

	blockGrp := ebmlElem(ebmlIDBlockGroup, bytes.Join([][]byte{
		ebmlElem(ebmlIDBlock, buildSimpleBlock(4, 1500, "Olá, multiverso!")),
		ebmlUint(ebmlIDBlockDuration, 2500),
	}, nil))
	assBlock := ebmlElem(ebmlIDSimpleBlock, buildSimpleBlock(5, 2000, "0,0,Default,,0,0,0,,{\\i1}Hello\\Nworld"))
	clusterElem := ebmlElem(ebmlIDCluster, bytes.Join([][]byte{
		ebmlUint(ebmlIDClusterTime, 10000),
		blockGrp,
		assBlock,
	}, nil))

	var mkvBuf bytes.Buffer
	mkvBuf.Write(ebmlElem(ebmlIDHeader, ebmlStr(0x4282, "matroska")))
	mkvBuf.Write(ebmlElem(ebmlIDSegment, bytes.Join([][]byte{infoElem, tracksElem, clusterElem}, nil)))

	dir := t.TempDir()
	mkvPath := filepath.Join(dir, "movie.mkv")
	if err := os.WriteFile(mkvPath, mkvBuf.Bytes(), 0644); err != nil {
		t.Fatal(err)
	}

	probe, err := ProbeMKVTracks(mkvPath)
	if err != nil {
		t.Fatalf("ProbeMKVTracks failed: %v", err)
	}
	if probe.VideoWidth != 1920 || probe.VideoHeight != 1080 || probe.VideoCodec != "H.264" {
		t.Fatalf("unexpected video info: %+v", probe)
	}
	if len(probe.AudioTracks) != 2 || len(probe.Subtitles) != 2 {
		t.Fatalf("expected 2 audio + 2 subs, got audio=%d subs=%d", len(probe.AudioTracks), len(probe.Subtitles))
	}

	vttUTF8, err := ExtractMKVSubtitleVTT(mkvPath, 4)
	if err != nil || !strings.Contains(vttUTF8, "00:00:11.500 --> 00:00:14.000") || !strings.Contains(vttUTF8, "Olá, multiverso!") {
		t.Fatalf("unexpected UTF8 VTT (err=%v): %q", err, vttUTF8)
	}
	vttASS, err := ExtractMKVSubtitleVTT(mkvPath, 5)
	if err != nil || !strings.Contains(vttASS, "00:00:12.000") || !strings.Contains(vttASS, "Hello\nworld") {
		t.Fatalf("unexpected ASS VTT (err=%v): %q", err, vttASS)
	}

	// Verify PatchedMKVReader changes only TrackType byte of unselected audio track (track 2 -> 0x11).
	var hideOff int64
	for _, rt := range probe.RawTracks {
		if rt.TrackNumber == 2 {
			hideOff = rt.TrackTypeOffset
		}
	}
	f, err := os.Open(mkvPath)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	patched, err := io.ReadAll(NewPatchedMKVReader(f, int64(mkvBuf.Len()), []int64{hideOff}))
	if err != nil {
		t.Fatal(err)
	}
	if len(patched) != mkvBuf.Len() || patched[hideOff] != 0x11 || mkvBuf.Bytes()[hideOff] != 0x02 {
		t.Fatalf("patched byte check failed at offset %d", hideOff)
	}

	// Verify HTTP endpoints /subtitle?video=&track= and /stream?audioTrack=
	s := NewStoreAt(dir)
	defer s.ShutdownStreamServer(context.Background())
	s.mu.Lock()
	_ = s.ensureLoadedLocked()
	s.data.Movies = append(s.data.Movies, Movie{ID: 1, Title: "MKV", FilePath: mkvPath})
	s.mu.Unlock()

	baseURL, err := s.EnsureStreamServer()
	if err != nil {
		t.Fatal(err)
	}
	subResp, err := http.Get(baseURL + "/subtitle?video=" + url.QueryEscape(mkvPath) + "&track=4")
	if err != nil {
		t.Fatal(err)
	}
	subBody, _ := io.ReadAll(subResp.Body)
	subResp.Body.Close()
	if subResp.StatusCode != http.StatusOK || !strings.Contains(string(subBody), "Olá, multiverso!") {
		t.Fatalf("HTTP embedded subtitle failed: status=%d body=%q", subResp.StatusCode, string(subBody))
	}

	streamResp, err := http.Get(baseURL + "/stream?path=" + url.QueryEscape(mkvPath) + "&audioTrack=3")
	if err != nil {
		t.Fatal(err)
	}
	streamBody, _ := io.ReadAll(streamResp.Body)
	streamResp.Body.Close()
	if streamResp.StatusCode != http.StatusOK || streamBody[hideOff] != 0x11 {
		t.Fatalf("HTTP patched stream failed: status=%d byte=%x", streamResp.StatusCode, streamBody[hideOff])
	}
}
