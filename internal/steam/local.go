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

const steamID64Base uint64 = 76561197960265728

var (
	vdfPairRe      = regexp.MustCompile(`"([^"]+)"\s+"([^"]*)"`)
	vdfSingleKeyRe = regexp.MustCompile(`^"([^"]+)"$`)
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

// SteamID64ToAccountID converts a 17-digit SteamID64 string to Steam's 32-bit account ID used in userdata/.
func SteamID64ToAccountID(steamID64 string) (uint64, bool) {
	id, err := strconv.ParseUint(strings.TrimSpace(steamID64), 10, 64)
	if err != nil || id <= steamID64Base {
		return 0, false
	}
	return id - steamID64Base, true
}

// ReadLocalPlaytimes reads cached per-game Playtime (minutes) and LastPlayed timestamps from Steam's localconfig.vdf.
func ReadLocalPlaytimes(steamPath string, steamID64 string) map[int]LocalPlaytime {
	merged := make(map[int]LocalPlaytime)
	if strings.TrimSpace(steamPath) == "" {
		return merged
	}

	mergeFrom := func(filePath string) {
		raw, err := os.ReadFile(filePath)
		if err != nil {
			return
		}
		for appID, lp := range ParseLocalConfigPlaytimes(string(raw)) {
			existing := merged[appID]
			existing.AppID = appID
			if lp.PlaytimeMinutes > existing.PlaytimeMinutes {
				existing.PlaytimeMinutes = lp.PlaytimeMinutes
			}
			if lp.LastPlayedUnix > existing.LastPlayedUnix {
				existing.LastPlayedUnix = lp.LastPlayedUnix
			}
			merged[appID] = existing
		}
	}

	if accID, ok := SteamID64ToAccountID(steamID64); ok {
		preferred := filepath.Join(steamPath, "userdata", strconv.FormatUint(accID, 10), "config", "localconfig.vdf")
		mergeFrom(preferred)
		if len(merged) > 0 {
			return merged
		}
	}

	userdataDir := filepath.Join(steamPath, "userdata")
	entries, err := os.ReadDir(userdataDir)
	if err != nil {
		return merged
	}
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		mergeFrom(filepath.Join(userdataDir, entry.Name(), "config", "localconfig.vdf"))
	}
	return merged
}

// ParseLocalConfigPlaytimes extracts Playtime (minutes) and LastPlayed timestamps from Steam's localconfig.vdf.
// Only entries directly under Software > Valve > Steam > apps > <appID> are parsed.
func ParseLocalConfigPlaytimes(content string) map[int]LocalPlaytime {
	out := make(map[int]LocalPlaytime)
	stack := make([]string, 0, 12)
	pendingKey := ""

	for _, rawLine := range strings.Split(content, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" {
			continue
		}
		if line == "{" {
			stack = append(stack, pendingKey)
			pendingKey = ""
			continue
		}
		if line == "}" {
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
			pendingKey = ""
			continue
		}
		if m := vdfPairRe.FindStringSubmatch(line); len(m) >= 3 {
			pendingKey = ""
			if len(stack) >= 3 &&
				strings.EqualFold(stack[len(stack)-3], "steam") &&
				strings.EqualFold(stack[len(stack)-2], "apps") {
				appID, err := strconv.Atoi(strings.TrimSpace(stack[len(stack)-1]))
				if err != nil || appID <= 0 {
					continue
				}
				key := strings.ToLower(strings.TrimSpace(m[1]))
				val := strings.TrimSpace(m[2])
				switch key {
				case "playtime", "playtimeforever":
					if mins, pErr := strconv.Atoi(val); pErr == nil && mins > 0 {
						lp := out[appID]
						lp.AppID = appID
						if mins > lp.PlaytimeMinutes {
							lp.PlaytimeMinutes = mins
						}
						out[appID] = lp
					}
				case "lastplayed":
					if ts, pErr := strconv.ParseInt(val, 10, 64); pErr == nil && ts > 0 {
						lp := out[appID]
						lp.AppID = appID
						if ts > lp.LastPlayedUnix {
							lp.LastPlayedUnix = ts
						}
						out[appID] = lp
					}
				}
			}
			continue
		}
		if m := vdfSingleKeyRe.FindStringSubmatch(line); len(m) >= 2 {
			pendingKey = m[1]
		}
	}
	return out
}
