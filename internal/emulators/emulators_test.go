package emulators

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCleanRomTitle(t *testing.T) {
	got := CleanRomTitle("God of War II (USA) (En,Fr,Es) [!] (Rev 1).iso")
	if got != "God of War II" {
		t.Fatalf("expected 'God of War II', got %q", got)
	}
	got2 := CleanRomTitle("Super_Mario_World_(Europe).sfc")
	if got2 != "Super Mario World" {
		t.Fatalf("expected 'Super Mario World', got %q", got2)
	}
}

func TestBuildLaunchArgs(t *testing.T) {
	got := BuildLaunchArgs("-fullscreen -batch -- {rom}", `D:\ROMs\PS2\Shadow of the Colossus.iso`)
	want := `-fullscreen -batch -- "D:\ROMs\PS2\Shadow of the Colossus.iso"`
	if got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestScanRomsAndSave(t *testing.T) {
	tmp := t.TempDir()
	romDir := filepath.Join(tmp, "roms")
	if err := os.MkdirAll(romDir, 0o755); err != nil {
		t.Fatal(err)
	}
	r1 := filepath.Join(romDir, "Persona 4 (USA).iso")
	r2 := filepath.Join(romDir, "readme.txt")
	if err := os.WriteFile(r1, []byte("iso"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(r2, []byte("txt"), 0o644); err != nil {
		t.Fatal(err)
	}

	store, err := NewStoreAt(filepath.Join(tmp, "emulators.json"))
	if err != nil {
		t.Fatal(err)
	}
	saved, err := store.Save(EmulatorProfile{
		Name:       "PCSX2",
		Platform:   "PS2",
		RomsFolder: romDir,
		Extensions: []string{"iso", ".chd"},
	})
	if err != nil {
		t.Fatal(err)
	}

	cands, err := store.ScanRoms(saved.ID, map[string]bool{
		strings.ToLower(filepath.Clean(r1)): true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(cands) != 1 || cands[0].Title != "Persona 4" || !cands[0].AlreadyAdded {
		t.Fatalf("unexpected candidates: %+v", cands)
	}
}
