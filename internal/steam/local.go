package steam

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"pixelnite/internal/winproc"
)

var (
	vdfPairRe      = regexp.MustCompile(`"([^"]+)"\s+"([^"]*)"`)
	steamIDKeyRe   = regexp.MustCompile(`^\s*"(\d{17})"\s*$`)
	regPathLineRe  = regexp.MustCompile(`(?i)SteamPath\s+REG_\w+\s+(.+)`)
	nonGameNameRe  = regexp.MustCompile(`(?i)(steamworks common redistributables|proton\s|steam linux runtime)`)
)

// FindSteamPath locates the local Steam installation directory on Windows.
func FindSteamPath() string {
	regCmd := exec.Command("reg", "query", `HKCU\Software\Valve\Steam`, "/v", "SteamPath")
	winproc.HideWindow(regCmd)
	out, err := regCmd.Output()
	if err == nil {
		for _, line := range strings.Split(string(out), "\n") {
			if m := regPathLineRe.FindStringSubmatch(strings.TrimSpace(line)); len(m) >= 2 {
				p := filepath.Clean(strings.TrimSpace(m[1]))
				if dirExists(p) {
					return p
				}
			}
		}
	}

	candidates := []string{
		`C:\Program Files (x86)\Steam`,
		`C:\Program Files\Steam`,
		`D:\Steam`,
		`D:\Program Files (x86)\Steam`,
		`E:\Steam`,
	}
	for _, p := range candidates {
		if dirExists(p) {
			return p
		}
	}
	return ""
}

func dirExists(p string) bool {
	info, err := os.Stat(p)
	return err == nil && info.IsDir()
}

// DetectLocalAccounts reads <steamPath>/config/loginusers.vdf and returns remembered accounts.
func DetectLocalAccounts(steamPath string) []LocalAccount {
	if strings.TrimSpace(steamPath) == "" {
		return []LocalAccount{}
	}
	raw, err := os.ReadFile(filepath.Join(steamPath, "config", "loginusers.vdf"))
	if err != nil {
		return []LocalAccount{}
	}
	return ParseLoginUsersVDF(string(raw))
}

// ParseLoginUsersVDF parses the content of Steam's loginusers.vdf file.
func ParseLoginUsersVDF(content string) []LocalAccount {
	lines := strings.Split(content, "\n")
	accounts := []LocalAccount{}
	var current *LocalAccount
	depth := 0

	for _, rawLine := range lines {
		line := strings.TrimSpace(rawLine)
		if line == "" {
			continue
		}
		if line == "{" {
			depth++
			continue
		}
		if line == "}" {
			if depth == 2 && current != nil {
				if current.PersonaName == "" {
					current.PersonaName = current.AccountName
				}
				accounts = append(accounts, *current)
				current = nil
			}
			if depth > 0 {
				depth--
			}
			continue
		}
		if depth == 1 {
			if m := steamIDKeyRe.FindStringSubmatch(line); len(m) >= 2 {
				current = &LocalAccount{SteamID: m[1]}
			}
			continue
		}
		if depth == 2 && current != nil {
			if m := vdfPairRe.FindStringSubmatch(line); len(m) >= 3 {
				key := strings.ToLower(m[1])
				val := m[2]
				switch key {
				case "accountname":
					current.AccountName = val
				case "personaname":
					current.PersonaName = val
				case "mostrecent":
					current.MostRecent = val == "1"
				}
			}
		}
	}

	sort.Slice(accounts, func(i, j int) bool {
		if accounts[i].MostRecent != accounts[j].MostRecent {
			return accounts[i].MostRecent
		}
		return strings.ToLower(accounts[i].PersonaName) < strings.ToLower(accounts[j].PersonaName)
	})
	return accounts
}

// ScanInstalledApps discovers all Steam libraries and installed app manifests.
func ScanInstalledApps(steamPath string) map[int]InstalledApp {
	out := make(map[int]InstalledApp)
	if strings.TrimSpace(steamPath) == "" {
		return out
	}

	libs := collectLibraryFolders(steamPath)
	for _, lib := range libs {
		steamapps := filepath.Join(lib, "steamapps")
		entries, err := os.ReadDir(steamapps)
		if err != nil {
			continue
		}
		for _, entry := range entries {
			if entry.IsDir() {
				continue
			}
			name := strings.ToLower(entry.Name())
			if !strings.HasPrefix(name, "appmanifest_") || !strings.HasSuffix(name, ".acf") {
				continue
			}
			raw, err := os.ReadFile(filepath.Join(steamapps, entry.Name()))
			if err != nil {
				continue
			}
			app, ok := ParseAppManifest(string(raw), lib)
			if !ok {
				continue
			}
			if shouldSkipInstalledApp(app) {
				continue
			}
			out[app.AppID] = app
		}
	}
	return out
}

func shouldSkipInstalledApp(app InstalledApp) bool {
	if app.AppID <= 0 || app.AppID == 228980 {
		return true
	}
	if nonGameNameRe.MatchString(app.Name) {
		return true
	}
	return false
}

func collectLibraryFolders(steamPath string) []string {
	seen := make(map[string]bool)
	libs := []string{}
	add := func(p string) {
		p = filepath.Clean(strings.TrimSpace(p))
		if p == "" || !dirExists(p) {
			return
		}
		key := strings.ToLower(p)
		if seen[key] {
			return
		}
		seen[key] = true
		libs = append(libs, p)
	}

	add(steamPath)
	raw, err := os.ReadFile(filepath.Join(steamPath, "steamapps", "libraryfolders.vdf"))
	if err == nil {
		for _, p := range ParseLibraryFoldersVDF(string(raw)) {
			add(p)
		}
	}
	return libs
}

// ParseLibraryFoldersVDF extracts library paths from Steam's libraryfolders.vdf.
func ParseLibraryFoldersVDF(content string) []string {
	paths := []string{}
	for _, rawLine := range strings.Split(content, "\n") {
		m := vdfPairRe.FindStringSubmatch(strings.TrimSpace(rawLine))
		if len(m) < 3 {
			continue
		}
		key := strings.ToLower(m[1])
		if key == "path" {
			val := strings.ReplaceAll(m[2], `\\`, `\`)
			if strings.TrimSpace(val) != "" {
				paths = append(paths, val)
			}
		}
	}
	return paths
}

// ParseAppManifest extracts basic metadata from an appmanifest_*.acf file.
func ParseAppManifest(content string, libraryDir string) (InstalledApp, bool) {
	var app InstalledApp
	app.LibraryDir = libraryDir
	for _, rawLine := range strings.Split(content, "\n") {
		m := vdfPairRe.FindStringSubmatch(strings.TrimSpace(rawLine))
		if len(m) < 3 {
			continue
		}
		key := strings.ToLower(m[1])
		val := strings.TrimSpace(m[2])
		switch key {
		case "appid":
			if id, err := strconv.Atoi(val); err == nil {
				app.AppID = id
			}
		case "name":
			app.Name = val
		case "installdir":
			app.InstallDir = val
		case "lastplayed":
			if ts, err := strconv.ParseInt(val, 10, 64); err == nil {
				app.LastPlayedUnix = ts
			}
		}
	}
	if app.AppID <= 0 || app.Name == "" {
		return InstalledApp{}, false
	}
	return app, true
}
