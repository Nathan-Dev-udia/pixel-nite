package updater

import "testing"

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
