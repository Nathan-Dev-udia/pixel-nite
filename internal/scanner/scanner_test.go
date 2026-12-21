package scanner

import (
	"os"
	"path/filepath"
	"testing"
)

func writeDummyFile(t *testing.T, path string, size int) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("mkdir %s: %v", path, err)
	}
	data := make([]byte, size)
	if err := os.WriteFile(path, data, 0o644); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}

func TestScanFolderMultipleGamesAndUnreal(t *testing.T) {
	root := t.TempDir()

	// Indie game with junk executables
	indieExe := filepath.Join(root, "Hollow_Knight [FitGirl Repack]", "HollowKnight.exe")
	writeDummyFile(t, indieExe, 4096)
	writeDummyFile(t, filepath.Join(root, "Hollow_Knight [FitGirl Repack]", "unins000.exe"), 1024)
	writeDummyFile(t, filepath.Join(root, "Hollow_Knight [FitGirl Repack]", "UnityCrashHandler64.exe"), 512)
	writeDummyFile(t, filepath.Join(root, "Hollow_Knight [FitGirl Repack]", "_CommonRedist", "vcredist_x64.exe"), 2048)

	// Unreal game with shipping executable vs launcher
	ueShipping := filepath.Join(root, "MyUnrealGame (v1.2)", "MyUnrealGame", "Binaries", "Win64", "MyUnrealGame-Win64-Shipping.exe")
	ueLauncher := filepath.Join(root, "MyUnrealGame (v1.2)", "MyUnrealGameLauncher.exe")
	ueEngineTool := filepath.Join(root, "MyUnrealGame (v1.2)", "Engine", "Binaries", "Win64", "CrashReportClient.exe")
	writeDummyFile(t, ueShipping, 8192)
	writeDummyFile(t, ueLauncher, 2048)
	writeDummyFile(t, ueEngineTool, 1024)

	// Already added game (different casing for test)
	addedExe := filepath.Join(root, "Celeste", "Celeste.exe")
	writeDummyFile(t, addedExe, 3072)

	res, err := ScanFolder(root, []string{filepath.Clean(filepath.Join(root, "celeste", "celeste.exe"))})
	if err != nil {
		t.Fatalf("ScanFolder error: %v", err)
	}

	// _CommonRedist and Engine (depth 2) should be skipped completely
	if res.TotalScanned != 6 {
		t.Fatalf("expected 6 scanned exes, got %d (candidates: %+v)", res.TotalScanned, res.Candidates)
	}
	if res.FilteredCount != 2 {
		t.Fatalf("expected 2 filtered exes, got %d", res.FilteredCount)
	}
	if res.AlreadyInLib != 1 {
		t.Fatalf("expected 1 already in library, got %d", res.AlreadyInLib)
	}

	byPath := make(map[string]Candidate)
	for _, c := range res.Candidates {
		byPath[c.ExecutablePath] = c
	}

	indie, ok := byPath[indieExe]
	if !ok {
		t.Fatalf("missing indie exe")
	}
	if indie.Title != "Hollow Knight" {
		t.Errorf("expected cleaned title 'Hollow Knight', got %q", indie.Title)
	}
	if !indie.Recommended || !indie.LikelyGame {
		t.Errorf("expected indie exe to be likely and recommended, got %+v", indie)
	}

	shipping, ok := byPath[ueShipping]
	if !ok {
		t.Fatalf("missing unreal shipping exe")
	}
	if shipping.Title != "MyUnrealGame" {
		t.Errorf("expected cleaned title 'MyUnrealGame', got %q", shipping.Title)
	}
	if !shipping.Recommended {
		t.Errorf("expected unreal shipping exe to be recommended")
	}

	launcher, ok := byPath[ueLauncher]
	if !ok {
		t.Fatalf("missing unreal launcher exe")
	}
	if launcher.Recommended {
		t.Errorf("expected unreal launcher exe NOT to be recommended")
	}

	celeste, ok := byPath[addedExe]
	if !ok {
		t.Fatalf("missing celeste exe")
	}
	if !celeste.AlreadyAdded || celeste.Recommended {
		t.Errorf("expected celeste to be AlreadyAdded and NOT recommended, got %+v", celeste)
	}
}

func TestScanSingleGameFolder(t *testing.T) {
	parent := t.TempDir()
	gameDir := filepath.Join(parent, "Hades (v1.0)")
	exe := filepath.Join(gameDir, "Hades.exe")
	cfg := filepath.Join(gameDir, "config.exe")
	writeDummyFile(t, exe, 4096)
	writeDummyFile(t, cfg, 512)

	res, err := ScanFolder(gameDir, nil)
	if err != nil {
		t.Fatalf("ScanFolder error: %v", err)
	}
	if len(res.Candidates) != 2 {
		t.Fatalf("expected 2 candidates, got %d", len(res.Candidates))
	}
	if res.Candidates[0].ExecutablePath != exe || !res.Candidates[0].Recommended {
		t.Fatalf("expected %s to be first and recommended, got %+v", exe, res.Candidates[0])
	}
	if res.Candidates[0].Title != "Hades" {
		t.Errorf("expected title 'Hades', got %q", res.Candidates[0].Title)
	}
}
