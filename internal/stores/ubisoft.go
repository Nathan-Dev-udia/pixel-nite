package stores

import (
	"os/exec"
	"path/filepath"
	"strings"

	"pixelnite/internal/winproc"
)

// ScanUbisoftGames discovers installed Ubisoft Connect games via Windows Registry.
func ScanUbisoftGames() ([]StoreGame, bool) {
	installsCmd := exec.Command("reg", "query", `HKLM\SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs`, "/s")
	winproc.HideWindow(installsCmd)
	installsRaw, err := installsCmd.Output()
	if err != nil {
		return []StoreGame{}, false
	}

	displayNames := make(map[string]string)
	uninstallCmd := exec.Command("reg", "query", `HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall`, "/s")
	winproc.HideWindow(uninstallCmd)
	uninstallRaw, uErr := uninstallCmd.Output()
	if uErr == nil {
		displayNames = parseUplayUninstallNames(string(uninstallRaw))
	}
	return ParseUbisoftRegistryOutput(string(installsRaw), displayNames), true
}

func parseUplayUninstallNames(output string) map[string]string {
	out := make(map[string]string)
	currentID := ""
	for _, rawLine := range strings.Split(output, "\n") {
		line := strings.TrimRight(rawLine, "\r")
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(strings.ToUpper(trimmed), "HKEY_") {
			currentID = ""
			const marker = "Uplay Install "
			if idx := strings.Index(trimmed, marker); idx >= 0 {
				currentID = strings.TrimSpace(trimmed[idx+len(marker):])
			}
			continue
		}
		if currentID != "" {
			if m := regValRe.FindStringSubmatch(line); len(m) >= 3 && strings.EqualFold(m[1], "DisplayName") {
				out[currentID] = strings.TrimSpace(m[2])
			}
		}
	}
	return out
}

// ParseUbisoftRegistryOutput parses Ubisoft Launcher Installs registry output.
func ParseUbisoftRegistryOutput(installsOutput string, displayNames map[string]string) []StoreGame {
	games := []StoreGame{}
	currentID := ""
	installDir := ""

	flush := func() {
		if currentID == "" {
			return
		}
		title := ""
		if displayNames != nil {
			title = strings.TrimSpace(displayNames[currentID])
		}
		if title == "" && installDir != "" {
			title = filepath.Base(filepath.Clean(installDir))
		}
		if title != "" {
			games = append(games, StoreGame{
				Store:      "ubisoft",
				StoreAppID: currentID,
				Title:      title,
				LaunchURI:  "uplay://launch/" + currentID + "/0",
				WorkingDir: installDir,
				InstallDir: installDir,
			})
		}
		currentID = ""
		installDir = ""
	}

	for _, rawLine := range strings.Split(installsOutput, "\n") {
		line := strings.TrimRight(rawLine, "\r")
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		if strings.HasPrefix(strings.ToUpper(trimmed), "HKEY_") {
			flush()
			parts := strings.Split(trimmed, `\`)
			id := parts[len(parts)-1]
			if !strings.EqualFold(id, "Installs") {
				currentID = id
			}
			continue
		}
		if currentID != "" {
			if m := regValRe.FindStringSubmatch(line); len(m) >= 3 && strings.EqualFold(m[1], "InstallDir") {
				installDir = filepath.Clean(strings.TrimSpace(m[2]))
			}
		}
	}
	flush()
	return games
}
