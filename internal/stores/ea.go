package stores

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"pixelnite/internal/winproc"
)

// ScanEAGames discovers Electronic Arts / EA App installed games from Windows Uninstall registry keys.
func ScanEAGames() ([]StoreGame, bool) {
	keys := []string{
		`HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall`,
		`HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall`,
	}
	eaAppInstalled := dirExistsSimple(filepath.Join(os.Getenv("ProgramFiles"), "Electronic Arts", "EA Desktop"))
	seen := make(map[string]bool)
	out := []StoreGame{}

	for _, key := range keys {
		cmd := exec.Command("reg", "query", key, "/s")
		winproc.HideWindow(cmd)
		raw, err := cmd.Output()
		if err != nil {
			continue
		}
		for _, g := range ParseEARegistryOutput(string(raw)) {
			k := NormalizeTitle(g.Title)
			if k == "" || seen[k] {
				continue
			}
			seen[k] = true
			out = append(out, g)
		}
	}
	return out, eaAppInstalled || len(out) > 0
}

func dirExistsSimple(p string) bool {
	if strings.TrimSpace(p) == "" {
		return false
	}
	info, err := os.Stat(p)
	return err == nil && info.IsDir()
}

// ParseEARegistryOutput extracts EA-published games from Windows Uninstall registry output.
func ParseEARegistryOutput(output string) []StoreGame {
	games := []StoreGame{}
	var current map[string]string

	flush := func() {
		if current == nil {
			return
		}
		pub := strings.ToLower(strings.TrimSpace(current["publisher"]))
		title := strings.TrimSpace(current["displayname"])
		installLoc := strings.TrimSpace(current["installlocation"])
		icon := strings.TrimSpace(current["displayicon"])

		if title != "" && installLoc != "" &&
			(strings.Contains(pub, "electronic arts") || strings.Contains(pub, "ea games") || strings.Contains(pub, "ea sports")) {
			lcTitle := strings.ToLower(title)
			if !strings.Contains(lcTitle, "ea app") &&
				!strings.Contains(lcTitle, "origin") &&
				!strings.Contains(lcTitle, "redistributable") &&
				!strings.Contains(lcTitle, "anticheat") {
				exe := cleanDisplayIconPath(icon)
				games = append(games, StoreGame{
					Store:          "ea",
					StoreAppID:     NormalizeTitle(title),
					Title:          title,
					ExecutablePath: exe,
					WorkingDir:     installLoc,
					InstallDir:     installLoc,
				})
			}
		}
		current = nil
	}

	for _, rawLine := range strings.Split(output, "\n") {
		line := strings.TrimRight(rawLine, "\r")
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		if strings.HasPrefix(strings.ToUpper(trimmed), "HKEY_") {
			flush()
			current = make(map[string]string)
			continue
		}
		if current != nil {
			if m := regValRe.FindStringSubmatch(line); len(m) >= 3 {
				current[strings.ToLower(m[1])] = strings.TrimSpace(m[2])
			}
		}
	}
	flush()
	return games
}

func cleanDisplayIconPath(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if idx := strings.LastIndex(s, ","); idx > 0 {
		s = s[:idx]
	}
	s = strings.Trim(s, `" `)
	if strings.HasSuffix(strings.ToLower(s), ".exe") {
		return s
	}
	return ""
}
