package updater

import (
	"archive/zip"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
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
	ChecksumsURL   string `json:"checksumsUrl,omitempty"`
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

func selectChecksumsAsset(assets []releaseAsset) string {
	for _, asset := range assets {
		if strings.EqualFold(strings.TrimSpace(asset.Name), "sha256sums.txt") {
			return asset.BrowserDownloadURL
		}
	}
	return ""
}

// ValidateDownloadURL ensures updater downloads only use HTTPS URLs belonging
// to the official Pixelnite GitHub repository or GitHub's release asset CDNs.
func ValidateDownloadURL(rawURL string) error {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return errors.New("URL de atualização vazia")
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return fmt.Errorf("URL de atualização inválida: %w", err)
	}
	if !strings.EqualFold(u.Scheme, "https") {
		return errors.New("URL de atualização não autorizada: apenas HTTPS é permitido")
	}
	if u.User != nil {
		return errors.New("URL de atualização não autorizada: credenciais na URL não são permitidas")
	}
	host := strings.ToLower(u.Hostname())
	if host == "" {
		return errors.New("URL de atualização inválida: host ausente")
	}

	switch host {
	case "github.com":
		expectedPrefix := strings.ToLower(fmt.Sprintf("/%s/%s/releases/download/", RepoOwner, RepoName))
		if !strings.HasPrefix(strings.ToLower(u.Path), expectedPrefix) {
			return fmt.Errorf("domínio de atualização não autorizado: caminho fora de %s/%s releases", RepoOwner, RepoName)
		}
		return nil
	case "objects.githubusercontent.com",
		"release-assets.githubusercontent.com",
		"github-releases.githubusercontent.com":
		return nil
	default:
		return fmt.Errorf("domínio de atualização não autorizado: %s", host)
	}
}

func updaterCheckRedirect(req *http.Request, via []*http.Request) error {
	if len(via) >= 10 {
		return errors.New("muitos redirecionamentos durante o download da atualização")
	}
	if err := ValidateDownloadURL(req.URL.String()); err != nil {
		return fmt.Errorf("redirecionamento bloqueado: %w", err)
	}
	return nil
}

// ParseSHA256Sums parses lines like "<64-hex>  <filename>" or "<64-hex> *<filename>"
// and returns a map of lowercase basename -> lowercase hex digest.
func ParseSHA256Sums(content string) map[string]string {
	out := make(map[string]string)
	for _, rawLine := range strings.Split(content, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		digest := strings.ToLower(fields[0])
		if len(digest) != 64 {
			continue
		}
		if _, err := hex.DecodeString(digest); err != nil {
			continue
		}
		name := strings.TrimPrefix(fields[1], "*")
		name = strings.ToLower(filepath.Base(strings.ReplaceAll(name, "\\", "/")))
		if name != "" && name != "." && name != "/" {
			out[name] = digest
		}
	}
	return out
}

// VerifyFileSHA256 computes the SHA-256 hash of filePath and compares it in constant time with expectedHex.
func VerifyFileSHA256(filePath, expectedHex string) error {
	expected := strings.ToLower(strings.TrimSpace(expectedHex))
	if len(expected) != 64 {
		return errors.New("hash SHA-256 esperado inválido")
	}
	expectedBytes, err := hex.DecodeString(expected)
	if err != nil {
		return errors.New("hash SHA-256 esperado malformado")
	}

	f, err := os.Open(filePath)
	if err != nil {
		return err
	}
	defer f.Close()

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return err
	}
	actualBytes := h.Sum(nil)
	if subtle.ConstantTimeCompare(actualBytes, expectedBytes) != 1 {
		return fmt.Errorf("falha na verificação SHA-256: esperado %s, obtido %s", expected, hex.EncodeToString(actualBytes))
	}
	return nil
}

func deriveChecksumsURL(assetURL string) string {
	u, err := url.Parse(strings.TrimSpace(assetURL))
	if err != nil || !strings.EqualFold(u.Scheme, "https") {
		return ""
	}
	if !strings.EqualFold(u.Hostname(), "github.com") {
		return ""
	}
	expectedPrefix := strings.ToLower(fmt.Sprintf("/%s/%s/releases/download/", RepoOwner, RepoName))
	if !strings.HasPrefix(strings.ToLower(u.Path), expectedPrefix) {
		return ""
	}
	idx := strings.LastIndex(u.Path, "/")
	if idx <= 0 {
		return ""
	}
	dir := u.Path[:idx+1]
	return fmt.Sprintf("https://github.com%sSHA256SUMS.txt", dir)
}

func verifyAssetAgainstReleaseSums(assetURL, downloadedPath string) error {
	sumsURL := deriveChecksumsURL(assetURL)
	if sumsURL == "" {
		return nil
	}
	if err := ValidateDownloadURL(sumsURL); err != nil {
		return err
	}

	cli := &http.Client{
		Timeout:       15 * time.Second,
		CheckRedirect: updaterCheckRedirect,
	}
	req, err := http.NewRequest(http.MethodGet, sumsURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Pixelnite-Updater/1.0")

	resp, err := cli.Do(req)
	if err != nil {
		return fmt.Errorf("falha ao baixar SHA256SUMS.txt: %w", err)
	}
	defer resp.Body.Close()

	// Older releases published before SHA256SUMS.txt remain installable.
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("SHA256SUMS.txt retornou status %d", resp.StatusCode)
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return fmt.Errorf("falha ao ler SHA256SUMS.txt: %w", err)
	}
	sums := ParseSHA256Sums(string(raw))

	u, err := url.Parse(strings.TrimSpace(assetURL))
	if err != nil {
		return err
	}
	assetName := strings.ToLower(filepath.Base(u.Path))
	expectedHash, ok := sums[assetName]
	if !ok {
		return fmt.Errorf("arquivo %s não encontrado em SHA256SUMS.txt", assetName)
	}
	return VerifyFileSHA256(downloadedPath, expectedHash)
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
		ChecksumsURL:   selectChecksumsAsset(rel.Assets),
		ReleaseNotes:   strings.TrimSpace(rel.Body),
		PublishedAt:    rel.PublishedAt,
	}, nil
}

// DownloadReleaseAsset downloads a release asset to %TEMP%\pixelnite-updates and launches/reveals it.
func DownloadReleaseAsset(downloadURL string) (string, error) {
	urlStr := strings.TrimSpace(downloadURL)
	if err := ValidateDownloadURL(urlStr); err != nil {
		return "", err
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

	if err := verifyAssetAgainstReleaseSums(urlStr, dest); err != nil {
		_ = os.Remove(dest)
		return "", fmt.Errorf("integridade da atualização comprometida: %w", err)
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
	if err := ValidateDownloadURL(urlStr); err != nil {
		return err
	}
	cli := &http.Client{
		Timeout:       4 * time.Minute,
		CheckRedirect: updaterCheckRedirect,
	}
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

func fileSHA256Hex(filePath string) (string, error) {
	f, err := os.Open(filePath)
	if err != nil {
		return "", err
	}
	defer f.Close()

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func buildApplyUpdateScript(parentPid int, stagingDir, targetDir, targetExe, zipPath, expectedExeHash string, elevated bool) string {
	elevatedFlag := "$false"
	if elevated {
		elevatedFlag = "$true"
	}
	return fmt.Sprintf(`$ErrorActionPreference = 'SilentlyContinue'
$ParentPid = %d
$StagingDir = %s
$TargetDir = %s
$TargetExe = %s
$ZipPath = %s
$ExpectedExeHash = %s
$WasElevated = %s
$LogPath = Join-Path (Split-Path $ZipPath -Parent) 'apply-update.log'

function Write-UpdateLog([string]$Msg) {
    $ts = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss.fff')
    Add-Content -LiteralPath $LogPath -Value "[$ts] $Msg" -ErrorAction SilentlyContinue
}

Write-UpdateLog "Iniciando atualizacao PID=$ParentPid TargetExe=$TargetExe"

# 1. Wait up to 8s for parent to exit gracefully, then force-stop if still alive.
$exited = $false
for ($i = 0; $i -lt 40; $i++) {
    if (-not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) {
        $exited = $true
        break
    }
    Start-Sleep -Milliseconds 200
}
if (-not $exited) {
    Write-UpdateLog "Parent PID=$ParentPid ainda ativo apos 8s; encerrando a forca."
    Stop-Process -Id $ParentPid -Force -ErrorAction SilentlyContinue
    for ($i = 0; $i -lt 15; $i++) {
        if (-not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }
        Start-Sleep -Milliseconds 200
    }
}

# 2. Stop InputBridge sidecar and wait up to 3s for handles to release.
Get-Process -Name 'Pixelnite.InputBridge' -ErrorAction SilentlyContinue | Stop-Process -Force
for ($i = 0; $i -lt 15; $i++) {
    if (-not (Get-Process -Name 'Pixelnite.InputBridge' -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 200
}

# 3. Clean up any leftover *.old files before copying.
Get-ChildItem -LiteralPath $TargetDir -Filter '*.old' -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
    Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
}

# 4. Copy files file-by-file with retry and Windows rename-aside swap fallback.
$stagingRoot = (Resolve-Path -LiteralPath $StagingDir).Path.TrimEnd('\')
$stagedFiles = Get-ChildItem -LiteralPath $stagingRoot -Recurse -File
foreach ($file in $stagedFiles) {
    $rel = $file.FullName.Substring($stagingRoot.Length).TrimStart('\')
    $dest = Join-Path $TargetDir $rel
    $destParent = Split-Path $dest -Parent
    if (-not (Test-Path -LiteralPath $destParent)) {
        New-Item -ItemType Directory -Path $destParent -Force -ErrorAction SilentlyContinue | Out-Null
    }
    $copied = $false
    for ($attempt = 0; $attempt -lt 25; $attempt++) {
        try {
            Copy-Item -LiteralPath $file.FullName -Destination $dest -Force -ErrorAction Stop
            $copied = $true
            break
        } catch {
            if (Test-Path -LiteralPath $dest) {
                $oldPath = "$dest.old"
                Remove-Item -LiteralPath $oldPath -Force -ErrorAction SilentlyContinue
                try {
                    Move-Item -LiteralPath $dest -Destination $oldPath -Force -ErrorAction Stop
                    Copy-Item -LiteralPath $file.FullName -Destination $dest -Force -ErrorAction Stop
                    $copied = $true
                    Write-UpdateLog "Swap .old aplicado para $rel"
                    break
                } catch {
                    # Keep retrying after brief wait
                }
            }
            Start-Sleep -Milliseconds 400
        }
    }
    if (-not $copied) {
        Write-UpdateLog "ERRO: falha ao atualizar arquivo $rel"
    }
}

# 5. Post-copy SHA-256 verification of the target executable.
$stagedExePath = Join-Path $stagingRoot (Split-Path $TargetExe -Leaf)
if (-not (Test-Path -LiteralPath $stagedExePath)) {
    $stagedExePath = Join-Path $stagingRoot 'pixelnite.exe'
}
if ($ExpectedExeHash -and (Test-Path -LiteralPath $TargetExe)) {
    $actualHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $TargetExe -ErrorAction SilentlyContinue).Hash
    if ($actualHash) { $actualHash = $actualHash.ToLowerInvariant() }
    if ($actualHash -ne $ExpectedExeHash) {
        Write-UpdateLog "Hash divergente apos copia (esperado=$ExpectedExeHash obtido=$actualHash); tentando swap forcado."
        if (Test-Path -LiteralPath $stagedExePath) {
            $oldExe = "$TargetExe.old"
            Remove-Item -LiteralPath $oldExe -Force -ErrorAction SilentlyContinue
            Move-Item -LiteralPath $TargetExe -Destination $oldExe -Force -ErrorAction SilentlyContinue
            Copy-Item -LiteralPath $stagedExePath -Destination $TargetExe -Force -ErrorAction SilentlyContinue
        }
    } else {
        Write-UpdateLog "Hash SHA-256 verificado com sucesso ($actualHash)."
    }
}

# 6. Relaunch Pixelnite.
Start-Sleep -Milliseconds 150
if ($WasElevated) {
    Start-Process -FilePath 'explorer.exe' -ArgumentList ('"' + $TargetExe + '"')
} else {
    Start-Process -FilePath $TargetExe -WorkingDirectory $TargetDir
}
Write-UpdateLog "Pixelnite reiniciado."

Start-Sleep -Seconds 1
Remove-Item -LiteralPath $StagingDir -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $ZipPath -Force -ErrorAction SilentlyContinue
Get-ChildItem -LiteralPath $TargetDir -Filter '*.old' -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
    Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
}
`, parentPid, psQuote(stagingDir), psQuote(targetDir), psQuote(targetExe), psQuote(zipPath), psQuote(strings.ToLower(strings.TrimSpace(expectedExeHash))), elevatedFlag)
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
	if err := ValidateDownloadURL(urlStr); err != nil {
		return err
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
		Stage:   "downloading",
		Percent: 78,
		Message: "Verificando integridade SHA-256...",
	})

	if err := verifyAssetAgainstReleaseSums(urlStr, zipPath); err != nil {
		_ = os.Remove(zipPath)
		return fmt.Errorf("integridade da atualização comprometida: %w", err)
	}

	emit(UpdateProgress{
		Stage:   "extracting",
		Percent: 80,
		Message: "Preparando arquivos da nova versão...",
	})

	if err := extractZipToDir(zipPath, stagingDir); err != nil {
		return fmt.Errorf("falha ao extrair atualização: %w", err)
	}

	stagedExe := filepath.Join(stagingDir, filepath.Base(currentExe))
	if info, statErr := os.Stat(stagedExe); statErr != nil || info.IsDir() {
		fallbackExe := filepath.Join(stagingDir, "pixelnite.exe")
		if fInfo, fErr := os.Stat(fallbackExe); fErr != nil || fInfo.IsDir() {
			return errors.New("pacote de atualização não contém o executável pixelnite.exe")
		}
		stagedExe = fallbackExe
	}
	expectedExeHash, _ := fileSHA256Hex(stagedExe)

	writable := canWriteDir(exeDir)
	scriptPath := filepath.Join(workDir, "apply-update.ps1")
	script := buildApplyUpdateScript(os.Getpid(), stagingDir, exeDir, currentExe, zipPath, expectedExeHash, !writable)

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
