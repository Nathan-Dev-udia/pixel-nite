package ondapixel

import (
	"bufio"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/appdata"
)

// DefaultTMDBAPIKey can be injected at build time via:
// -ldflags "-X pixelnite/internal/ondapixel.DefaultTMDBAPIKey=..."
var DefaultTMDBAPIKey = ""

const (
	dataFileName      = "ondapixel-media.json"
	thumbsDirName     = "ondapixel-thumbs"
	maxThumbnailBytes = 2 * 1024 * 1024 // 2 MB
)

var reThumbFile = regexp.MustCompile(`^ep_\d+\.jpg$`)

type seriesRecord struct {
	ID           int     `json:"id"`
	TMDBID       int     `json:"tmdb_id"`
	Title        string  `json:"title"`
	Overview     string  `json:"overview"`
	PosterPath   string  `json:"poster_path"`
	BackdropPath string  `json:"backdrop_path"`
	Rating       float64 `json:"rating"`
	Genres       string  `json:"genres"`
	ReleaseYear  string  `json:"release_year"`
	Cast         string  `json:"cast"`
	UpdatedAt    string  `json:"updated_at"`
}

type storeData struct {
	NextMovieID   int            `json:"next_movie_id"`
	NextSeriesID  int            `json:"next_series_id"`
	NextEpisodeID int            `json:"next_episode_id"`
	TMDBApiKey    string         `json:"tmdb_api_key,omitempty"`
	MovieFolders  []string       `json:"movie_folders"`
	SeriesFolders []string       `json:"series_folders"`
	Movies        []Movie        `json:"movies"`
	Series        []seriesRecord `json:"series"`
	Episodes      []Episode      `json:"episodes"`
}

// Store persists OndaPixel Media metadata and playback progress in a single JSON file.
// Initialization is completely lazy: NewStore performs zero disk I/O.
type Store struct {
	mu             sync.Mutex
	baseDir        string
	dataPath       string
	thumbsDir      string
	loaded         bool
	data           storeData
	streamListener net.Listener
	streamServer   *http.Server
	streamBaseURL  string
	mkvProbeCache  map[string]mkvProbeResult
	mkvSubCache    map[string]string
	mkvSubOrder    []string
}

// NewStore creates a lazy store rooted at appdata.Dir().
func NewStore() *Store {
	return NewStoreAt(appdata.Dir())
}

// NewStoreAt creates a lazy store rooted at an explicit directory (useful for tests).
func NewStoreAt(baseDir string) *Store {
	clean := filepath.Clean(baseDir)
	return &Store{
		baseDir:       clean,
		dataPath:      filepath.Join(clean, dataFileName),
		thumbsDir:     filepath.Join(clean, thumbsDirName),
		mkvProbeCache: make(map[string]mkvProbeResult),
		mkvSubCache:   make(map[string]string),
	}
}

func fileCacheKey(filePath string) string {
	key := normalizePathKey(filePath)
	if info, err := os.Stat(filePath); err == nil {
		return fmt.Sprintf("%s|%d|%d", key, info.ModTime().UnixNano(), info.Size())
	}
	return key
}

func (s *Store) getMKVProbeCached(filePath string) (mkvProbeResult, error) {
	ck := fileCacheKey(filePath)
	s.mu.Lock()
	if s.mkvProbeCache == nil {
		s.mkvProbeCache = make(map[string]mkvProbeResult)
	}
	if cached, ok := s.mkvProbeCache[ck]; ok {
		s.mu.Unlock()
		return cached, nil
	}
	s.mu.Unlock()

	res, err := ProbeMKVTracks(filePath)
	if err != nil {
		return mkvProbeResult{}, err
	}

	s.mu.Lock()
	if s.mkvProbeCache == nil {
		s.mkvProbeCache = make(map[string]mkvProbeResult)
	}
	if len(s.mkvProbeCache) > 32 {
		s.mkvProbeCache = make(map[string]mkvProbeResult)
	}
	s.mkvProbeCache[ck] = res
	s.mu.Unlock()
	return res, nil
}

// GetMKVSubtitleVTT extracts (or returns cached) WebVTT for an embedded MKV subtitle track.
func (s *Store) GetMKVSubtitleVTT(filePath string, trackNumber int) (string, error) {
	ck := fmt.Sprintf("%s|t%d", fileCacheKey(filePath), trackNumber)
	s.mu.Lock()
	if s.mkvSubCache == nil {
		s.mkvSubCache = make(map[string]string)
	}
	if cached, ok := s.mkvSubCache[ck]; ok {
		s.mu.Unlock()
		return cached, nil
	}
	s.mu.Unlock()

	vtt, err := ExtractMKVSubtitleVTT(filePath, trackNumber)
	if err != nil {
		return "", err
	}

	s.mu.Lock()
	if s.mkvSubCache == nil {
		s.mkvSubCache = make(map[string]string)
	}
	if _, exists := s.mkvSubCache[ck]; !exists {
		if len(s.mkvSubOrder) >= 8 {
			oldest := s.mkvSubOrder[0]
			s.mkvSubOrder = s.mkvSubOrder[1:]
			delete(s.mkvSubCache, oldest)
		}
		s.mkvSubOrder = append(s.mkvSubOrder, ck)
	}
	s.mkvSubCache[ck] = vtt
	s.mu.Unlock()
	return vtt, nil
}

// ProbeMediaTracks combines external subtitles with embedded MKV audio, subtitles, and video resolution/codec.
func (s *Store) ProbeMediaTracks(videoPath string) (MediaTracksInfo, error) {
	if !s.IsAllowedMediaPath(videoPath) {
		return MediaTracksInfo{}, errors.New("acesso negado para faixas deste arquivo")
	}

	out := MediaTracksInfo{
		AudioTracks:     []AudioTrackInfo{},
		Subtitles:       []SubtitleTrack{},
		FFmpegAvailable: FFmpegAvailable(),
	}

	if extSubs, err := s.ListSubtitles(videoPath); err == nil && len(extSubs) > 0 {
		out.Subtitles = append(out.Subtitles, extSubs...)
	}

	if isMatroskaExt(filepath.Ext(videoPath)) {
		if probe, err := s.getMKVProbeCached(videoPath); err == nil {
			if len(probe.AudioTracks) > 0 {
				out.AudioTracks = append(out.AudioTracks, probe.AudioTracks...)
			}
			if len(probe.Subtitles) > 0 {
				out.Subtitles = append(out.Subtitles, probe.Subtitles...)
			}
			out.VideoWidth = probe.VideoWidth
			out.VideoHeight = probe.VideoHeight
			out.VideoCodec = probe.VideoCodec
		}
	}

	return out, nil
}

func (s *Store) ensureLoadedLocked() error {
	if s.loaded {
		return nil
	}

	s.data = storeData{
		NextMovieID:   1,
		NextSeriesID:  1,
		NextEpisodeID: 1,
		MovieFolders:  []string{},
		SeriesFolders: []string{},
		Movies:        []Movie{},
		Series:        []seriesRecord{},
		Episodes:      []Episode{},
	}

	raw, err := os.ReadFile(s.dataPath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			s.loaded = true
			return nil
		}
		return fmt.Errorf("erro ao ler biblioteca OndaPixel: %w", err)
	}

	if len(strings.TrimSpace(string(raw))) > 0 {
		if err := json.Unmarshal(raw, &s.data); err != nil {
			return fmt.Errorf("erro ao interpretar biblioteca OndaPixel: %w", err)
		}
	}

	if s.data.MovieFolders == nil {
		s.data.MovieFolders = []string{}
	}
	if s.data.SeriesFolders == nil {
		s.data.SeriesFolders = []string{}
	}
	if s.data.Movies == nil {
		s.data.Movies = []Movie{}
	}
	if s.data.Series == nil {
		s.data.Series = []seriesRecord{}
	}
	if s.data.Episodes == nil {
		s.data.Episodes = []Episode{}
	}

	// Ensure monotonic ID counters even after manual edits.
	for _, m := range s.data.Movies {
		if m.ID >= s.data.NextMovieID {
			s.data.NextMovieID = m.ID + 1
		}
	}
	for _, sr := range s.data.Series {
		if sr.ID >= s.data.NextSeriesID {
			s.data.NextSeriesID = sr.ID + 1
		}
	}
	for _, ep := range s.data.Episodes {
		if ep.ID >= s.data.NextEpisodeID {
			s.data.NextEpisodeID = ep.ID + 1
		}
	}
	if s.data.NextMovieID <= 0 {
		s.data.NextMovieID = 1
	}
	if s.data.NextSeriesID <= 0 {
		s.data.NextSeriesID = 1
	}
	if s.data.NextEpisodeID <= 0 {
		s.data.NextEpisodeID = 1
	}

	s.loaded = true
	return nil
}

func (s *Store) saveLocked() error {
	if err := os.MkdirAll(s.baseDir, 0755); err != nil {
		return fmt.Errorf("erro ao criar diretório de dados OndaPixel: %w", err)
	}
	payload, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return fmt.Errorf("erro ao serializar biblioteca OndaPixel: %w", err)
	}
	tmp := s.dataPath + ".tmp"
	if err := os.WriteFile(tmp, payload, 0644); err != nil {
		return fmt.Errorf("erro ao gravar arquivo temporário OndaPixel: %w", err)
	}
	if err := os.Rename(tmp, s.dataPath); err != nil {
		_ = os.Remove(tmp)
		return fmt.Errorf("erro ao salvar biblioteca OndaPixel: %w", err)
	}
	return nil
}

func normalizeMediaType(mediaType string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(mediaType)) {
	case "movie", "movies", "filme", "filmes":
		return "movie", nil
	case "series", "serie", "série", "séries":
		return "series", nil
	default:
		return "", fmt.Errorf("tipo de mídia inválido: %s", mediaType)
	}
}

func normalizePathKey(p string) string {
	clean := filepath.Clean(strings.TrimSpace(p))
	if runtime.GOOS == "windows" {
		return strings.ToLower(clean)
	}
	return clean
}

// Snapshot returns the full library snapshot including movies, grouped series, folders, TMDB status, and loopback stream URL.
func (s *Store) Snapshot() (LibrarySnapshot, error) {
	streamBaseURL, _ := s.EnsureStreamServer()

	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return LibrarySnapshot{}, err
	}

	movies := make([]Movie, len(s.data.Movies))
	copy(movies, s.data.Movies)
	sort.SliceStable(movies, func(i, j int) bool {
		return strings.ToLower(movies[i].Title) < strings.ToLower(movies[j].Title)
	})

	series := s.buildGroupedSeriesLocked()
	mf := append([]string(nil), s.data.MovieFolders...)
	sf := append([]string(nil), s.data.SeriesFolders...)
	if mf == nil {
		mf = []string{}
	}
	if sf == nil {
		sf = []string{}
	}
	key, source := s.resolveTMDBApiKeyLocked()

	return LibrarySnapshot{
		Movies:        movies,
		Series:        series,
		MovieFolders:  mf,
		SeriesFolders: sf,
		HasTMDBKey:    key != "",
		TMDBKeySource: source,
		StreamBaseURL: streamBaseURL,
	}, nil
}

func (s *Store) buildGroupedSeriesLocked() []Series {
	epsBySeries := make(map[int]map[int][]Episode)
	for _, ep := range s.data.Episodes {
		seasonsMap, ok := epsBySeries[ep.SeriesID]
		if !ok {
			seasonsMap = make(map[int][]Episode)
			epsBySeries[ep.SeriesID] = seasonsMap
		}
		seasonsMap[ep.SeasonNumber] = append(seasonsMap[ep.SeasonNumber], ep)
	}

	out := make([]Series, 0, len(s.data.Series))
	for _, sr := range s.data.Series {
		seasonsMap := epsBySeries[sr.ID]
		seasonNums := make([]int, 0, len(seasonsMap))
		for sn := range seasonsMap {
			seasonNums = append(seasonNums, sn)
		}
		sort.Ints(seasonNums)

		seasons := make([]Season, 0, len(seasonNums))
		for _, sn := range seasonNums {
			eps := make([]Episode, len(seasonsMap[sn]))
			copy(eps, seasonsMap[sn])
			sort.SliceStable(eps, func(i, j int) bool {
				if eps[i].EpisodeNumber != eps[j].EpisodeNumber {
					return eps[i].EpisodeNumber < eps[j].EpisodeNumber
				}
				return strings.ToLower(eps[i].Title) < strings.ToLower(eps[j].Title)
			})
			seasons = append(seasons, Season{
				SeasonNumber: sn,
				Episodes:     eps,
			})
		}

		out = append(out, Series{
			ID:           sr.ID,
			TMDBID:       sr.TMDBID,
			Title:        sr.Title,
			Overview:     sr.Overview,
			PosterPath:   sr.PosterPath,
			BackdropPath: sr.BackdropPath,
			Rating:       sr.Rating,
			Genres:       sr.Genres,
			ReleaseYear:  sr.ReleaseYear,
			Cast:         sr.Cast,
			Seasons:      seasons,
		})
	}

	sort.SliceStable(out, func(i, j int) bool {
		return strings.ToLower(out[i].Title) < strings.ToLower(out[j].Title)
	})
	return out
}

// GetFolders returns registered folders for "movie" or "series".
func (s *Store) GetFolders(mediaType string) ([]string, error) {
	mt, err := normalizeMediaType(mediaType)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return nil, err
	}
	src := s.data.MovieFolders
	if mt == "series" {
		src = s.data.SeriesFolders
	}
	out := make([]string, len(src))
	copy(out, src)
	return out, nil
}

// AddFolder validates folderPath exists as a directory and stores it if not already present.
func (s *Store) AddFolder(mediaType, folderPath string) error {
	mt, err := normalizeMediaType(mediaType)
	if err != nil {
		return err
	}
	clean := filepath.Clean(strings.TrimSpace(folderPath))
	if clean == "" || clean == "." {
		return errors.New("caminho de pasta inválido")
	}
	info, err := os.Stat(clean)
	if err != nil {
		return fmt.Errorf("pasta não acessível: %w", err)
	}
	if !info.IsDir() {
		return errors.New("o caminho informado não é uma pasta")
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return err
	}

	list := &s.data.MovieFolders
	if mt == "series" {
		list = &s.data.SeriesFolders
	}
	key := normalizePathKey(clean)
	for _, existing := range *list {
		if normalizePathKey(existing) == key {
			return nil
		}
	}
	*list = append(*list, clean)
	return s.saveLocked()
}

// RemoveFolder unregisters folderPath from "movie" or "series" folders.
func (s *Store) RemoveFolder(mediaType, folderPath string) error {
	mt, err := normalizeMediaType(mediaType)
	if err != nil {
		return err
	}
	key := normalizePathKey(folderPath)

	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return err
	}

	list := &s.data.MovieFolders
	if mt == "series" {
		list = &s.data.SeriesFolders
	}
	filtered := make([]string, 0, len(*list))
	removed := false
	for _, existing := range *list {
		if normalizePathKey(existing) == key {
			removed = true
			continue
		}
		filtered = append(filtered, existing)
	}
	if !removed {
		return nil
	}
	*list = filtered
	return s.saveLocked()
}

// GetAllMovies returns a sorted copy of all indexed movies.
func (s *Store) GetAllMovies() ([]Movie, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return nil, err
	}
	out := make([]Movie, len(s.data.Movies))
	copy(out, s.data.Movies)
	sort.SliceStable(out, func(i, j int) bool {
		return strings.ToLower(out[i].Title) < strings.ToLower(out[j].Title)
	})
	return out, nil
}

// GetMovieByID returns a single movie by ID.
func (s *Store) GetMovieByID(id int) (Movie, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return Movie{}, err
	}
	for _, m := range s.data.Movies {
		if m.ID == id {
			return m, nil
		}
	}
	return Movie{}, fmt.Errorf("filme não encontrado: %d", id)
}

// GetAllSeries returns all series grouped by season and episode number.
func (s *Store) GetAllSeries() ([]Series, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return nil, err
	}
	return s.buildGroupedSeriesLocked(), nil
}

// SaveMovieProgress persists playback progress for a movie.
func (s *Store) SaveMovieProgress(id int, currentTime, duration int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return err
	}
	for i := range s.data.Movies {
		if s.data.Movies[i].ID == id {
			s.data.Movies[i].CurrentTime = currentTime
			if duration > 0 {
				s.data.Movies[i].Duration = duration
			}
			s.data.Movies[i].UpdatedAt = time.Now().UTC().Format(time.RFC3339)
			return s.saveLocked()
		}
	}
	return fmt.Errorf("filme não encontrado: %d", id)
}

// SaveEpisodeProgress persists playback progress for an episode.
func (s *Store) SaveEpisodeProgress(id int, currentTime, duration int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return err
	}
	for i := range s.data.Episodes {
		if s.data.Episodes[i].ID == id {
			s.data.Episodes[i].CurrentTime = currentTime
			if duration > 0 {
				s.data.Episodes[i].Duration = duration
			}
			s.data.Episodes[i].UpdatedAt = time.Now().UTC().Format(time.RFC3339)
			return s.saveLocked()
		}
	}
	return fmt.Errorf("episódio não encontrado: %d", id)
}

// UpdateMovieMetadata updates TMDB metadata on an existing movie while preserving playback progress.
func (s *Store) UpdateMovieMetadata(movieID int, title, overview, poster string, rating float64, genres, releaseDate string, budget, revenue int64, cast string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return err
	}
	for i := range s.data.Movies {
		if s.data.Movies[i].ID == movieID {
			if strings.TrimSpace(title) != "" {
				s.data.Movies[i].Title = title
			}
			s.data.Movies[i].Overview = overview
			s.data.Movies[i].PosterPath = poster
			s.data.Movies[i].Rating = rating
			s.data.Movies[i].Genres = genres
			s.data.Movies[i].ReleaseDate = releaseDate
			s.data.Movies[i].Budget = budget
			s.data.Movies[i].Revenue = revenue
			s.data.Movies[i].Cast = cast
			return s.saveLocked()
		}
	}
	return fmt.Errorf("filme não encontrado: %d", movieID)
}

// SaveEpisodeThumbnail validates a JPEG/PNG data URL (<= 2 MB), saves it to disk,
// and stores its /local-media/ondapixel/thumb URL on the episode.
func (s *Store) SaveEpisodeThumbnail(episodeID int, dataURL string) (string, error) {
	if episodeID <= 0 {
		return "", fmt.Errorf("id de episódio inválido: %d", episodeID)
	}
	b64 := dataURL
	if idx := strings.Index(b64, ","); idx != -1 {
		prefix := strings.ToLower(b64[:idx])
		if !strings.Contains(prefix, "image/jpeg") && !strings.Contains(prefix, "image/jpg") && !strings.Contains(prefix, "image/png") {
			return "", errors.New("formato de imagem não suportado")
		}
		b64 = b64[idx+1:]
	}
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return "", fmt.Errorf("base64 inválido: %w", err)
	}
	if len(raw) == 0 || len(raw) > maxThumbnailBytes {
		return "", fmt.Errorf("tamanho de thumbnail inválido: %d bytes", len(raw))
	}

	if err := os.MkdirAll(s.thumbsDir, 0755); err != nil {
		return "", fmt.Errorf("erro ao criar pasta de thumbnails: %w", err)
	}
	fileName := fmt.Sprintf("ep_%d.jpg", episodeID)
	fullPath := filepath.Join(s.thumbsDir, fileName)
	if err := os.WriteFile(fullPath, raw, 0644); err != nil {
		return "", fmt.Errorf("erro ao salvar thumbnail: %w", err)
	}

	thumbURL := fmt.Sprintf("/thumb?file=%s", fileName)
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return "", err
	}
	for i := range s.data.Episodes {
		if s.data.Episodes[i].ID == episodeID {
			s.data.Episodes[i].StillPath = thumbURL
			if err := s.saveLocked(); err != nil {
				return "", err
			}
			return thumbURL, nil
		}
	}
	return thumbURL, nil
}

// ThumbFilePath returns the validated filesystem path for a saved episode thumbnail.
func (s *Store) ThumbFilePath(fileName string) (string, error) {
	clean := strings.TrimSpace(fileName)
	if !reThumbFile.MatchString(clean) {
		return "", errors.New("nome de thumbnail inválido")
	}
	return filepath.Join(s.thumbsDir, clean), nil
}

// IsAllowedMediaPath verifies that videoPath matches a registered movie or episode file.
func (s *Store) IsAllowedMediaPath(videoPath string) bool {
	if strings.TrimSpace(videoPath) == "" {
		return false
	}
	target := normalizePathKey(videoPath)
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return false
	}
	for _, m := range s.data.Movies {
		if normalizePathKey(m.FilePath) == target {
			return true
		}
	}
	for _, ep := range s.data.Episodes {
		if normalizePathKey(ep.FilePath) == target {
			return true
		}
	}
	return false
}

// GetTMDBApiKey returns the active TMDB API key and its source ("settings" | "env" | "dotenv" | "").
func (s *Store) GetTMDBApiKey() (string, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	_ = s.ensureLoadedLocked()
	return s.resolveTMDBApiKeyLocked()
}

func (s *Store) resolveTMDBApiKeyLocked() (string, string) {
	if key := strings.TrimSpace(s.data.TMDBApiKey); key != "" {
		return key, "settings"
	}
	if key := strings.TrimSpace(os.Getenv("TMDB_API_KEY")); key != "" {
		return key, "env"
	}

	candidates := []string{".env"}
	if exe, err := os.Executable(); err == nil {
		candidates = append(candidates, filepath.Join(filepath.Dir(exe), ".env"))
	}
	if s.baseDir != "" {
		candidates = append(candidates, filepath.Join(s.baseDir, ".env"))
	}
	for _, p := range candidates {
		if key := readTMDBKeyFromDotEnv(p); key != "" {
			return key, "dotenv"
		}
	}
	if key := strings.TrimSpace(DefaultTMDBAPIKey); key != "" {
		return key, "builtin"
	}
	return "", ""
}

func readTMDBKeyFromDotEnv(path string) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "TMDB_API_KEY=") {
			val := strings.TrimPrefix(line, "TMDB_API_KEY=")
			val = strings.TrimSpace(val)
			return strings.Trim(val, `"'`)
		}
	}
	return ""
}

// SetTMDBApiKey saves (or clears when empty) the user's TMDB API key inside ondapixel-media.json.
func (s *Store) SetTMDBApiKey(apiKey string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return err
	}
	s.data.TMDBApiKey = strings.TrimSpace(apiKey)
	return s.saveLocked()
}

// Helper methods used by scanner.go under s.mu.

func (s *Store) cleanupMissingLocked() bool {
	changed := false

	keptMovies := make([]Movie, 0, len(s.data.Movies))
	for _, m := range s.data.Movies {
		if _, err := os.Stat(m.FilePath); errors.Is(err, os.ErrNotExist) {
			changed = true
			continue
		}
		keptMovies = append(keptMovies, m)
	}
	s.data.Movies = keptMovies

	activeSeriesIDs := make(map[int]bool)
	keptEpisodes := make([]Episode, 0, len(s.data.Episodes))
	for _, ep := range s.data.Episodes {
		if _, err := os.Stat(ep.FilePath); errors.Is(err, os.ErrNotExist) {
			changed = true
			continue
		}
		activeSeriesIDs[ep.SeriesID] = true
		keptEpisodes = append(keptEpisodes, ep)
	}
	s.data.Episodes = keptEpisodes

	keptSeries := make([]seriesRecord, 0, len(s.data.Series))
	for _, sr := range s.data.Series {
		if !activeSeriesIDs[sr.ID] {
			changed = true
			continue
		}
		keptSeries = append(keptSeries, sr)
	}
	s.data.Series = keptSeries

	return changed
}
