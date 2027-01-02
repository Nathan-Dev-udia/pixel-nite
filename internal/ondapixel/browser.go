package ondapixel

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
)

// BrowseFolders returns a gamepad-friendly directory listing.
// When dirPath is empty, it returns existing Quick Access folders and available drives.
func BrowseFolders(dirPath string) (FolderListing, error) {
	trimmed := strings.TrimSpace(dirPath)
	if trimmed == "" {
		return rootListing(), nil
	}

	clean := filepath.Clean(trimmed)
	info, err := os.Stat(clean)
	if err != nil {
		return FolderListing{}, fmt.Errorf("não foi possível abrir a pasta: %w", err)
	}
	if !info.IsDir() {
		return FolderListing{}, fmt.Errorf("o caminho não é uma pasta: %s", clean)
	}

	entries, err := os.ReadDir(clean)
	if err != nil {
		return FolderListing{}, fmt.Errorf("sem permissão para listar a pasta: %w", err)
	}

	dirs := make([]FolderEntry, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		name := entry.Name()
		if shouldSkipFolderName(name) {
			continue
		}
		full := filepath.Join(clean, name)
		dirs = append(dirs, FolderEntry{
			Name:       name,
			Path:       full,
			HasSubdirs: hasVisibleSubdir(full),
			Kind:       "dir",
		})
	}
	sort.SliceStable(dirs, func(i, j int) bool {
		return strings.ToLower(dirs[i].Name) < strings.ToLower(dirs[j].Name)
	})

	parent := filepath.Dir(clean)
	if parent == clean {
		parent = ""
	}

	return FolderListing{
		CurrentPath: clean,
		ParentPath:  parent,
		IsRoot:      false,
		Entries:     dirs,
	}, nil
}

func rootListing() FolderListing {
	entries := make([]FolderEntry, 0, 12)

	if home, err := os.UserHomeDir(); err == nil && home != "" {
		quickDefs := []struct {
			label string
			rels  []string
		}{
			{"Vídeos", []string{"Videos", "Vídeos"}},
			{"Downloads", []string{"Downloads"}},
			{"Documentos", []string{"Documents", "Documentos"}},
			{"Área de Trabalho", []string{"Desktop", "Área de Trabalho"}},
		}
		seen := make(map[string]bool)
		for _, q := range quickDefs {
			for _, rel := range q.rels {
				p := filepath.Join(home, rel)
				key := normalizePathKey(p)
				if seen[key] {
					continue
				}
				if info, sErr := os.Stat(p); sErr == nil && info.IsDir() {
					seen[key] = true
					entries = append(entries, FolderEntry{
						Name:       q.label,
						Path:       p,
						HasSubdirs: hasVisibleSubdir(p),
						Kind:       "quick",
					})
					break
				}
			}
		}
	}

	if runtime.GOOS == "windows" {
		for letter := 'C'; letter <= 'Z'; letter++ {
			root := fmt.Sprintf(`%c:\`, letter)
			if info, err := os.Stat(root); err == nil && info.IsDir() {
				entries = append(entries, FolderEntry{
					Name:       fmt.Sprintf("Disco Local (%c:)", letter),
					Path:       root,
					HasSubdirs: true,
					Kind:       "drive",
				})
			}
		}
	} else {
		entries = append(entries, FolderEntry{
			Name:       "Raiz (/)",
			Path:       "/",
			HasSubdirs: true,
			Kind:       "drive",
		})
	}

	return FolderListing{
		CurrentPath: "",
		ParentPath:  "",
		IsRoot:      true,
		Entries:     entries,
	}
}

func shouldSkipFolderName(name string) bool {
	if name == "" {
		return true
	}
	if strings.HasPrefix(name, ".") || strings.HasPrefix(name, "$") {
		return true
	}
	lower := strings.ToLower(name)
	switch lower {
	case "system volume information", "recovery", "perflogs", "config.msi", "msocache":
		return true
	default:
		return false
	}
}

func hasVisibleSubdir(dirPath string) bool {
	entries, err := os.ReadDir(dirPath)
	if err != nil {
		return false
	}
	for _, entry := range entries {
		if entry.IsDir() && !shouldSkipFolderName(entry.Name()) {
			return true
		}
	}
	return false
}
