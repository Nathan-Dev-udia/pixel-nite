package updater

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestIsNewerVersion(t *testing.T) {
	cases := []struct {
		latest  string
		current string
		want    bool
	}{
		{"v1.1.0", "1.0.0", true},
		{"v2.0.0", "v1.9.9", true},
		{"1.0.1", "1.0.0", true},
		{"v1.0.0", "1.0.0", false},
		{"0.9.9", "1.0.0", false},
		{"v1.2.0-beta.1", "1.1.9", true},
	}
	for _, tc := range cases {
		if got := IsNewerVersion(tc.latest, tc.current); got != tc.want {
			t.Errorf("IsNewerVersion(%q, %q) = %v, want %v", tc.latest, tc.current, got, tc.want)
		}
	}
}

func TestSelectDownloadAsset(t *testing.T) {
	assets := []releaseAsset{
		{Name: "pixelnite.exe", BrowserDownloadURL: "https://example.com/pixelnite.exe"},
		{Name: "pixelnite-windows-amd64.zip", BrowserDownloadURL: "https://example.com/pixelnite-windows-amd64.zip"},
		{Name: "Pixelnite-Setup-windows-amd64.exe", BrowserDownloadURL: "https://example.com/Pixelnite-Setup-windows-amd64.exe"},
	}
	if got := selectDownloadAsset(assets); got != "https://example.com/Pixelnite-Setup-windows-amd64.exe" {
		t.Fatalf("expected setup exe, got %q", got)
	}
	if got := selectPackageAsset(assets); got != "https://example.com/pixelnite-windows-amd64.zip" {
		t.Fatalf("expected windows zip package, got %q", got)
	}

	zipAndExe := assets[:2]
	if got := selectDownloadAsset(zipAndExe); got != "https://example.com/pixelnite-windows-amd64.zip" {
		t.Fatalf("expected windows zip fallback, got %q", got)
	}

	if !isInstallerPath("Pixelnite-Setup-windows-amd64.exe") {
		t.Fatalf("expected Setup exe to be detected as installer")
	}
	if !isInstallerPath("pixelnite-amd64-installer.exe") {
		t.Fatalf("expected installer exe to be detected as installer")
	}
	if isInstallerPath("pixelnite.exe") {
		t.Fatalf("did not expect plain exe to be detected as installer")
	}
}

func TestExtractZipToDirAndZipSlip(t *testing.T) {
	tmp := t.TempDir()
	goodZip := filepath.Join(tmp, "good.zip")
	createTestZip(t, goodZip, map[string]string{
		"pixelnite.exe":                 "exe-bytes",
		"sidecar/bin/Pixelnite.dll":     "dll-bytes",
	})

	dest := filepath.Join(tmp, "out")
	if err := extractZipToDir(goodZip, dest); err != nil {
		t.Fatalf("extractZipToDir failed: %v", err)
	}
	if b, err := os.ReadFile(filepath.Join(dest, "pixelnite.exe")); err != nil || string(b) != "exe-bytes" {
		t.Fatalf("unexpected pixelnite.exe content: %q err=%v", string(b), err)
	}
	if b, err := os.ReadFile(filepath.Join(dest, "sidecar", "bin", "Pixelnite.dll")); err != nil || string(b) != "dll-bytes" {
		t.Fatalf("unexpected sidecar content: %q err=%v", string(b), err)
	}

	badZip := filepath.Join(tmp, "bad.zip")
	createTestZip(t, badZip, map[string]string{
		"../evil.txt": "nope",
	})
	if err := extractZipToDir(badZip, filepath.Join(tmp, "out2")); err == nil {
		t.Fatal("expected zip-slip error for ../evil.txt")
	}

	if !canWriteDir(tmp) {
		t.Fatal("expected temp dir to be writable")
	}
}

func createTestZip(t *testing.T, zipPath string, files map[string]string) {
	t.Helper()
	f, err := os.Create(zipPath)
	if err != nil {
		t.Fatalf("create zip: %v", err)
	}
	zw := zip.NewWriter(f)
	for name, content := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatalf("create entry %s: %v", name, err)
		}
		if _, err := w.Write([]byte(content)); err != nil {
			t.Fatalf("write entry %s: %v", name, err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("close zip writer: %v", err)
	}
	if err := f.Close(); err != nil {
		t.Fatalf("close zip file: %v", err)
	}
}

func TestValidateDownloadURL(t *testing.T) {
	valid := []string{
		"https://github.com/Nathan-Dev-udia/pixel-nite/releases/download/v1.0.13/Pixelnite-Setup-windows-amd64.exe",
		"https://github.com/Nathan-Dev-udia/pixel-nite/releases/download/v1.0.13/pixelnite-windows-amd64.zip",
		"https://objects.githubusercontent.com/github-production-release-asset-2e65be/123/456",
		"https://release-assets.githubusercontent.com/github-production-release-asset/123/456",
		"https://github-releases.githubusercontent.com/123/456",
	}
	for _, u := range valid {
		if err := ValidateDownloadURL(u); err != nil {
			t.Errorf("expected valid URL %q, got error: %v", u, err)
		}
	}

	invalid := []string{
		"",
		"http://github.com/Nathan-Dev-udia/pixel-nite/releases/download/v1.0.13/file.zip",
		"https://github.com/other-org/pixel-nite/releases/download/v1.0.13/file.zip",
		"https://github.com/Nathan-Dev-udia/other-repo/releases/download/v1.0.13/file.zip",
		"https://github.com/Nathan-Dev-udia/pixel-nite/archive/main.zip",
		"https://evil.example.com/Pixelnite-Setup-windows-amd64.exe",
		"https://github.com.evil.com/Nathan-Dev-udia/pixel-nite/releases/download/v1.0.13/file.zip",
		"https://user:pass@github.com/Nathan-Dev-udia/pixel-nite/releases/download/v1.0.13/file.zip",
	}
	for _, u := range invalid {
		if err := ValidateDownloadURL(u); err == nil {
			t.Errorf("expected invalid URL %q to be rejected", u)
		}
	}
}

func TestParseSHA256SumsAndVerifyFile(t *testing.T) {
	tmp := t.TempDir()
	samplePath := filepath.Join(tmp, "pixelnite-windows-amd64.zip")
	payload := []byte("pixelnite-verified-payload")
	if err := os.WriteFile(samplePath, payload, 0o644); err != nil {
		t.Fatalf("write sample: %v", err)
	}
	sum := sha256.Sum256(payload)
	hexSum := hex.EncodeToString(sum[:])

	content := "# Release checksums\n" +
		"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA  *Pixelnite-Setup-windows-amd64.exe\n" +
		hexSum + "  pixelnite-windows-amd64.zip\n" +
		"invalid-line\n" +
		"nothexnothexnothexnothexnothexnothexnothexnothexnothexnothexnot1  broken.zip\n"

	parsed := ParseSHA256Sums(content)
	if len(parsed) != 2 {
		t.Fatalf("expected 2 valid checksum entries, got %d: %+v", len(parsed), parsed)
	}
	if parsed["pixelnite-windows-amd64.zip"] != hexSum {
		t.Fatalf("unexpected parsed hash for zip: %q", parsed["pixelnite-windows-amd64.zip"])
	}
	if parsed["pixelnite-setup-windows-amd64.exe"] != "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" {
		t.Fatalf("expected lowercase hash and stripped leading *")
	}

	if err := VerifyFileSHA256(samplePath, hexSum); err != nil {
		t.Fatalf("expected matching hash to succeed, got: %v", err)
	}
	if err := VerifyFileSHA256(samplePath, "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"); err == nil {
		t.Fatal("expected mismatched hash to fail")
	}
	if err := VerifyFileSHA256(samplePath, "short"); err == nil {
		t.Fatal("expected short/malformed hash to fail")
	}
}

func TestDeriveChecksumsURLAndSelectAsset(t *testing.T) {
	got := deriveChecksumsURL("https://github.com/Nathan-Dev-udia/pixel-nite/releases/download/v1.0.14/pixelnite-windows-amd64.zip")
	want := "https://github.com/Nathan-Dev-udia/pixel-nite/releases/download/v1.0.14/SHA256SUMS.txt"
	if got != want {
		t.Fatalf("deriveChecksumsURL = %q, want %q", got, want)
	}
	if other := deriveChecksumsURL("https://evil.example.com/v1.0.14/file.zip"); other != "" {
		t.Fatalf("expected empty checksums URL for external host, got %q", other)
	}

	assets := []releaseAsset{
		{Name: "pixelnite-windows-amd64.zip", BrowserDownloadURL: "https://github.com/Nathan-Dev-udia/pixel-nite/releases/download/v1.0.14/pixelnite-windows-amd64.zip"},
		{Name: "SHA256SUMS.txt", BrowserDownloadURL: want},
	}
	if sel := selectChecksumsAsset(assets); sel != want {
		t.Fatalf("selectChecksumsAsset = %q, want %q", sel, want)
	}
}

func TestDownloadAndApplyRejectUntrustedURL(t *testing.T) {
	badURL := "https://evil.example.com/Pixelnite-Setup-windows-amd64.exe"
	if _, err := DownloadReleaseAsset(badURL); err == nil {
		t.Fatal("expected DownloadReleaseAsset to reject untrusted URL")
	}
	if err := ApplyZipUpdate(badURL, nil); err == nil {
		t.Fatal("expected ApplyZipUpdate to reject untrusted URL")
	}
}

func TestBuildApplyUpdateScript(t *testing.T) {
	expectedHash := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	script := buildApplyUpdateScript(
		4321,
		`C:\Temp\pixelnite-updates\staging`,
		`C:\Program Files\Pixelnite`,
		`C:\Program Files\Pixelnite\pixelnite.exe`,
		`C:\Temp\pixelnite-updates\update-package.zip`,
		expectedHash,
		true,
	)

	checks := []string{
		"Stop-Process -Id $ParentPid -Force",
		"Get-Process -Name 'Pixelnite.InputBridge'",
		"Move-Item -LiteralPath $dest -Destination $oldPath -Force",
		"Get-FileHash -Algorithm SHA256 -LiteralPath $TargetExe",
		expectedHash,
		"$WasElevated = $true",
		"apply-update.log",
	}
	for _, want := range checks {
		if !strings.Contains(script, want) {
			t.Errorf("expected generated apply-update script to contain %q", want)
		}
	}
}
