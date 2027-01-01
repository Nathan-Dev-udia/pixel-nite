package uninstaller

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"pixelnite/internal/library"
)

func TestExtractSteamAppID(t *testing.T) {
	if got := ExtractSteamAppID(library.Game{SteamAppID: 1091500}); got != 1091500 {
		t.Fatalf("expected 1091500, got %d", got)
	}
	if got := ExtractSteamAppID(library.Game{ExecutablePath: "steam://rungameid/2358720"}); got != 2358720 {
		t.Fatalf("expected 2358720 from ExecutablePath, got %d", got)
	}
	if got := ExtractSteamAppID(library.Game{Args: "--uri steam://rungameid/730"}); got != 730 {
		t.Fatalf("expected 730 from Args, got %d", got)
	}
	if got := ExtractSteamAppID(library.Game{ExecutablePath: `C:\Games\Foo\foo.exe`}); got != 0 {
		t.Fatalf("expected 0, got %d", got)
	}
}

func TestParseWindowsCommandLine(t *testing.T) {
	tests := []struct {
		name     string
		raw      string
		wantExe  string
		wantArgs []string
	}{
		{
			name:     "quoted path with spaces",
			raw:      `"C:\Program Files\My Game\unins000.exe" /SILENT /NORESTART`,
			wantExe:  `C:\Program Files\My Game\unins000.exe`,
			wantArgs: []string{"/SILENT", "/NORESTART"},
		},
		{
			name:     "unquoted path with spaces",
			raw:      `C:\Games\My Cool Game\uninstall.exe /S`,
			wantExe:  `C:\Games\My Cool Game\uninstall.exe`,
			wantArgs: []string{"/S"},
		},
		{
			name:     "msiexec /I converted to /X",
			raw:      `MsiExec.exe /I{12345678-ABCD-EF01-2345-6789ABCDEF01}`,
			wantExe:  `MsiExec.exe`,
			wantArgs: []string{`/X{12345678-ABCD-EF01-2345-6789ABCDEF01}`},
		},
		{
			name:     "msiexec separate /I converted to /X",
			raw:      `msiexec /i {11111111-2222-3333-4444-555555555555} /qn`,
			wantExe:  `msiexec`,
			wantArgs: []string{`/X`, `{11111111-2222-3333-4444-555555555555}`, `/qn`},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			exe, args := ParseWindowsCommandLine(tc.raw)
			if exe != tc.wantExe {
				t.Fatalf("exe: got %q, want %q", exe, tc.wantExe)
			}
			if !reflect.DeepEqual(args, tc.wantArgs) {
				t.Fatalf("args: got %#v, want %#v", args, tc.wantArgs)
			}
		})
	}
}

func TestFindLocalUninstaller(t *testing.T) {
	root := t.TempDir()
	gameRoot := filepath.Join(root, "CoolGame")
	binDir := filepath.Join(gameRoot, "Binaries", "Win64")
	if err := os.MkdirAll(binDir, 0o755); err != nil {
		t.Fatal(err)
	}
	exePath := filepath.Join(binDir, "CoolGame-Win64-Shipping.exe")
	if err := os.WriteFile(exePath, []byte("exe"), 0o644); err != nil {
		t.Fatal(err)
	}
	uninstPath := filepath.Join(gameRoot, "unins000.exe")
	if err := os.WriteFile(uninstPath, []byte("uninst"), 0o644); err != nil {
		t.Fatal(err)
	}

	if got := FindLocalUninstaller(exePath, binDir); got != uninstPath {
		t.Fatalf("expected %q from nested Binaries\\Win64, got %q", uninstPath, got)
	}

	directDir := filepath.Join(root, "DirectGame")
	if err := os.MkdirAll(directDir, 0o755); err != nil {
		t.Fatal(err)
	}
	directExe := filepath.Join(directDir, "game.exe")
	directUninst := filepath.Join(directDir, "uninstall.exe")
	_ = os.WriteFile(directExe, []byte("exe"), 0o644)
	_ = os.WriteFile(directUninst, []byte("uninst"), 0o644)

	if got := FindLocalUninstaller(directExe, ""); got != directUninst {
		t.Fatalf("expected %q in same dir, got %q", directUninst, got)
	}
}

func TestMatchRegistryEntry(t *testing.T) {
	entries := []RegistryEntry{
		{
			DisplayName:     "EA SPORTS FC™ 26",
			InstallLocation: `C:\Games\EA SPORTS FC 26`,
			UninstallString: `"C:\Games\EA SPORTS FC 26\uninst.exe"`,
		},
		{
			DisplayName:     "Generic App",
			InstallLocation: `C:\Games\Other Game`,
			UninstallString: `"C:\Games\Other Game\uninstall.exe"`,
		},
	}

	byTitle := MatchRegistryEntry(library.Game{Title: "EA SPORTS FC 26"}, entries)
	if byTitle == nil || byTitle.DisplayName != "EA SPORTS FC™ 26" {
		t.Fatalf("expected title match with trademark stripped, got %#v", byTitle)
	}

	byLoc := MatchRegistryEntry(library.Game{
		Title:          "Completely Different Label",
		ExecutablePath: `C:\Games\Other Game\bin\app.exe`,
	}, entries)
	if byLoc == nil || byLoc.DisplayName != "Generic App" {
		t.Fatalf("expected install location match, got %#v", byLoc)
	}
}

func TestResolvePrioritiesAndFallbacks(t *testing.T) {
	// 1. Steam URI takes priority.
	actSteam := Resolve(library.Game{Title: "Hades", ExecutablePath: "steam://rungameid/1145360"}, nil)
	if actSteam.Kind != KindSteam || actSteam.Command != "steam://uninstall/1145360" {
		t.Fatalf("unexpected steam action: %#v", actSteam)
	}

	// 2. Existing ROM resolves to Recycle Bin.
	tmp := t.TempDir()
	romFile := filepath.Join(tmp, "game.iso")
	if err := os.WriteFile(romFile, []byte("rom"), 0o644); err != nil {
		t.Fatal(err)
	}
	actRom := Resolve(library.Game{Title: "Zelda", RomPath: romFile}, nil)
	if actRom.Kind != KindRomRecycle || actRom.TargetPath != romFile {
		t.Fatalf("unexpected rom action: %#v", actRom)
	}

	// 3. Unknown URI falls back to Windows Apps settings.
	actURI := Resolve(library.Game{Title: "Xbox Game", ExecutablePath: "shell:appsfolder\\Foo!App"}, nil)
	if actURI.Kind != KindWindowsApps || actURI.Command != "ms-settings:appsfeatures" {
		t.Fatalf("unexpected uri action: %#v", actURI)
	}

	// 4. Portable exe without uninstaller falls back to Explorer (never deletes directory).
	portableDir := filepath.Join(tmp, "PortableGame")
	_ = os.MkdirAll(portableDir, 0o755)
	portableExe := filepath.Join(portableDir, "play.exe")
	_ = os.WriteFile(portableExe, []byte("exe"), 0o644)
	actPortable := Resolve(library.Game{Title: "Portable", ExecutablePath: portableExe}, nil)
	if actPortable.Kind != KindExplorerFallback || actPortable.TargetPath != portableExe {
		t.Fatalf("unexpected portable fallback action: %#v", actPortable)
	}
}
