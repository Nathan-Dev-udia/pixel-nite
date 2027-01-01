package uninstaller

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"unicode"

	"pixelnite/internal/library"
)

// ActionKind identifies which uninstall strategy was chosen for a game.
type ActionKind string

const (
	KindSteam            ActionKind = "steam"
	KindUninstallerExe   ActionKind = "uninstaller_exe"
	KindRegistry         ActionKind = "registry"
	KindRomRecycle       ActionKind = "rom_recycle"
	KindWindowsApps      ActionKind = "windows_apps"
	KindExplorerFallback ActionKind = "explorer_fallback"
)

// RegistryEntry mirrors the relevant values from Windows Uninstall registry keys.
type RegistryEntry struct {
	DisplayName     string
	InstallLocation string
	UninstallString string
}

// Action describes the resolved uninstall operation and user-facing PT-BR status message.
type Action struct {
	Kind       ActionKind
	Command    string
	Args       []string
	WorkingDir string
	TargetPath string
	RawCmdLine string
	Message    string
}

var steamURIRe = regexp.MustCompile(`(?i)steam://rungameid/(\d+)`)

var exactUninstallerNames = []string{
	"unins000.exe",
	"unins001.exe",
	"uninstall.exe",
	"uninstaller.exe",
	"uninst.exe",
	"uninstallgame.exe",
}

var nestedBinDirNames = map[string]bool{
	"bin":      true,
	"binaries": true,
	"win64":    true,
	"win32":    true,
	"x64":      true,
	"x86":      true,
	"shipping": true,
	"retail":   true,
	"game":     true,
}

var genericTopDirNames = map[string]bool{
	"program files":       true,
	"program files (x86)": true,
	"games":               true,
	"jogos":               true,
	"steamapps":           true,
	"common":              true,
	"windows":             true,
	"users":               true,
}

// ExtractSteamAppID returns the Steam AppID from SteamAppID or a steam://rungameid/<id> URI.
func ExtractSteamAppID(g library.Game) int {
	if g.SteamAppID > 0 {
		return g.SteamAppID
	}
	for _, raw := range []string{g.ExecutablePath, g.Args} {
		if m := steamURIRe.FindStringSubmatch(raw); len(m) == 2 {
			id := 0
			for _, ch := range m[1] {
				if ch < '0' || ch > '9' {
					id = 0
					break
				}
				id = id*10 + int(ch-'0')
			}
			if id > 0 {
				return id
			}
		}
	}
	return 0
}

// NormalizeMatchName lowercases and strips trademark glyphs and punctuation for fuzzy exact matching.
func NormalizeMatchName(s string) string {
	s = strings.ToLower(s)
	var b strings.Builder
	b.Grow(len(s))
	lastSpace := true
	for _, r := range s {
		switch r {
		case '™', '®', '©':
			continue
		}
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
			lastSpace = false
		} else if !lastSpace {
			b.WriteByte(' ')
			lastSpace = true
		}
	}
	return strings.TrimSpace(b.String())
}

// ParseWindowsCommandLine splits a Windows UninstallString into executable and arguments.
// For MsiExec /I{GUID}, it rewrites /I (or -I) to /X so Windows uninstalls instead of repairing.
func ParseWindowsCommandLine(raw string) (string, []string) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return "", nil
	}

	var tokens []string
	var cur strings.Builder
	inQuote := false
	hasToken := false

	for i := 0; i < len(s); i++ {
		ch := s[i]
		if ch == '"' {
			inQuote = !inQuote
			hasToken = true
			continue
		}
		if !inQuote && (ch == ' ' || ch == '\t') {
			if hasToken {
				tokens = append(tokens, cur.String())
				cur.Reset()
				hasToken = false
			}
			continue
		}
		cur.WriteByte(ch)
		hasToken = true
	}
	if hasToken {
		tokens = append(tokens, cur.String())
	}
	if len(tokens) == 0 {
		return "", nil
	}

	exe := tokens[0]
	args := tokens[1:]

	// Handle unquoted paths containing spaces ending in .exe (e.g. C:\Games\My Game\uninstall.exe /S).
	if len(args) > 0 && !strings.HasPrefix(s, `"`) && !strings.HasSuffix(strings.ToLower(exe), ".exe") && !strings.HasSuffix(strings.ToLower(exe), ".cmd") && !strings.HasSuffix(strings.ToLower(exe), ".bat") {
		joined := exe
		for i, tok := range args {
			joined += " " + tok
			low := strings.ToLower(tok)
			if strings.HasSuffix(low, ".exe") || strings.HasSuffix(low, ".cmd") || strings.HasSuffix(low, ".bat") {
				exe = joined
				args = args[i+1:]
				break
			}
		}
	}

	baseExe := strings.ToLower(filepath.Base(strings.ReplaceAll(exe, `\`, `/`)))
	if baseExe == "msiexec.exe" || baseExe == "msiexec" {
		for i, a := range args {
			upper := strings.ToUpper(a)
			if strings.HasPrefix(upper, "/I{") || strings.HasPrefix(upper, "-I{") {
				args[i] = "/X" + a[2:]
			} else if (upper == "/I" || upper == "-I") && i+1 < len(args) && strings.HasPrefix(args[i+1], "{") {
				args[i] = "/X"
			}
		}
	}

	return exe, args
}

func isURI(s string) bool {
	trimmed := strings.TrimSpace(strings.ToLower(s))
	if trimmed == "" {
		return false
	}
	// Avoid confusing Windows drive letters (e.g. "c:\...") with URL schemes.
	if len(trimmed) >= 2 && trimmed[0] >= 'a' && trimmed[0] <= 'z' && trimmed[1] == ':' {
		return false
	}
	return strings.Contains(trimmed, "://")
}

func isGenericOrRootDir(dir string) bool {
	clean := filepath.Clean(strings.TrimSpace(dir))
	if clean == "" || clean == "." || clean == `\` || clean == "/" {
		return true
	}
	vol := filepath.VolumeName(clean)
	rest := strings.TrimPrefix(clean, vol)
	rest = strings.Trim(rest, `\/`)
	if rest == "" {
		return true
	}
	base := strings.ToLower(filepath.Base(clean))
	parts := strings.FieldsFunc(rest, func(r rune) bool { return r == '\\' || r == '/' })
	if len(parts) <= 1 && genericTopDirNames[base] {
		return true
	}
	return genericTopDirNames[base] && len(parts) <= 2 && strings.Contains(strings.ToLower(clean), "steamapps")
}

func hasEnoughPathDepth(dir string) bool {
	clean := filepath.Clean(strings.TrimSpace(dir))
	if clean == "" || clean == "." {
		return false
	}
	vol := filepath.VolumeName(clean)
	rest := strings.TrimPrefix(clean, vol)
	rest = strings.Trim(rest, `\/`)
	if rest == "" {
		return false
	}
	parts := strings.FieldsFunc(rest, func(r rune) bool { return r == '\\' || r == '/' })
	return len(parts) >= 2 && !isGenericOrRootDir(clean)
}

func isPathWithin(candidate, root string) bool {
	c := strings.ToLower(filepath.Clean(strings.TrimSpace(candidate)))
	r := strings.ToLower(filepath.Clean(strings.TrimSpace(root)))
	if c == "" || r == "" || c == "." || r == "." {
		return false
	}
	// Normalize separators so cross-style paths match in unit tests.
	c = strings.ReplaceAll(c, `/`, `\`)
	r = strings.TrimRight(strings.ReplaceAll(r, `/`, `\`), `\`)
	if c == r {
		return true
	}
	return strings.HasPrefix(c, r+`\`)
}

// FindLocalUninstaller searches the game's directory (and up to 2 parents when inside nested
// binary folders like Binaries\Win64) for common uninstaller executables.
func FindLocalUninstaller(execPath, workingDir string) string {
	seen := make(map[string]bool)
	var dirs []string

	addCandidateChain := func(startDir string) {
		dir := strings.TrimSpace(startDir)
		if dir == "" {
			return
		}
		dir = filepath.Clean(dir)
		for depth := 0; depth <= 2; depth++ {
			if isGenericOrRootDir(dir) {
				break
			}
			key := strings.ToLower(dir)
			if !seen[key] {
				seen[key] = true
				dirs = append(dirs, dir)
			}
			base := strings.ToLower(filepath.Base(dir))
			if !nestedBinDirNames[base] {
				break
			}
			parent := filepath.Dir(dir)
			if parent == dir || isGenericOrRootDir(parent) {
				break
			}
			dir = parent
		}
	}

	if strings.TrimSpace(workingDir) != "" {
		addCandidateChain(workingDir)
	}
	if strings.TrimSpace(execPath) != "" && !isURI(execPath) {
		addCandidateChain(filepath.Dir(execPath))
	}

	for _, dir := range dirs {
		entries, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		byLower := make(map[string]string, len(entries))
		var exes []string
		for _, ent := range entries {
			if ent.IsDir() {
				continue
			}
			name := ent.Name()
			low := strings.ToLower(name)
			if strings.HasSuffix(low, ".exe") {
				byLower[low] = name
				exes = append(exes, name)
			}
		}
		for _, target := range exactUninstallerNames {
			if actual, ok := byLower[target]; ok {
				return filepath.Join(dir, actual)
			}
		}
		for _, name := range exes {
			low := strings.ToLower(name)
			if strings.HasPrefix(low, "unins") || strings.HasPrefix(low, "uninstall") {
				return filepath.Join(dir, name)
			}
		}
	}
	return ""
}

// MatchRegistryEntry finds the best Windows Uninstall entry matching the game title or install directory.
func MatchRegistryEntry(g library.Game, entries []RegistryEntry) *RegistryEntry {
	normTitle := NormalizeMatchName(g.Title)

	// Pass 1: exact normalized DisplayName match.
	if normTitle != "" {
		for i := range entries {
			e := &entries[i]
			if strings.TrimSpace(e.UninstallString) == "" {
				continue
			}
			if NormalizeMatchName(e.DisplayName) == normTitle {
				return e
			}
		}
	}

	// Pass 2: install location containment match (requires non-root install dir).
	var gamePaths []string
	if strings.TrimSpace(g.ExecutablePath) != "" && !isURI(g.ExecutablePath) {
		gamePaths = append(gamePaths, g.ExecutablePath)
	}
	if strings.TrimSpace(g.WorkingDir) != "" {
		gamePaths = append(gamePaths, g.WorkingDir)
	}
	if len(gamePaths) == 0 {
		return nil
	}

	for i := range entries {
		e := &entries[i]
		if strings.TrimSpace(e.UninstallString) == "" || !hasEnoughPathDepth(e.InstallLocation) {
			continue
		}
		for _, gp := range gamePaths {
			if isPathWithin(gp, e.InstallLocation) {
				return e
			}
		}
	}
	return nil
}

// Resolve selects the safest uninstall action without ever deleting an entire directory blindly.
func Resolve(g library.Game, regEntries []RegistryEntry) Action {
	if appID := ExtractSteamAppID(g); appID > 0 {
		return Action{
			Kind:    KindSteam,
			Command: fmt.Sprintf("steam://uninstall/%d", appID),
			Message: fmt.Sprintf("Desinstalador da Steam aberto para \"%s\". Horas e troféus foram mantidos.", g.Title),
		}
	}

	if romPath := strings.TrimSpace(g.RomPath); romPath != "" {
		if info, err := os.Stat(romPath); err == nil && !info.IsDir() {
			return Action{
				Kind:       KindRomRecycle,
				TargetPath: romPath,
				Message:    fmt.Sprintf("ROM de \"%s\" enviada para a Lixeira. Horas e troféus foram mantidos.", g.Title),
			}
		}
		return Action{
			Kind:       KindRomRecycle,
			TargetPath: "",
			Message:    fmt.Sprintf("Arquivo ROM já não existe. \"%s\" removido da lista (horas e troféus mantidos).", g.Title),
		}
	}

	execPath := strings.TrimSpace(g.ExecutablePath)
	if execPath != "" && !isURI(execPath) {
		if uninst := FindLocalUninstaller(execPath, g.WorkingDir); uninst != "" {
			return Action{
				Kind:       KindUninstallerExe,
				Command:    uninst,
				WorkingDir: filepath.Dir(uninst),
				Message:    fmt.Sprintf("Desinstalador iniciado para \"%s\". Horas e troféus foram mantidos.", g.Title),
			}
		}
	}

	if entry := MatchRegistryEntry(g, regEntries); entry != nil {
		exe, args := ParseWindowsCommandLine(entry.UninstallString)
		return Action{
			Kind:       KindRegistry,
			Command:    exe,
			Args:       args,
			RawCmdLine: entry.UninstallString,
			WorkingDir: strings.TrimSpace(entry.InstallLocation),
			Message:    fmt.Sprintf("Desinstalador do Windows iniciado para \"%s\". Horas e troféus foram mantidos.", g.Title),
		}
	}

	lowExec := strings.ToLower(execPath)
	lowArgs := strings.ToLower(g.Args)
	if isURI(execPath) || strings.HasPrefix(lowExec, "shell:") || strings.Contains(lowArgs, "shell:appsfolder") {
		return Action{
			Kind:    KindWindowsApps,
			Command: "ms-settings:appsfeatures",
			Message: fmt.Sprintf("Aplicativos do Windows abertos para desinstalar \"%s\". Horas e troféus foram mantidos.", g.Title),
		}
	}

	target := ""
	if execPath != "" {
		if _, err := os.Stat(execPath); err == nil {
			target = execPath
		}
	}
	if target == "" && strings.TrimSpace(g.WorkingDir) != "" {
		if info, err := os.Stat(g.WorkingDir); err == nil && info.IsDir() {
			target = g.WorkingDir
		}
	}
	if target != "" {
		return Action{
			Kind:       KindExplorerFallback,
			TargetPath: target,
			Message:    fmt.Sprintf("Nenhum desinstalador encontrado. Pasta de \"%s\" aberta no Explorer. Horas e troféus foram mantidos.", g.Title),
		}
	}
	return Action{
		Kind:       KindExplorerFallback,
		TargetPath: "",
		Message:    fmt.Sprintf("Arquivos de \"%s\" não encontrados no disco. Removido da lista (horas e troféus mantidos).", g.Title),
	}
}
