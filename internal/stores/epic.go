package stores

import (
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

type epicManifest struct {
	AppName            string   `json:"AppName"`
	DisplayName        string   `json:"DisplayName"`
	CatalogNamespace   string   `json:"CatalogNamespace"`
	CatalogItemId      string   `json:"CatalogItemId"`
	InstallLocation    string   `json:"InstallLocation"`
	LaunchExecutable   string   `json:"LaunchExecutable"`
	AppCategories      []string `json:"AppCategories"`
	IsIncompleteInst   bool     `json:"bIsIncompleteInstall"`
}

// ScanEpicGames discovers installed games from Epic Games Launcher manifests.
func ScanEpicGames() ([]StoreGame, bool) {
	programData := os.Getenv("PROGRAMDATA")
	if strings.TrimSpace(programData) == "" {
		programData = `C:\ProgramData`
	}
	manifestsDir := filepath.Join(programData, "Epic", "EpicGamesLauncher", "Data", "Manifests")
	entries, err := os.ReadDir(manifestsDir)
	if err != nil {
		return []StoreGame{}, false
	}

	out := []StoreGame{}
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".item") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(manifestsDir, entry.Name()))
		if err != nil {
			continue
		}
		game, ok := ParseEpicManifestJSON(raw)
		if ok {
			out = append(out, game)
		}
	}
	return out, true
}

// ParseEpicManifestJSON parses a single Epic .item manifest file.
func ParseEpicManifestJSON(raw []byte) (StoreGame, bool) {
	var m epicManifest
	if err := json.Unmarshal(raw, &m); err != nil {
		return StoreGame{}, false
	}
	if m.IsIncompleteInst {
		return StoreGame{}, false
	}
	title := strings.TrimSpace(m.DisplayName)
	if title == "" {
		return StoreGame{}, false
	}
	for _, cat := range m.AppCategories {
		lc := strings.ToLower(strings.TrimSpace(cat))
		if lc == "engines" || lc == "plugins" || lc == "ue" {
			return StoreGame{}, false
		}
	}
	if strings.Contains(strings.ToLower(title), "unreal engine") {
		return StoreGame{}, false
	}

	launchURI := ""
	if m.CatalogNamespace != "" && m.CatalogItemId != "" && m.AppName != "" {
		appKey := fmt.Sprintf("%s:%s:%s", m.CatalogNamespace, m.CatalogItemId, m.AppName)
		launchURI = fmt.Sprintf("com.epicgames.launcher://apps/%s?action=launch&silent=true", url.QueryEscape(appKey))
	}

	installDir := strings.TrimSpace(m.InstallLocation)
	execPath := ""
	if installDir != "" && strings.TrimSpace(m.LaunchExecutable) != "" {
		candidate := filepath.Join(installDir, m.LaunchExecutable)
		execPath = candidate
	}
	if launchURI == "" && execPath == "" {
		return StoreGame{}, false
	}

	return StoreGame{
		Store:          "epic",
		StoreAppID:     strings.TrimSpace(m.AppName),
		Title:          title,
		LaunchURI:      launchURI,
		ExecutablePath: execPath,
		WorkingDir:     installDir,
		InstallDir:     installDir,
	}, true
}
