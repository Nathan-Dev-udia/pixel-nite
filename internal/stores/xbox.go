package stores

import (
	"encoding/json"
	"encoding/xml"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"pixelnite/internal/winproc"
)

type appxPkg struct {
	Name              string `json:"Name"`
	PackageFamilyName string `json:"PackageFamilyName"`
}

// ScanXboxGames discovers games installed in XboxGames folders across local drives.
func ScanXboxGames() ([]StoreGame, bool) {
	drives := []string{"C:", "D:", "E:", "F:", "G:"}
	foundRoot := false
	configs := []struct {
		dir    string
		raw    []byte
	}{}

	for _, drv := range drives {
		root := filepath.Join(drv+`\`, "XboxGames")
		entries, err := os.ReadDir(root)
		if err != nil {
			continue
		}
		foundRoot = true
		for _, entry := range entries {
			if !entry.IsDir() {
				continue
			}
			gameDir := filepath.Join(root, entry.Name())
			cfgPath := filepath.Join(gameDir, "Content", "MicrosoftGame.config")
			raw, err := os.ReadFile(cfgPath)
			if err != nil {
				continue
			}
			configs = append(configs, struct {
				dir string
				raw []byte
			}{dir: gameDir, raw: raw})
		}
	}

	if len(configs) == 0 {
		return []StoreGame{}, foundRoot
	}

	pkgMap := loadAppxFamilyNames()
	out := []StoreGame{}
	for _, cfg := range configs {
		if g, ok := ParseMicrosoftGameConfig(cfg.raw, cfg.dir, pkgMap); ok {
			out = append(out, g)
		}
	}
	return out, true
}

func loadAppxFamilyNames() map[string]string {
	out := make(map[string]string)
	cmd := exec.Command(
		"powershell",
		"-NoProfile",
		"-Command",
		"Get-AppxPackage | Select-Object Name,PackageFamilyName | ConvertTo-Json -Compress",
	)
	winproc.HideWindow(cmd)
	raw, err := cmd.Output()
	if err != nil {
		return out
	}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" {
		return out
	}
	var list []appxPkg
	if strings.HasPrefix(trimmed, "[") {
		_ = json.Unmarshal([]byte(trimmed), &list)
	} else {
		var single appxPkg
		if json.Unmarshal([]byte(trimmed), &single) == nil && single.Name != "" {
			list = append(list, single)
		}
	}
	for _, p := range list {
		if p.Name != "" && p.PackageFamilyName != "" {
			out[strings.ToLower(strings.TrimSpace(p.Name))] = strings.TrimSpace(p.PackageFamilyName)
		}
	}
	return out
}

// ParseMicrosoftGameConfig extracts title and shell launch URI from MicrosoftGame.config XML.
func ParseMicrosoftGameConfig(raw []byte, installDir string, pkgFamilies map[string]string) (StoreGame, bool) {
	var doc struct {
		Identity struct {
			Name string `xml:"Name,attr"`
		} `xml:"Identity"`
		ShellVisuals struct {
			DefaultDisplayName string `xml:"DefaultDisplayName,attr"`
		} `xml:"ShellVisuals"`
		ExecutableList struct {
			Executable []struct {
				ID   string `xml:"Id,attr"`
				Name string `xml:"Name,attr"`
			} `xml:"Executable"`
		} `xml:"ExecutableList"`
	}
	if err := xml.Unmarshal(raw, &doc); err != nil {
		return StoreGame{}, false
	}

	title := strings.TrimSpace(doc.ShellVisuals.DefaultDisplayName)
	if title == "" {
		title = filepath.Base(installDir)
	}
	if title == "" {
		return StoreGame{}, false
	}

	pkgName := strings.TrimSpace(doc.Identity.Name)
	appID := "Game"
	exeName := ""
	if len(doc.ExecutableList.Executable) > 0 {
		if strings.TrimSpace(doc.ExecutableList.Executable[0].ID) != "" {
			appID = strings.TrimSpace(doc.ExecutableList.Executable[0].ID)
		}
		exeName = strings.TrimSpace(doc.ExecutableList.Executable[0].Name)
	}

	launchURI := ""
	if pkgName != "" && pkgFamilies != nil {
		if pfn, ok := pkgFamilies[strings.ToLower(pkgName)]; ok && pfn != "" {
			launchURI = "shell:AppsFolder\\" + pfn + "!" + appID
		}
	}

	execPath := ""
	if exeName != "" {
		execPath = filepath.Join(installDir, "Content", exeName)
	}
	if launchURI == "" && execPath == "" {
		return StoreGame{}, false
	}

	return StoreGame{
		Store:          "xbox",
		StoreAppID:     pkgName,
		Title:          title,
		LaunchURI:      launchURI,
		ExecutablePath: execPath,
		WorkingDir:     filepath.Join(installDir, "Content"),
		InstallDir:     installDir,
	}, true
}
