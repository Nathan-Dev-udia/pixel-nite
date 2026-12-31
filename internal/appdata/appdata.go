package appdata

import (
	"os"
	"path/filepath"
	"strings"
)

// IsDevExecutablePath reports whether exePath looks like a development binary
// (wails dev, go run, go test, or debugger build).
func IsDevExecutablePath(exePath string) bool {
	trimmed := strings.TrimSpace(exePath)
	if trimmed == "" {
		return false
	}
	lc := strings.ToLower(trimmed)
	if strings.Contains(lc, "go-build") || strings.Contains(lc, "__debug_bin") {
		return true
	}
	base := strings.ToLower(filepath.Base(trimmed))
	if strings.HasSuffix(base, "-dev.exe") || strings.HasSuffix(base, "-dev") || strings.HasSuffix(base, ".test.exe") || strings.HasSuffix(base, ".test") {
		return true
	}
	return false
}

// IsDevExecutable reports whether the current process is running from a dev executable.
func IsDevExecutable() bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	return IsDevExecutablePath(exe)
}

// Dir returns the application data directory:
// - PIXELNITE_DATA_DIR override if set
// - <UserConfigDir>/pixelnite-dev when running under wails dev / go run / go test
// - <UserConfigDir>/pixelnite for installed/production builds
func Dir() string {
	if override := strings.TrimSpace(os.Getenv("PIXELNITE_DATA_DIR")); override != "" {
		return filepath.Clean(override)
	}
	base, err := os.UserConfigDir()
	if err != nil || strings.TrimSpace(base) == "" {
		base = "."
	}
	folder := "pixelnite"
	if IsDevExecutable() {
		folder = "pixelnite-dev"
	}
	return filepath.Join(base, folder)
}
