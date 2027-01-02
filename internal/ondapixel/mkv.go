package ondapixel

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"os"
	"regexp"
	"sort"
	"strings"
)

// Matroska / EBML element IDs
const (
	ebmlIDHeader        uint64 = 0x1A45DFA3
	ebmlIDSegment       uint64 = 0x18538067
	ebmlIDInfo          uint64 = 0x1549A966
	ebmlIDTracks        uint64 = 0x1654AE6B
	ebmlIDCluster       uint64 = 0x1F43B675
	ebmlIDTimestampScale uint64 = 0x2AD7B1

	ebmlIDTrackEntry    uint64 = 0xAE
	ebmlIDTrackNumber   uint64 = 0xD7
	ebmlIDTrackType     uint64 = 0x83
	ebmlIDFlagDefault   uint64 = 0x88
	ebmlIDFlagForced    uint64 = 0x55AA
	ebmlIDCodecID       uint64 = 0x86
	ebmlIDName          uint64 = 0x536E
	ebmlIDLanguage      uint64 = 0x22B59C
	ebmlIDLanguageBCP47 uint64 = 0x22B59D
	ebmlIDVideo         uint64 = 0xE0
	ebmlIDPixelWidth    uint64 = 0xB0
	ebmlIDPixelHeight   uint64 = 0xBA
	ebmlIDAudio         uint64 = 0xE1
	ebmlIDChannels      uint64 = 0x9F

	ebmlIDClusterTime   uint64 = 0xE7
	ebmlIDSimpleBlock   uint64 = 0xA3
	ebmlIDBlockGroup    uint64 = 0xA0
	ebmlIDBlock         uint64 = 0xA1
	ebmlIDBlockDuration uint64 = 0x9B
)

type mkvRawTrack struct {
	TrackNumber     int
	TrackType       int
	TrackTypeOffset int64 // exact file offset of the TrackType value byte
	CodecID         string
	Language        string
	LanguageBCP47   string
	Name            string
	FlagDefault     bool
	FlagForced      bool
	PixelWidth      int
	PixelHeight     int
	Channels        int
}

type mkvProbeResult struct {
	TimestampScale int64
	RawTracks      []mkvRawTrack
	AudioTracks    []AudioTrackInfo
	Subtitles      []SubtitleTrack
	VideoWidth     int
	VideoHeight    int
	VideoCodec     string
	TrackCodecs    map[int]string
}

type seekBufReader struct {
	f    *os.File
	size int64
	pos  int64
	buf  []byte
	bPos int64
	bLen int
}

func newSeekBufReader(f *os.File, size int64) *seekBufReader {
	return &seekBufReader{
		f:    f,
		size: size,
		buf:  make([]byte, 128*1024),
	}
}

func (r *seekBufReader) tell() int64 {
	return r.pos
}

func (r *seekBufReader) seek(offset int64) error {
	if offset < 0 {
		offset = 0
	}
	if offset > r.size {
		offset = r.size
	}
	r.pos = offset
	return nil
}

func (r *seekBufReader) ensure(n int) error {
	if n <= 0 {
		return nil
	}
	if r.pos >= r.bPos && r.pos+int64(n) <= r.bPos+int64(r.bLen) {
		return nil
	}
	if r.pos+int64(n) > r.size {
		return io.EOF
	}
	if n > len(r.buf) {
		return errors.New("leitura EBML maior que o buffer")
	}
	if _, err := r.f.Seek(r.pos, io.SeekStart); err != nil {
		return err
	}
	want := len(r.buf)
	if r.size-r.pos < int64(want) {
		want = int(r.size - r.pos)
	}
	readN, err := io.ReadFull(r.f, r.buf[:want])
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return err
	}
	r.bPos = r.pos
	r.bLen = readN
	if r.pos+int64(n) > r.bPos+int64(r.bLen) {
		return io.EOF
	}
	return nil
}

func (r *seekBufReader) readByte() (byte, error) {
	if err := r.ensure(1); err != nil {
		return 0, err
	}
	b := r.buf[r.pos-r.bPos]
	r.pos++
	return b, nil
}

func (r *seekBufReader) readBytes(n int) ([]byte, error) {
	if n <= 0 {
		return nil, nil
	}
	if r.pos+int64(n) > r.size {
		return nil, io.EOF
	}
	if n <= len(r.buf) {
		if err := r.ensure(n); err != nil {
			return nil, err
		}
		start := int(r.pos - r.bPos)
		out := make([]byte, n)
		copy(out, r.buf[start:start+n])
		r.pos += int64(n)
		return out, nil
	}
	out := make([]byte, n)
	if _, err := r.f.Seek(r.pos, io.SeekStart); err != nil {
		return nil, err
	}
	if _, err := io.ReadFull(r.f, out); err != nil {
		return nil, err
	}
	r.pos += int64(n)
	return out, nil
}

func (r *seekBufReader) skip(n int64) error {
	return r.seek(r.pos + n)
}

func (r *seekBufReader) readElementID() (uint64, error) {
	first, err := r.readByte()
	if err != nil {
		return 0, err
	}
	mask := byte(0x80)
	length := 1
	for length <= 4 && (first&mask) == 0 {
		mask >>= 1
		length++
	}
	if length > 4 {
		return 0, errors.New("EBML element ID inválido")
	}
	id := uint64(first)
	for i := 1; i < length; i++ {
		b, err := r.readByte()
		if err != nil {
			return 0, err
		}
		id = (id << 8) | uint64(b)
	}
	return id, nil
}

// readElementSize returns (size, unknownSize, error).
func (r *seekBufReader) readElementSize() (int64, bool, error) {
	first, err := r.readByte()
	if err != nil {
		return 0, false, err
	}
	mask := byte(0x80)
	length := 1
	for length <= 8 && (first&mask) == 0 {
		mask >>= 1
		length++
	}
	if length > 8 {
		return 0, false, errors.New("EBML size inválido")
	}
	val := uint64(first & (mask - 1))
	allOnes := val == uint64(mask-1)
	for i := 1; i < length; i++ {
		b, err := r.readByte()
		if err != nil {
			return 0, false, err
		}
		if b != 0xFF {
			allOnes = false
		}
		val = (val << 8) | uint64(b)
	}
	if allOnes {
		return -1, true, nil
	}
	return int64(val), false, nil
}

func (r *seekBufReader) readUint(size int64) (uint64, error) {
	if size <= 0 || size > 8 {
		return 0, r.skip(size)
	}
	data, err := r.readBytes(int(size))
	if err != nil {
		return 0, err
	}
	var val uint64
	for _, b := range data {
		val = (val << 8) | uint64(b)
	}
	return val, nil
}

func (r *seekBufReader) readString(size int64) (string, error) {
	if size <= 0 {
		return "", nil
	}
	if size > 4096 {
		_ = r.skip(size)
		return "", nil
	}
	data, err := r.readBytes(int(size))
	if err != nil {
		return "", err
	}
	data = bytes.TrimRight(data, "\x00")
	return strings.TrimSpace(string(data)), nil
}

func isMatroskaExt(ext string) bool {
	switch strings.ToLower(ext) {
	case ".mkv", ".webm", ".mka":
		return true
	default:
		return false
	}
}

func parseSegmentStart(r *seekBufReader) (int64, int64, bool) {
	for r.tell() < r.size {
		id, err := r.readElementID()
		if err != nil {
			return 0, 0, false
		}
		sz, unknown, err := r.readElementSize()
		if err != nil {
			return 0, 0, false
		}
		if id == ebmlIDSegment {
			if unknown || sz < 0 {
				return r.tell(), r.size, true
			}
			end := r.tell() + sz
			if end > r.size {
				end = r.size
			}
			return r.tell(), end, true
		}
		if unknown || sz < 0 {
			return 0, 0, false
		}
		if err := r.skip(sz); err != nil {
			return 0, 0, false
		}
	}
	return 0, 0, false
}

// ProbeMKVTracks parses Matroska/WebM Info and Tracks metadata in <2ms,
// stopping immediately upon reaching the first Cluster.
func ProbeMKVTracks(filePath string) (mkvProbeResult, error) {
	f, err := os.Open(filePath)
	if err != nil {
		return mkvProbeResult{}, err
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil {
		return mkvProbeResult{}, err
	}
	r := newSeekBufReader(f, info.Size())

	segStart, segEnd, ok := parseSegmentStart(r)
	if !ok {
		return mkvProbeResult{}, errors.New("segmento Matroska não encontrado")
	}

	res := mkvProbeResult{
		TimestampScale: 1000000,
		TrackCodecs:    make(map[int]string),
	}

	_ = r.seek(segStart)
	for r.tell() < segEnd {
		id, err := r.readElementID()
		if err != nil {
			break
		}
		sz, unknown, err := r.readElementSize()
		if err != nil {
			break
		}
		if id == ebmlIDCluster {
			// Stop right at the first Cluster — all header metadata is before this (or scanned briefly).
			break
		}
		if unknown || sz < 0 {
			break
		}
		childEnd := r.tell() + sz
		if childEnd > segEnd {
			childEnd = segEnd
		}
		switch id {
		case ebmlIDInfo:
			parseMKVInfo(r, childEnd, &res)
		case ebmlIDTracks:
			parseMKVTracks(r, childEnd, &res)
		}
		_ = r.seek(childEnd)
	}

	// Build public slices
	audioIdx := 0
	for _, t := range res.RawTracks {
		res.TrackCodecs[t.TrackNumber] = t.CodecID
		switch t.TrackType {
		case 1: // Video
			if res.VideoWidth == 0 && t.PixelWidth > 0 {
				res.VideoWidth = t.PixelWidth
			}
			if res.VideoHeight == 0 && t.PixelHeight > 0 {
				res.VideoHeight = t.PixelHeight
			}
			if res.VideoCodec == "" {
				res.VideoCodec = friendlyVideoCodec(t.CodecID)
			}
		case 2: // Audio
			lang := pickTrackLang(t)
			codec := friendlyAudioCodec(t.CodecID)
			label := buildAudioLabel(t.Name, lang, codec, t.Channels, audioIdx+1)
			res.AudioTracks = append(res.AudioTracks, AudioTrackInfo{
				ID:          fmt.Sprintf("mkv-a-%d", t.TrackNumber),
				TrackNumber: t.TrackNumber,
				AudioIndex:  audioIdx,
				Label:       label,
				Language:    lang,
				Codec:       codec,
				Channels:    t.Channels,
				IsDefault:   t.FlagDefault,
			})
			audioIdx++
		case 17: // Subtitle
			if !isSupportedMKVTextSubtitle(t.CodecID) {
				continue
			}
			lang := pickTrackLang(t)
			label := buildSubtitleLabel(t.Name, lang, t.FlagForced, len(res.Subtitles)+1)
			res.Subtitles = append(res.Subtitles, SubtitleTrack{
				ID:          fmt.Sprintf("mkv-s-%d", t.TrackNumber),
				Label:       label,
				Language:    lang,
				TrackNumber: t.TrackNumber,
				Source:      "embedded",
			})
		}
	}

	return res, nil
}

func parseMKVInfo(r *seekBufReader, end int64, res *mkvProbeResult) {
	for r.tell() < end {
		id, err := r.readElementID()
		if err != nil {
			return
		}
		sz, unknown, err := r.readElementSize()
		if err != nil || unknown || sz < 0 {
			return
		}
		next := r.tell() + sz
		if next > end {
			next = end
		}
		if id == ebmlIDTimestampScale {
			if v, err := r.readUint(sz); err == nil && v > 0 {
				res.TimestampScale = int64(v)
			}
		}
		_ = r.seek(next)
	}
}

func parseMKVTracks(r *seekBufReader, end int64, res *mkvProbeResult) {
	for r.tell() < end {
		id, err := r.readElementID()
		if err != nil {
			return
		}
		sz, unknown, err := r.readElementSize()
		if err != nil || unknown || sz < 0 {
			return
		}
		next := r.tell() + sz
		if next > end {
			next = end
		}
		if id == ebmlIDTrackEntry {
			t := parseMKVTrackEntry(r, next)
			if t.TrackNumber > 0 {
				res.RawTracks = append(res.RawTracks, t)
			}
		}
		_ = r.seek(next)
	}
}

func parseMKVTrackEntry(r *seekBufReader, end int64) mkvRawTrack {
	t := mkvRawTrack{FlagDefault: true}
	for r.tell() < end {
		id, err := r.readElementID()
		if err != nil {
			break
		}
		sz, unknown, err := r.readElementSize()
		if err != nil || unknown || sz < 0 {
			break
		}
		valStart := r.tell()
		next := valStart + sz
		if next > end {
			next = end
		}

		switch id {
		case ebmlIDTrackNumber:
			if v, err := r.readUint(sz); err == nil {
				t.TrackNumber = int(v)
			}
		case ebmlIDTrackType:
			// Record exact file offset of the least-significant byte of TrackType
			t.TrackTypeOffset = valStart + sz - 1
			if v, err := r.readUint(sz); err == nil {
				t.TrackType = int(v)
			}
		case ebmlIDFlagDefault:
			if v, err := r.readUint(sz); err == nil {
				t.FlagDefault = v != 0
			}
		case ebmlIDFlagForced:
			if v, err := r.readUint(sz); err == nil {
				t.FlagForced = v != 0
			}
		case ebmlIDCodecID:
			if s, err := r.readString(sz); err == nil {
				t.CodecID = s
			}
		case ebmlIDName:
			if s, err := r.readString(sz); err == nil {
				t.Name = s
			}
		case ebmlIDLanguage:
			if s, err := r.readString(sz); err == nil {
				t.Language = s
			}
		case ebmlIDLanguageBCP47:
			if s, err := r.readString(sz); err == nil {
				t.LanguageBCP47 = s
			}
		case ebmlIDVideo:
			parseMKVVideo(r, next, &t)
		case ebmlIDAudio:
			parseMKVAudio(r, next, &t)
		}
		_ = r.seek(next)
	}
	return t
}

func parseMKVVideo(r *seekBufReader, end int64, t *mkvRawTrack) {
	for r.tell() < end {
		id, err := r.readElementID()
		if err != nil {
			return
		}
		sz, unknown, err := r.readElementSize()
		if err != nil || unknown || sz < 0 {
			return
		}
		next := r.tell() + sz
		if next > end {
			next = end
		}
		switch id {
		case ebmlIDPixelWidth:
			if v, err := r.readUint(sz); err == nil {
				t.PixelWidth = int(v)
			}
		case ebmlIDPixelHeight:
			if v, err := r.readUint(sz); err == nil {
				t.PixelHeight = int(v)
			}
		}
		_ = r.seek(next)
	}
}

func parseMKVAudio(r *seekBufReader, end int64, t *mkvRawTrack) {
	for r.tell() < end {
		id, err := r.readElementID()
		if err != nil {
			return
		}
		sz, unknown, err := r.readElementSize()
		if err != nil || unknown || sz < 0 {
			return
		}
		next := r.tell() + sz
		if next > end {
			next = end
		}
		if id == ebmlIDChannels {
			if v, err := r.readUint(sz); err == nil {
				t.Channels = int(v)
			}
		}
		_ = r.seek(next)
	}
}

func isSupportedMKVTextSubtitle(codecID string) bool {
	c := strings.ToUpper(strings.TrimSpace(codecID))
	return c == "S_TEXT/UTF8" || c == "S_TEXT/ASS" || c == "S_TEXT/SSA" || c == "S_TEXT/WEBVTT"
}

func pickTrackLang(t mkvRawTrack) string {
	if strings.TrimSpace(t.LanguageBCP47) != "" {
		return strings.TrimSpace(t.LanguageBCP47)
	}
	if strings.TrimSpace(t.Language) != "" {
		return strings.TrimSpace(t.Language)
	}
	return "und"
}

func langFriendly(lang string) string {
	l := strings.ToLower(strings.TrimSpace(lang))
	switch l {
	case "pt-br", "pt_br", "pob", "bra":
		return "PT-BR"
	case "pt", "por", "pt-pt":
		return "Português"
	case "en", "eng", "en-us", "en-gb":
		return "Inglês"
	case "es", "spa", "es-419", "es-es":
		return "Espanhol"
	case "fr", "fre", "fra":
		return "Francês"
	case "de", "deu", "ger":
		return "Alemão"
	case "it", "ita":
		return "Italiano"
	case "ja", "jpn":
		return "Japonês"
	case "ko", "kor":
		return "Coreano"
	default:
		if strings.HasPrefix(l, "pt") {
			return "Português"
		}
		if strings.HasPrefix(l, "en") {
			return "Inglês"
		}
		if strings.HasPrefix(l, "es") {
			return "Espanhol"
		}
		return ""
	}
}

func friendlyVideoCodec(codecID string) string {
	switch strings.ToUpper(strings.TrimSpace(codecID)) {
	case "V_MPEG4/ISO/AVC":
		return "H.264"
	case "V_MPEGH/ISO/HEVC":
		return "H.265"
	case "V_AV1":
		return "AV1"
	case "V_VP9":
		return "VP9"
	case "V_VP8":
		return "VP8"
	default:
		return strings.TrimPrefix(strings.ToUpper(codecID), "V_")
	}
}

func friendlyAudioCodec(codecID string) string {
	switch strings.ToUpper(strings.TrimSpace(codecID)) {
	case "A_EAC3":
		return "EAC3"
	case "A_AC3":
		return "AC3"
	case "A_AAC", "A_AAC/MPEG4/LC", "A_AAC/MPEG4/SBR":
		return "AAC"
	case "A_DTS":
		return "DTS"
	case "A_OPUS":
		return "Opus"
	case "A_VORBIS":
		return "Vorbis"
	case "A_FLAC":
		return "FLAC"
	case "A_TRUEHD":
		return "TrueHD"
	case "A_MPEG/L3":
		return "MP3"
	default:
		return strings.TrimPrefix(strings.ToUpper(codecID), "A_")
	}
}

func formatChannels(ch int) string {
	switch ch {
	case 1:
		return "1.0"
	case 2:
		return "2.0"
	case 6:
		return "5.1"
	case 8:
		return "7.1"
	default:
		return ""
	}
}

func buildAudioLabel(name, lang, codec string, channels, num int) string {
	base := strings.TrimSpace(name)
	if base == "" {
		base = langFriendly(lang)
		if chStr := formatChannels(channels); chStr != "" && base != "" {
			base += " " + chStr
		}
	}
	if base == "" {
		base = fmt.Sprintf("Áudio %d", num)
	}
	if codec != "" && !strings.Contains(strings.ToUpper(base), strings.ToUpper(codec)) {
		return base + " · " + codec
	}
	return base
}

func buildSubtitleLabel(name, lang string, forced bool, num int) string {
	base := strings.TrimSpace(name)
	if base == "" {
		base = langFriendly(lang)
	}
	if base == "" {
		base = fmt.Sprintf("Legenda %d", num)
	}
	if forced && !strings.Contains(strings.ToUpper(base), "FORCED") && !strings.Contains(strings.ToUpper(base), "FORÇAD") {
		base += " (Forçada)"
	}
	return base
}

type vttCue struct {
	startNs int64
	endNs   int64
	hasEnd  bool
	text    string
}

var reAssTags = regexp.MustCompile(`\{[^}]*\}`)

func cleanASSText(raw string) string {
	// ASS block payload inside MKV: ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text
	s := raw
	commas := 0
	for i := 0; i < len(raw); i++ {
		if raw[i] == ',' {
			commas++
			if commas == 8 {
				s = raw[i+1:]
				break
			}
		}
	}
	s = reAssTags.ReplaceAllString(s, "")
	s = strings.ReplaceAll(s, `\N`, "\n")
	s = strings.ReplaceAll(s, `\n`, "\n")
	s = strings.ReplaceAll(s, `\h`, " ")
	return strings.TrimSpace(s)
}

func parseBlockHeader(data []byte) (trackNum int, relTime int16, payload []byte, ok bool) {
	if len(data) < 4 {
		return 0, 0, nil, false
	}
	first := data[0]
	mask := byte(0x80)
	vlen := 1
	for vlen <= 4 && (first&mask) == 0 {
		mask >>= 1
		vlen++
	}
	if vlen > 4 || len(data) < vlen+3 {
		return 0, 0, nil, false
	}
	val := uint64(first & (mask - 1))
	for i := 1; i < vlen; i++ {
		val = (val << 8) | uint64(data[i])
	}
	rel := int16(binary.BigEndian.Uint16(data[vlen : vlen+2]))
	return int(val), rel, data[vlen+3:], true
}

func peekBlockTrackNumber(r *seekBufReader) (int, int, int16, bool) {
	first, err := r.readByte()
	if err != nil {
		return 0, 0, 0, false
	}
	mask := byte(0x80)
	vlen := 1
	for vlen <= 4 && (first&mask) == 0 {
		mask >>= 1
		vlen++
	}
	if vlen > 4 {
		return 0, 0, 0, false
	}
	val := uint64(first & (mask - 1))
	for i := 1; i < vlen; i++ {
		b, err := r.readByte()
		if err != nil {
			return 0, 0, 0, false
		}
		val = (val << 8) | uint64(b)
	}
	tb, err := r.readBytes(3) // 2 bytes timestamp + 1 byte flags
	if err != nil {
		return 0, 0, 0, false
	}
	rel := int16(binary.BigEndian.Uint16(tb[0:2]))
	return int(val), vlen + 3, rel, true
}

// ExtractMKVSubtitleVTT scans Clusters skipping video/audio payloads via Seek,
// extracts cues for trackNumber, and formats a valid WebVTT document.
func ExtractMKVSubtitleVTT(filePath string, trackNumber int) (string, error) {
	probe, err := ProbeMKVTracks(filePath)
	if err != nil {
		return "", err
	}
	codecID := strings.ToUpper(probe.TrackCodecs[trackNumber])
	if !isSupportedMKVTextSubtitle(codecID) {
		return "", fmt.Errorf("faixa %d não é uma legenda de texto suportada (%s)", trackNumber, codecID)
	}
	isASS := codecID == "S_TEXT/ASS" || codecID == "S_TEXT/SSA"
	tsScale := probe.TimestampScale
	if tsScale <= 0 {
		tsScale = 1000000
	}

	f, err := os.Open(filePath)
	if err != nil {
		return "", err
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil {
		return "", err
	}
	r := newSeekBufReader(f, info.Size())

	segStart, segEnd, ok := parseSegmentStart(r)
	if !ok {
		return "", errors.New("segmento Matroska não encontrado")
	}

	var cues []vttCue
	_ = r.seek(segStart)
	for r.tell() < segEnd {
		id, err := r.readElementID()
		if err != nil {
			break
		}
		sz, unknown, err := r.readElementSize()
		if err != nil {
			break
		}
		if id != ebmlIDCluster {
			if unknown || sz < 0 {
				break
			}
			_ = r.skip(sz)
			continue
		}
		clusterEnd := segEnd
		if !unknown && sz >= 0 {
			clusterEnd = r.tell() + sz
			if clusterEnd > segEnd {
				clusterEnd = segEnd
			}
		}

		var clusterTime uint64
		for r.tell() < clusterEnd {
			cid, err := r.readElementID()
			if err != nil {
				break
			}
			if unknown && cid == ebmlIDCluster {
				// Step back conceptually by breaking out cleanly won't happen here for standard MKV
				break
			}
			csz, cUnknown, err := r.readElementSize()
			if err != nil || cUnknown || csz < 0 {
				break
			}
			cStart := r.tell()
			cNext := cStart + csz
			if cNext > clusterEnd {
				cNext = clusterEnd
			}

			switch cid {
			case ebmlIDClusterTime:
				if v, err := r.readUint(csz); err == nil {
					clusterTime = v
				}
			case ebmlIDSimpleBlock:
				tn, hdrLen, rel, ok := peekBlockTrackNumber(r)
				if ok && tn == trackNumber && int64(hdrLen) < csz {
					payload, err := r.readBytes(int(csz) - hdrLen)
					if err == nil {
						txt := decodeMKVSubPayload(payload, isASS)
						if txt != "" {
							startNs := (int64(clusterTime) + int64(rel)) * tsScale
							if startNs < 0 {
								startNs = 0
							}
							cues = append(cues, vttCue{startNs: startNs, text: txt})
						}
					}
				}
			case ebmlIDBlockGroup:
				var relTime int16
				var durUnits uint64
				var hasDur bool
				var txt string
				var matched bool

				for r.tell() < cNext {
					gid, err := r.readElementID()
					if err != nil {
						break
					}
					gsz, gUnk, err := r.readElementSize()
					if err != nil || gUnk || gsz < 0 {
						break
					}
					gStart := r.tell()
					gNext := gStart + gsz
					if gNext > cNext {
						gNext = cNext
					}
					switch gid {
					case ebmlIDBlock:
						tn, hdrLen, rel, ok := peekBlockTrackNumber(r)
						if ok && tn == trackNumber && int64(hdrLen) < gsz {
							payload, err := r.readBytes(int(gsz) - hdrLen)
							if err == nil {
								txt = decodeMKVSubPayload(payload, isASS)
								relTime = rel
								matched = txt != ""
							}
						}
					case ebmlIDBlockDuration:
						if v, err := r.readUint(gsz); err == nil {
							durUnits = v
							hasDur = true
						}
					}
					_ = r.seek(gNext)
				}

				if matched {
					startNs := (int64(clusterTime) + int64(relTime)) * tsScale
					if startNs < 0 {
						startNs = 0
					}
					cue := vttCue{startNs: startNs, text: txt}
					if hasDur {
						cue.endNs = startNs + int64(durUnits)*tsScale
						cue.hasEnd = true
					}
					cues = append(cues, cue)
				}
			}
			_ = r.seek(cNext)
		}
		if unknown {
			break
		}
		_ = r.seek(clusterEnd)
	}

	sort.SliceStable(cues, func(i, j int) bool {
		return cues[i].startNs < cues[j].startNs
	})

	var b strings.Builder
	b.Grow(len(cues)*64 + 16)
	b.WriteString("WEBVTT\n\n")
	for i := range cues {
		endNs := cues[i].endNs
		if !cues[i].hasEnd || endNs <= cues[i].startNs {
			endNs = cues[i].startNs + 3_500_000_000 // default 3.5s
			if i+1 < len(cues) && cues[i+1].startNs > cues[i].startNs && cues[i+1].startNs < endNs {
				endNs = cues[i+1].startNs
			}
		}
		b.WriteString(formatVTTTime(cues[i].startNs))
		b.WriteString(" --> ")
		b.WriteString(formatVTTTime(endNs))
		b.WriteByte('\n')
		b.WriteString(cues[i].text)
		b.WriteString("\n\n")
	}

	return b.String(), nil
}

func decodeMKVSubPayload(payload []byte, isASS bool) string {
	s := strings.TrimSpace(strings.TrimRight(string(payload), "\x00"))
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\r", "\n")
	if isASS {
		return cleanASSText(s)
	}
	return s
}

func formatVTTTime(ns int64) string {
	if ns < 0 {
		ns = 0
	}
	ms := ns / 1_000_000
	h := ms / 3_600_000
	ms %= 3_600_000
	m := ms / 60_000
	ms %= 60_000
	s := ms / 1_000
	ms %= 1_000
	return fmt.Sprintf("%02d:%02d:%02d.%03d", h, m, s, ms)
}

type patchedMKVReader struct {
	f           *os.File
	size        int64
	pos         int64
	hideOffsets []int64
}

// NewPatchedMKVReader wraps f so that specified TrackType value bytes are reported as 0x11
// (subtitle), hiding unselected audio tracks from Chromium while keeping exact file size
// and full HTTP 206 byte-range seeking at zero CPU cost.
func NewPatchedMKVReader(f *os.File, size int64, hideTrackTypeOffsets []int64) io.ReadSeeker {
	return &patchedMKVReader{
		f:           f,
		size:        size,
		hideOffsets: hideTrackTypeOffsets,
	}
}

func (p *patchedMKVReader) Read(buf []byte) (int, error) {
	n, err := p.f.Read(buf)
	if n > 0 {
		start := p.pos
		end := start + int64(n)
		for _, off := range p.hideOffsets {
			if off >= start && off < end {
				buf[off-start] = 0x11 // Matroska subtitle TrackType (ignored by audio demuxer)
			}
		}
		p.pos = end
	}
	return n, err
}

func (p *patchedMKVReader) Seek(offset int64, whence int) (int64, error) {
	newPos, err := p.f.Seek(offset, whence)
	if err == nil {
		p.pos = newPos
	}
	return newPos, err
}
