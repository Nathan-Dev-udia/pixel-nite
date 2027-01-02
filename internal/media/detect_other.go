//go:build !windows

package media

import "errors"

func detectCatalogApps(base []AppInfo) []AppInfo {
	out := make([]AppInfo, len(base))
	copy(out, base)
	for i := range out {
		if out[i].ID == "ondapixel" {
			out[i].Installed = true
			out[i].InstallSource = "builtin"
			out[i].CanLaunch = true
			out[i].InstallDetail = "Integrado nativamente ao Pixelnite — 100% navegável pelo controle"
			continue
		}
		out[i].Installed = false
		out[i].InstallSource = "none"
		out[i].CanLaunch = false
		out[i].InstallDetail = "Disponível apenas no Windows"
	}
	return out
}

func launchMediaApp(app AppInfo) (string, error) {
	return "", errors.New("recurso de mídia disponível apenas no Windows")
}

func openStoreURI(uri string) error {
	return errors.New("abertura da Microsoft Store disponível apenas no Windows")
}

func isMediaWindowAlive(hwnd uintptr) bool {
	return false
}

func snapshotMediaWindows(titleHint string) map[uintptr]bool {
	return nil
}

func findMediaWindow(titleHint string, preExisting map[uintptr]bool) uintptr {
	return 0
}

func ensureMediaWindowFullscreen(hwnd uintptr) {}

func closeMediaWindow(hwnd uintptr) error {
	return nil
}
