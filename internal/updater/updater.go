package updater

import (
	"archive/zip"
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
	PackageURL     string `json:"packageUrl"`
	ReleaseNotes   string `json:"releaseNotes"`
	PublishedAt    string `json:"publishedAt"`
}

// UpdateProgress reports live progress during a seamless in-app update.
type UpdateProgress struct {
	Stage           string `json:"stage"` // "downloading" | "extracting" | "applying" | "restarting"
	Percent         int    `json:"percent"`
	BytesDownloaded int64  `json:"bytesDownloaded"`
	TotalBytes      int64  `json:"totalBytes"`
	Message         string `json:"message"`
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

func selectPackageAsset(assets []releaseAsset) string {
	for _, asset := range assets {
		lc := strings.ToLower(asset.Name)
		if strings.HasSuffix(lc, ".zip") && strings.Contains(lc, "windows") {
			return asset.BrowserDownloadURL
		}
	}
	for _, asset := range assets {
		lc := strings.ToLower(asset.Name)
		if strings.HasSuffix(lc, ".zip") {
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

	latest := strings.TrimSpace(rel.TagName)
	return UpdateInfo{
		CurrentVersion: currentVersion,
		LatestVersion:  latest,
		HasUpdate:      IsNewerVersion(latest, currentVersion),
		ReleaseURL:     rel.HTMLURL,
		DownloadURL:    selectDownloadAsset(rel.Assets),
		PackageURL:     selectPackageAsset(rel.Assets),
		ReleaseNotes:   strings.TrimSpace(rel.Body),
		PublishedAt:    rel.PublishedAt,
	}, nil
}

// DownloadReleaseAsset downloads a release asset to %TEMP%\pixelnite-updates and launches/reveals it.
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

	if err := downloadWithProgress(urlStr, dest, nil); err != nil {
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

func isDevBinary(exePath string) bool {
	lc := strings.ToLower(exePath)
	return strings.Contains(lc, "go-build") || strings.Contains(lc, string(filepath.Separator)+"__debug_bin")
}

func canWriteDir(dir string) bool {
	probe := filepath.Join(dir, fmt.Sprintf(".pixelnite-write-test-%d", time.Now().UnixNano()))
	f, err := os.OpenFile(probe, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return false
	}
	_ = f.Close()
	_ = os.Remove(probe)
	return true
}

func extractZipToDir(zipPath, destDir string) error {
	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return err
	}
	defer r.Close()

	cleanDest := filepath.Clean(destDir)
	prefix := cleanDest + string(os.PathSeparator)

	if err := os.RemoveAll(cleanDest); err != nil {
		return err
	}
	if err := os.MkdirAll(cleanDest, 0o755); err != nil {
		return err
	}

	for _, f := range r.File {
		relName := strings.ReplaceAll(f.Name, "/", string(os.PathSeparator))
		targetPath := filepath.Clean(filepath.Join(cleanDest, relName))
		if targetPath != cleanDest && !strings.HasPrefix(targetPath, prefix) {
			return fmt.Errorf("arquivo inválido no pacote de atualização: %s", f.Name)
		}

		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(targetPath, 0o755); err != nil {
				return err
			}
			continue
		}

		if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
			return err
		}

		rc, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(targetPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
		if err != nil {
			_ = rc.Close()
			return err
		}
		_, copyErr := io.Copy(out, rc)
		closeErr := out.Close()
		_ = rc.Close()
		if copyErr != nil {
			return copyErr
		}
		if closeErr != nil {
			return closeErr
		}
	}
	return nil
}

func downloadWithProgress(urlStr, dest string, onBytes func(downloaded, total int64)) error {
	cli := &http.Client{Timeout: 4 * time.Minute}
	req, err := http.NewRequest(http.MethodGet, urlStr, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Pixelnite-Updater/1.0")

	resp, err := cli.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("download retornou status %d", resp.StatusCode)
	}

	tmp := dest + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}

	total := resp.ContentLength
	var downloaded int64
	buf := make([]byte, 32*1024)
	lastReport := time.Time{}

	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			if _, wErr := f.Write(buf[:n]); wErr != nil {
				_ = f.Close()
				_ = os.Remove(tmp)
				return wErr
			}
			downloaded += int64(n)
			if onBytes != nil && (time.Since(lastReport) >= 80*time.Millisecond || readErr == io.EOF) {
				onBytes(downloaded, total)
				lastReport = time.Now()
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			_ = f.Close()
			_ = os.Remove(tmp)
			return readErr
		}
	}

	if err := f.Close(); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, dest)
}

func psQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "''") + "'"
}

// ApplyZipUpdate downloads a portable Windows ZIP package, extracts it,
// spawns a silent updater helper script to swap files in place, and relaunches Pixelnite.
func ApplyZipUpdate(packageURL string, onProgress func(UpdateProgress)) error {
	emit := func(p UpdateProgress) {
		if onProgress != nil {
			onProgress(p)
		}
	}

	urlStr := strings.TrimSpace(packageURL)
	if !strings.HasPrefix(strings.ToLower(urlStr), "https://") {
		return errors.New("URL do pacote de atualização inválida")
	}

	currentExe, err := os.Executable()
	if err != nil {
		return fmt.Errorf("não foi possível localizar o executável atual: %w", err)
	}
	if isDevBinary(currentExe) {
		return errors.New("atualização direta desativada em modo de desenvolvimento")
	}
	exeDir := filepath.Dir(currentExe)

	workDir := filepath.Join(os.TempDir(), "pixelnite-updates")
	if err := os.MkdirAll(workDir, 0o755); err != nil {
		return err
	}
	zipPath := filepath.Join(workDir, "update-package.zip")
	stagingDir := filepath.Join(workDir, "staging")

	emit(UpdateProgress{
		Stage:   "downloading",
		Percent: 4,
		Message: "Conectando ao GitHub Releases...",
	})

	err = downloadWithProgress(urlStr, zipPath, func(downloaded, total int64) {
		pct := 40
		if total > 0 {
			pct = 5 + int((downloaded*70)/total)
			if pct > 75 {
				pct = 75
			}
		}
		emit(UpdateProgress{
			Stage:           "downloading",
			Percent:         pct,
			BytesDownloaded: downloaded,
			TotalBytes:      total,
			Message:         "Baixando atualização do sistema...",
		})
	})
	if err != nil {
		return fmt.Errorf("falha ao baixar pacote de atualização: %w", err)
	}

	emit(UpdateProgress{
		Stage:   "extracting",
		Percent: 80,
		Message: "Preparando arquivos da nova versão...",
	})

	if err := extractZipToDir(zipPath, stagingDir); err != nil {
		return fmt.Errorf("falha ao extrair atualização: %w", err)
	}

	newExe := filepath.Join(stagingDir, filepath.Base(currentExe))
	if info, statErr := os.Stat(newExe); statErr != nil || info.IsDir() {
		fallbackExe := filepath.Join(stagingDir, "pixelnite.exe")
		if fInfo, fErr := os.Stat(fallbackExe); fErr != nil || fInfo.IsDir() {
			return errors.New("pacote de atualização não contém o executável pixelnite.exe")
		}
	}

	writable := canWriteDir(exeDir)
	elevatedFlag := "$false"
	if !writable {
		elevatedFlag = "$true"
	}

	scriptPath := filepath.Join(workDir, "apply-update.ps1")
	script := fmt.Sprintf(`$ErrorActionPreference = 'SilentlyContinue'
$ParentPid = %d
$StagingDir = %s
$TargetDir = %s
$TargetExe = %s
$ZipPath = %s
$WasElevated = %s

for ($i = 0; $i -lt 50; $i++) {
    if (-not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 300
}

Get-Process -Name 'Pixelnite.InputBridge' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 300

for ($attempt = 0; $attempt -lt 6; $attempt++) {
    try {
        Copy-Item -Path (Join-Path $StagingDir '*') -Destination $TargetDir -Recurse -Force -ErrorAction Stop
        break
    } catch {
        Start-Sleep -Milliseconds 400
    }
}

Start-Sleep -Milliseconds 200
if ($WasElevated) {
    Start-Process -FilePath 'explorer.exe' -ArgumentList ('"' + $TargetExe + '"')
} else {
    Start-Process -FilePath $TargetExe -WorkingDirectory $TargetDir
}

Start-Sleep -Seconds 1
Remove-Item -Path $StagingDir -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path $ZipPath -Force -ErrorAction SilentlyContinue
`, os.Getpid(), psQuote(stagingDir), psQuote(exeDir), psQuote(currentExe), psQuote(zipPath), elevatedFlag)

	bom := []byte{0xEF, 0xBB, 0xBF}
	if err := os.WriteFile(scriptPath, append(bom, []byte(script)...), 0o644); err != nil {
		return fmt.Errorf("falha ao preparar script de atualização: %w", err)
	}

	emit(UpdateProgress{
		Stage:   "applying",
		Percent: 92,
		Message: "Instalando atualização...",
	})

	if writable {
		cmd := exec.Command(
			"powershell.exe",
			"-NoProfile",
			"-ExecutionPolicy", "Bypass",
			"-WindowStyle", "Hidden",
			"-File", scriptPath,
		)
		winproc.HideWindow(cmd)
		if err := cmd.Start(); err != nil {
			return fmt.Errorf("falha ao iniciar aplicador de atualização: %w", err)
		}
	} else {
		psLaunch := fmt.Sprintf(
			"Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',%s",
			psQuote(scriptPath),
		)
		cmd := exec.Command("powershell.exe", "-NoProfile", "-Command", psLaunch)
		winproc.HideWindow(cmd)
		if err := cmd.Run(); err != nil {
			return errors.New("permissão de administrador cancelada — atualização interrompida")
		}
	}

	emit(UpdateProgress{
		Stage:   "restarting",
		Percent: 100,
		Message: "Reiniciando o Pixelnite...",
	})

	return nil
}
