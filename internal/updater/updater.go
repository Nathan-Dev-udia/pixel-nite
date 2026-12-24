package updater

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"pixelnite/internal/winproc"
)

const (
	RepoOwner = "Nathan-Dev-udia"
	RepoName  = "pixel-nite"
)

// UpdateInfo describes the latest available release on GitHub.
type UpdateInfo struct {
	CurrentVersion string `json:"currentVersion"`
	LatestVersion  string `json:"latestVersion"`
	HasUpdate      bool   `json:"hasUpdate"`
	ReleaseURL     string `json:"releaseUrl"`
	DownloadURL    string `json:"downloadUrl"`
	ReleaseNotes   string `json:"releaseNotes"`
	PublishedAt    string `json:"publishedAt"`
}

type releaseAsset struct {
	Name               string `json:"name"`
	BrowserDownloadURL string `json:"browser_download_url"`
}

type githubRelease struct {
	TagName     string         `json:"tag_name"`
	HTMLURL     string         `json:"html_url"`
	Body        string         `json:"body"`
	PublishedAt string         `json:"published_at"`
	Assets      []releaseAsset `json:"assets"`
}

func isInstallerPath(name string) bool {
	lc := strings.ToLower(strings.TrimSpace(name))
	return strings.HasSuffix(lc, ".exe") && (strings.Contains(lc, "installer") || strings.Contains(lc, "setup"))
}

func selectDownloadAsset(assets []releaseAsset) string {
	for _, asset := range assets {
		if isInstallerPath(asset.Name) {
			return asset.BrowserDownloadURL
		}
	}
	for _, asset := range assets {
		lc := strings.ToLower(asset.Name)
		if strings.HasSuffix(lc, ".zip") && strings.Contains(lc, "windows") {
			return asset.BrowserDownloadURL
		}
	}
	for _, asset := range assets {
		lc := strings.ToLower(asset.Name)
		if strings.HasSuffix(lc, ".exe") || strings.HasSuffix(lc, ".zip") {
			return asset.BrowserDownloadURL
		}
	}
	return ""
}

// IsNewerVersion returns true if latest semver is strictly newer than current.
func IsNewerVersion(latest, current string) bool {
	l := parseSemver(latest)
	c := parseSemver(current)
	for i := 0; i < 3; i++ {
		if l[i] > c[i] {
			return true
		}
		if l[i] < c[i] {
			return false
		}
	}
	return false
}

func parseSemver(v string) [3]int {
	s := strings.TrimSpace(v)
	s = strings.TrimPrefix(s, "v")
	s = strings.TrimPrefix(s, "V")
	if idx := strings.IndexAny(s, "-+"); idx >= 0 {
		s = s[:idx]
	}
	parts := strings.Split(s, ".")
	var out [3]int
	for i := 0; i < 3 && i < len(parts); i++ {
		n, err := strconv.Atoi(strings.TrimSpace(parts[i]))
		if err == nil && n >= 0 {
			out[i] = n
		}
	}
	return out
}

// CheckLatest checks GitHub Releases for a newer version of Pixelnite.
func CheckLatest(currentVersion string) (UpdateInfo, error) {
	endpoint := fmt.Sprintf("https://api.github.com/repos/%s/%s/releases/latest", RepoOwner, RepoName)
	cli := &http.Client{Timeout: 12 * time.Second}
	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return UpdateInfo{}, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "Pixelnite-Updater/1.0")

	resp, err := cli.Do(req)
	if err != nil {
		return UpdateInfo{}, fmt.Errorf("falha ao consultar GitHub: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return UpdateInfo{
			CurrentVersion: currentVersion,
			LatestVersion:  currentVersion,
			HasUpdate:      false,
			ReleaseURL:     fmt.Sprintf("https://github.com/%s/%s/releases", RepoOwner, RepoName),
		}, nil
	}
	if resp.StatusCode != http.StatusOK {
		return UpdateInfo{}, fmt.Errorf("GitHub retornou status %d", resp.StatusCode)
	}

	var rel githubRelease
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return UpdateInfo{}, err
	}

	downloadURL := selectDownloadAsset(rel.Assets)

	latest := strings.TrimSpace(rel.TagName)
	return UpdateInfo{
		CurrentVersion: currentVersion,
		LatestVersion:  latest,
		HasUpdate:      IsNewerVersion(latest, currentVersion),
		ReleaseURL:     rel.HTMLURL,
		DownloadURL:    downloadURL,
		ReleaseNotes:   strings.TrimSpace(rel.Body),
		PublishedAt:    rel.PublishedAt,
	}, nil
}

// DownloadReleaseAsset downloads a release asset to %TEMP%\pixelnite-updates and opens it in Explorer.
func DownloadReleaseAsset(downloadURL string) (string, error) {
	urlStr := strings.TrimSpace(downloadURL)
	if !strings.HasPrefix(strings.ToLower(urlStr), "https://") {
		return "", errors.New("URL de download inválida")
	}

	dir := filepath.Join(os.TempDir(), "pixelnite-updates")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}

	name := filepath.Base(strings.Split(urlStr, "?")[0])
	if name == "" || name == "." || name == "/" {
		name = "pixelnite-update.zip"
	}
	dest := filepath.Join(dir, name)

	cli := &http.Client{Timeout: 3 * time.Minute}
	req, err := http.NewRequest(http.MethodGet, urlStr, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "Pixelnite-Updater/1.0")

	resp, err := cli.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download retornou status %d", resp.StatusCode)
	}

	tmp := dest + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return "", err
	}
	if _, err := io.Copy(f, resp.Body); err != nil {
		_ = f.Close()
		_ = os.Remove(tmp)
		return "", err
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(tmp)
		return "", err
	}
	if err := os.Rename(tmp, dest); err != nil {
		return "", err
	}

	if isInstallerPath(dest) {
		cmd := exec.Command("cmd.exe", "/C", "start", "", dest)
		winproc.HideWindow(cmd)
		_ = cmd.Start()
	} else {
		_ = exec.Command("explorer.exe", "/select,", dest).Start()
	}
	return dest, nil
}
