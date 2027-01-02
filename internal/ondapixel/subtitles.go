package ondapixel

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"unicode/utf8"
)

const maxSubtitleBytes = 10 * 1024 * 1024 // 10 MB

var reSrtTimestamp = regexp.MustCompile(`(\d{2}:\d{2}:\d{2}),(\d{3})(\s*-->\s*)(\d{2}:\d{2}:\d{2}),(\d{3})`)

// ListSubtitles discovers external .srt/.vtt subtitle files matching videoPath
// inside the video directory and optional Subs/Subtitles child directories.
func (s *Store) ListSubtitles(videoPath string) ([]SubtitleTrack, error) {
	if !s.IsAllowedMediaPath(videoPath) {
		return nil, fmt.Errorf("acesso negado para legendas deste arquivo")
	}

	cleanVideo := filepath.Clean(strings.TrimSpace(videoPath))
	videoDir := filepath.Dir(cleanVideo)
	videoBase := strings.ToLower(strings.TrimSuffix(filepath.Base(cleanVideo), filepath.Ext(cleanVideo)))

	// If the directory has only one video file, allow any subtitle file inside it.
	singleVideoInDir := countVideosInDir(videoDir) <= 1

	searchDirs := []string{videoDir}
	for _, sub := range []string{"Subs", "Subtitles", "subs", "subtitles"} {
		candidate := filepath.Join(videoDir, sub)
		if info, err := os.Stat(candidate); err == nil && info.IsDir() {
			searchDirs = append(searchDirs, candidate)
		}
	}

	seen := make(map[string]bool)
	tracks := make([]SubtitleTrack, 0)
	for _, dir := range searchDirs {
		entries, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, entry := range entries {
			if entry.IsDir() {
				continue
			}
			ext := strings.ToLower(filepath.Ext(entry.Name()))
			if ext != ".srt" && ext != ".vtt" {
				continue
			}
			full := filepath.Clean(filepath.Join(dir, entry.Name()))
			key := normalizePathKey(full)
			if seen[key] {
				continue
			}
			subBase := strings.ToLower(strings.TrimSuffix(entry.Name(), ext))
			if !singleVideoInDir && !strings.HasPrefix(subBase, videoBase) {
				continue
			}
			seen[key] = true
			lang, label := inferSubtitleLabel(entry.Name(), videoBase)
			tracks = append(tracks, SubtitleTrack{
				ID:       fmt.Sprintf("ext-%d", len(tracks)),
				Label:    label,
				Language: lang,
				Path:     full,
				Source:   "external",
			})
		}
	}

	sort.SliceStable(tracks, func(i, j int) bool {
		return strings.ToLower(tracks[i].Label) < strings.ToLower(tracks[j].Label)
	})
	return tracks, nil
}

// IsAllowedSubtitlePath validates extension and ensures subPath sits in the directory
// (or Subs/Subtitles subfolder) of a registered movie or episode.
func (s *Store) IsAllowedSubtitlePath(subPath string) bool {
	clean := filepath.Clean(strings.TrimSpace(subPath))
	if clean == "" {
		return false
	}
	ext := strings.ToLower(filepath.Ext(clean))
	if ext != ".srt" && ext != ".vtt" {
		return false
	}
	subDir := normalizePathKey(filepath.Dir(clean))
	parentDir := normalizePathKey(filepath.Dir(filepath.Dir(clean)))
	subDirName := strings.ToLower(filepath.Base(filepath.Dir(clean)))
	isSubsChild := subDirName == "subs" || subDirName == "subtitles"

	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureLoadedLocked(); err != nil {
		return false
	}

	matchesVideoDir := func(videoPath string) bool {
		vd := normalizePathKey(filepath.Dir(videoPath))
		if subDir == vd {
			return true
		}
		if isSubsChild && parentDir == vd {
			return true
		}
		return false
	}

	for _, m := range s.data.Movies {
		if matchesVideoDir(m.FilePath) {
			return true
		}
	}
	for _, ep := range s.data.Episodes {
		if matchesVideoDir(ep.FilePath) {
			return true
		}
	}
	return false
}

// ConvertSRTToVTT strips UTF-8 BOM, decodes Windows-1252/Latin-1 bytes when needed,
// normalizes line endings, converts timestamp commas to dots, and prepends WEBVTT.
func ConvertSRTToVTT(raw []byte) string {
	// Strip UTF-8 BOM if present.
	raw = bytes.TrimPrefix(raw, []byte{0xEF, 0xBB, 0xBF})

	var text string
	if utf8.Valid(raw) {
		text = string(raw)
	} else {
		// Decode Latin-1 / Windows-1252 fallback (common in older PT-BR .srt files).
		var b strings.Builder
		b.Grow(len(raw) * 2)
		for _, ch := range raw {
			b.WriteRune(rune(windows1252ToRune(ch)))
		}
		text = b.String()
	}

	text = strings.ReplaceAll(text, "\r\n", "\n")
	text = strings.ReplaceAll(text, "\r", "\n")
	text = reSrtTimestamp.ReplaceAllString(text, "${1}.${2}${3}${4}.${5}")
	text = strings.TrimLeft(text, "\n")

	if strings.HasPrefix(text, "WEBVTT") {
		return text
	}
	return "WEBVTT\n\n" + text
}

func windows1252ToRune(b byte) rune {
	switch b {
	case 0x80:
		return 0x20AC // €
	case 0x82:
		return 0x201A
	case 0x83:
		return 0x0192
	case 0x84:
		return 0x201E
	case 0x85:
		return 0x2026 // …
	case 0x86:
		return 0x2020
	case 0x87:
		return 0x2021
	case 0x88:
		return 0x02C6
	case 0x89:
		return 0x2030
	case 0x8A:
		return 0x0160
	case 0x8B:
		return 0x2039
	case 0x8C:
		return 0x0152
	case 0x8E:
		return 0x017D
	case 0x91:
		return 0x2018
	case 0x92:
		return 0x2019
	case 0x93:
		return 0x201C
	case 0x94:
		return 0x201D
	case 0x95:
		return 0x2022
	case 0x96:
		return 0x2013
	case 0x97:
		return 0x2014
	case 0x98:
		return 0x02DC
	case 0x99:
		return 0x2122
	case 0x9A:
		return 0x0161
	case 0x9B:
		return 0x203A
	case 0x9C:
		return 0x0153
	case 0x9E:
		return 0x017E
	case 0x9F:
		return 0x0178
	default:
		return rune(b)
	}
}

func countVideosInDir(dir string) int {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return 0
	}
	count := 0
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		if supportedVideoExtensions[strings.ToLower(filepath.Ext(e.Name()))] {
			count++
		}
	}
	return count
}

func inferSubtitleLabel(fileName, videoBase string) (lang, label string) {
	ext := strings.ToLower(filepath.Ext(fileName))
	base := strings.TrimSuffix(fileName, ext)
	lower := strings.ToLower(base)

	// Extract suffix after video base if present for cleaner label (e.g. ".pt-BR", ".eng.forced").
	suffix := lower
	if videoBase != "" && strings.HasPrefix(lower, videoBase) {
		suffix = strings.Trim(strings.TrimPrefix(lower, videoBase), "._- ")
	}
	isForced := strings.Contains(suffix, "forced") || strings.Contains(suffix, "forcada") || strings.Contains(suffix, "forçada")

	switch {
	case containsToken(suffix, "pt-br") || containsToken(suffix, "pt_br") || containsToken(suffix, "pob") || containsToken(suffix, "bra") || containsToken(suffix, "portugues") || containsToken(suffix, "português") || containsToken(suffix, "pt") || containsToken(suffix, "por"):
		lang = "pt-BR"
		label = "Português (BR)"
	case containsToken(suffix, "en") || containsToken(suffix, "eng") || containsToken(suffix, "english") || containsToken(suffix, "ingles") || containsToken(suffix, "inglês"):
		lang = "en"
		label = "Inglês"
	case containsToken(suffix, "es") || containsToken(suffix, "spa") || containsToken(suffix, "espanhol") || containsToken(suffix, "spanish"):
		lang = "es"
		label = "Espanhol"
	case containsToken(suffix, "fr") || containsToken(suffix, "fre") || containsToken(suffix, "fra") || containsToken(suffix, "french"):
		lang = "fr"
		label = "Francês"
	case containsToken(suffix, "ja") || containsToken(suffix, "jpn") || containsToken(suffix, "japanese"):
		lang = "ja"
		label = "Japonês"
	default:
		lang = "und"
		if suffix != "" && suffix != lower {
			label = suffix
		} else {
			label = base
		}
	}

	if isForced {
		label += " (Forçada)"
	}
	return lang, label
}

func containsToken(s, token string) bool {
	if s == "" {
		return false
	}
	padded := "." + strings.NewReplacer(" ", ".", "_", ".", "-", ".").Replace(s) + "."
	tokNorm := strings.NewReplacer(" ", ".", "_", ".", "-", ".").Replace(token)
	return strings.Contains(padded, "."+tokNorm+".")
}
