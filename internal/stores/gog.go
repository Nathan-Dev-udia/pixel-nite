package stores

import (
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"

	"pixelnite/internal/winproc"
)

var regValRe = regexp.MustCompile(`^\s*([^\s]+)\s+REG_\w+\s+(.*)$`)

// ScanGOGGames discovers installed GOG Galaxy games from the Windows registry.
func ScanGOGGames() ([]StoreGame, bool) {
	keys := []string{
		`HKLM\SOFTWARE\WOW6432Node\GOG.com\Games`,
		`HKLM\SOFTWARE\GOG.com\Games`,
	}
	foundAnyKey := false
	seen := make(map[string]bool)
	out := []StoreGame{}

	for _, key := range keys {
		cmd := exec.Command("reg", "query", key, "/s")
		winproc.HideWindow(cmd)
		raw, err := cmd.Output()
		if err != nil {
			continue
		}
		foundAnyKey = true
		for _, g := range ParseGOGRegistryOutput(string(raw)) {
			k := g.StoreAppID
			if k == "" {
				k = NormalizeTitle(g.Title)
			}
			if seen[k] {
				continue
			}
			seen[k] = true
			out = append(out, g)
		}
	}
	return out, foundAnyKey
}

// ParseGOGRegistryOutput parses `reg query ...\GOG.com\Games /s` output.
func ParseGOGRegistryOutput(output string) []StoreGame {
	games := []StoreGame{}
	var current map[string]string
	currentKeyID := ""

	flush := func() {
		if current == nil {
			return
		}
		title := strings.TrimSpace(current["gamename"])
		exe := strings.TrimSpace(current["exe"])
		path := strings.TrimSpace(current["path"])
		workDir := strings.TrimSpace(current["workingdir"])
		gameID := strings.TrimSpace(current["gameid"])
		if gameID == "" {
			gameID = currentKeyID
		}
		if workDir == "" && exe != "" {
			workDir = filepath.Dir(exe)
		} else if workDir == "" {
			workDir = path
		}
		if title != "" && (exe != "" || gameID != "") {
			launchURI := ""
			if gameID != "" && exe == "" {
				launchURI = "goggalaxy://openGameView/" + gameID
			}
			games = append(games, StoreGame{
				Store:          "gog",
				StoreAppID:     gameID,
				Title:          title,
				LaunchURI:      launchURI,
				ExecutablePath: exe,
				WorkingDir:     workDir,
				InstallDir:     path,
			})
		}
		current = nil
		currentKeyID = ""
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
			parts := strings.Split(trimmed, `\`)
			currentKeyID = parts[len(parts)-1]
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
