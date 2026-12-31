package appdata

import (
	"path/filepath"
	"testing"
)

func TestIsDevExecutablePath(t *testing.T) {
	cases := []struct {
		path string
		want bool
	}{
		{`F:\projetos\pixelnite\build\bin\pixelnite-dev.exe`, true},
		{`/tmp/my-app-dev`, true},
		{`C:\Users\PC\AppData\Local\Temp\go-build12345\b001\exe\main.exe`, true},
		{`F:\projetos\pixelnite\__debug_bin.exe`, true},
		{`C:\Users\PC\AppData\Local\Temp\settings.test.exe`, true},
		{`C:\Program Files\Pixelnite\pixelnite.exe`, false},
		{`F:\projetos\pixelnite\build\bin\pixelnite.exe`, false},
		{"", false},
	}
	for _, tc := range cases {
		if got := IsDevExecutablePath(tc.path); got != tc.want {
			t.Errorf("IsDevExecutablePath(%q) = %v, want %v", tc.path, got, tc.want)
		}
	}
}

func TestDirOverride(t *testing.T) {
	custom := filepath.Join(t.TempDir(), "custom-pixelnite")
	t.Setenv("PIXELNITE_DATA_DIR", custom)
	if got := Dir(); got != filepath.Clean(custom) {
		t.Fatalf("Dir() = %q, want %q", got, filepath.Clean(custom))
	}
}
