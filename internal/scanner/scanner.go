package scanner

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"unicode"
)

// Candidate represents a detected executable inside a scanned folder.
type Candidate struct {
	Title          string `json:"title"`
	ExecutablePath string `json:"executablePath"`
	WorkingDir     string `json:"workingDir"`
	FolderName     string `json:"folderName"`
	RelativePath   string `json:"relativePath"`
	FileName       string `json:"fileName"`
	SizeBytes      int64  `json:"sizeBytes"`
	LikelyGame     bool   `json:"likelyGame"`
	Recommended    bool   `json:"recommended"`
	FilteredReason string `json:"filteredReason,omitempty"`
	AlreadyAdded   bool   `json:"alreadyAdded"`
}

// ScanResult summarizes the executables found in a scanned root folder.
type ScanResult struct {
	RootDir       string      `json:"rootDir"`
	Candidates    []Candidate `json:"candidates"`
	TotalScanned  int         `json:"totalScanned"`
	FilteredCount int         `json:"filteredCount"`
	AlreadyInLib  int         `json:"alreadyInLib"`
}

const maxScanDepth = 4

var skippedDirs = map[string]bool{
	"_commonredist":    true,
	"commonredist":     true,
	"redist":           true,
	"directx":          true,
	"vcredist":         true,
	"dotnet":           true,
	"monobleedingedge": true,
	"crashpad":         true,
	"crashreporter":    true,
	"support":          true,
	"installers":       true,
	"installer":        true,
	"prereq":           true,
	"prerequisites":    true,
	"easyanticheat":    true,
	"battleye":         true,
	"__pycache__":      true,
	".git":             true,
	"node_modules":     true,
}

var installerKeywords = []string{
	"unins",
	"uninstall",
	"setup",
	"install",
	"redist",
	"vcredist",
	"vc_redist",
	"dxsetup",
	"ndp",
	"dotnet",
	"ue4prereq",
	"ueprereq",
	"directx",
	"oalinst",
	"physx",
	"msiexec",
}

var crashKeywords = []string{
	"crashhandler",
	"crashreporter",
	"crashreport",
	"unitycrash",
	"bugsplat",
	"bsndrpt",
	"telemetry",
	"diagnostics",
}

var auxKeywords = []string{
	"cefprocess",
	"cefsubprocess",
	"webhelper",
	"updater",
	"autoupdate",
	"patcher",
	"activation",
	"benchmark",
	"config",
	"settings",
	"options",
	"editor",
	"dedicated",
	"server",
	"modmanager",
	"helper",
	"elevate",
	"cleanup",
	"register",
	"firewall",
	"anticheat",
	"easyanticheat",
	"battleye",
	"steamcmd",
	"ffmpeg",
	"7za",
	"unrar",
	"curl",
	"python",
	"node",
	"java",
	"javaw",
}

var (
	reBrackets   = regexp.MustCompile(`\[[^\]]*\]`)
	reParensTags = regexp.MustCompile(`\([^)]*\)`)
	reSpaces     = regexp.MustCompile(`\s+`)
)

// ScanFolder scans rootDir for .exe files up to maxScanDepth subdirectories deep,
// classifies likely game binaries, marks already-added paths, and recommends one
// primary executable per game folder.
func ScanFolder(rootDir string, existingExecPaths []string) (ScanResult, error) {
	cleanedRoot := filepath.Clean(strings.TrimSpace(rootDir))
	if cleanedRoot == "" || cleanedRoot == "." {
		return ScanResult{}, errors.New("selecione uma pasta válida para escanear")
	}

	info, err := os.Stat(cleanedRoot)
	if err != nil {
		return ScanResult{}, err
	}
	if !info.IsDir() {
		return ScanResult{}, errors.New("o caminho selecionado não é uma pasta")
	}

	existingSet := make(map[string]bool, len(existingExecPaths))
	for _, p := range existingExecPaths {
		p = strings.TrimSpace(p)
		if p != "" {
			existingSet[normalizePath(p)] = true
		}
	}

	result := ScanResult{
		RootDir:    cleanedRoot,
		Candidates: []Candidate{},
	}

	depths := make([]int, 0)

	err = filepath.WalkDir(cleanedRoot, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			if d != nil && d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}

		rel, err := filepath.Rel(cleanedRoot, path)
		if err != nil {
			return nil
		}

		if d.IsDir() {
			if rel == "." {
				return nil
			}
			depth := pathDepth(rel)
			if depth > maxScanDepth {
				return filepath.SkipDir
			}
			lowerName := strings.ToLower(d.Name())
			if skippedDirs[lowerName] {
				return filepath.SkipDir
			}
			if lowerName == "engine" && depth >= 2 {
				return filepath.SkipDir
			}
			return nil
		}

		if !strings.EqualFold(filepath.Ext(d.Name()), ".exe") {
			return nil
		}

		relSlash := filepath.ToSlash(rel)
		relDir := filepath.Dir(rel)
		fileDepth := 0
		var folderName string
		if relDir == "." {
			folderName = filepath.Base(cleanedRoot)
		} else {
			fileDepth = pathDepth(relDir)
			if idx := strings.Index(relSlash, "/"); idx > 0 {
				folderName = relSlash[:idx]
			} else {
				folderName = filepath.Base(cleanedRoot)
			}
		}

		var sizeBytes int64
		if fi, infoErr := d.Info(); infoErr == nil {
			sizeBytes = fi.Size()
		}

		likely, reason := classifyExecutable(d.Name())
		cleanedExec := filepath.Clean(path)
		alreadyAdded := existingSet[normalizePath(cleanedExec)]

		result.TotalScanned++
		if !likely {
			result.FilteredCount++
		}
		if alreadyAdded {
			result.AlreadyInLib++
		}

		result.Candidates = append(result.Candidates, Candidate{
			Title:          cleanGameTitle(folderName),
			ExecutablePath: cleanedExec,
			WorkingDir:     filepath.Dir(cleanedExec),
			FolderName:     folderName,
			RelativePath:   relSlash,
			FileName:       d.Name(),
			SizeBytes:      sizeBytes,
			LikelyGame:     likely,
			Recommended:    false,
			FilteredReason: reason,
			AlreadyAdded:   alreadyAdded,
		})
		depths = append(depths, fileDepth)
		return nil
	})
	if err != nil {
		return ScanResult{}, err
	}

	markRecommended(result.Candidates, depths)

	sort.Slice(result.Candidates, func(i, j int) bool {
		a, b := result.Candidates[i], result.Candidates[j]
		if a.Recommended != b.Recommended {
			return a.Recommended
		}
		if a.LikelyGame != b.LikelyGame {
			return a.LikelyGame
		}
		if a.AlreadyAdded != b.AlreadyAdded {
			return !a.AlreadyAdded
		}
		ta := strings.ToLower(a.Title)
		tb := strings.ToLower(b.Title)
		if ta != tb {
			return ta < tb
		}
		if a.SizeBytes != b.SizeBytes {
			return a.SizeBytes > b.SizeBytes
		}
		return strings.ToLower(a.RelativePath) < strings.ToLower(b.RelativePath)
	})

	return result, nil
}

func markRecommended(candidates []Candidate, depths []int) {
	groups := make(map[string][]int)
	for i, c := range candidates {
		if !c.LikelyGame || c.AlreadyAdded {
			continue
		}
		key := strings.ToLower(c.FolderName)
		groups[key] = append(groups[key], i)
	}

	for _, idxs := range groups {
		var maxSize int64
		for _, idx := range idxs {
			if candidates[idx].SizeBytes > maxSize {
				maxSize = candidates[idx].SizeBytes
			}
		}

		bestIdx := idxs[0]
		bestScore := -1_000_000
		for _, idx := range idxs {
			c := candidates[idx]
			score := scoreCandidate(c, depths[idx], maxSize)
			if score > bestScore ||
				(score == bestScore && c.SizeBytes > candidates[bestIdx].SizeBytes) ||
				(score == bestScore && c.SizeBytes == candidates[bestIdx].SizeBytes && c.RelativePath < candidates[bestIdx].RelativePath) {
				bestScore = score
				bestIdx = idx
			}
		}
		candidates[bestIdx].Recommended = true
	}
}

func scoreCandidate(c Candidate, depth int, maxSize int64) int {
	score := 0
	stem := strings.ToLower(strings.TrimSuffix(c.FileName, filepath.Ext(c.FileName)))

	if strings.HasSuffix(stem, "-shipping") {
		score += 40
	}
	if stemsResemble(stem, c.FolderName) {
		score += 30
	}
	if depth <= 1 {
		score += 20
	}
	if maxSize > 0 && c.SizeBytes == maxSize {
		score += 25
	}
	if strings.Contains(stem, "launcher") {
		score -= 15
	}
	return score
}

func stemsResemble(stem, folderName string) bool {
	a := alphaNumOnly(stem)
	b := alphaNumOnly(folderName)
	if a == "" || b == "" {
		return false
	}
	if a == b {
		return true
	}
	if len(b) >= 4 && strings.Contains(a, b) {
		return true
	}
	if len(a) >= 4 && strings.Contains(b, a) {
		return true
	}
	return false
}

func alphaNumOnly(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func classifyExecutable(fileName string) (bool, string) {
	stem := strings.ToLower(strings.TrimSuffix(fileName, filepath.Ext(fileName)))
	for _, kw := range installerKeywords {
		if strings.Contains(stem, kw) {
			return false, "Instalador/desinstalador"
		}
	}
	for _, kw := range crashKeywords {
		if strings.Contains(stem, kw) {
			return false, "Crash handler"
		}
	}
	for _, kw := range auxKeywords {
		if strings.Contains(stem, kw) {
			return false, "Utilitário/auxiliar"
		}
	}
	return true, ""
}

func cleanGameTitle(folderName string) string {
	s := strings.TrimSpace(folderName)
	if s == "" {
		return "Jogo"
	}

	stripped := reBrackets.ReplaceAllString(s, " ")
	stripped = reParensTags.ReplaceAllString(stripped, " ")
	stripped = strings.TrimSpace(stripped)
	if stripped != "" {
		s = stripped
	}

	if strings.Contains(s, "_") || (strings.Contains(s, ".") && !strings.Contains(s, " ")) {
		s = strings.ReplaceAll(s, "_", " ")
		s = strings.ReplaceAll(s, ".", " ")
	}
	s = reSpaces.ReplaceAllString(s, " ")
	s = strings.TrimSpace(s)
	if s == "" {
		return strings.TrimSpace(folderName)
	}
	return s
}

func pathDepth(rel string) int {
	if rel == "" || rel == "." {
		return 0
	}
	return strings.Count(filepath.ToSlash(rel), "/") + 1
}

func normalizePath(p string) string {
	return strings.ToLower(filepath.Clean(p))
}
