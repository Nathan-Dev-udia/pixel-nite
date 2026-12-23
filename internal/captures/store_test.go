package captures

import (
	"image"
	"image/color"
	"os"
	"path/filepath"
	"testing"
)

func TestStoreLifecycleAndSecurity(t *testing.T) {
	dir := t.TempDir()
	store, err := NewStoreAtDir(dir)
	if err != nil {
		t.Fatalf("NewStoreAtDir failed: %v", err)
	}

	if got := len(store.List()); got != 0 {
		t.Fatalf("expected 0 captures initially, got %d", got)
	}

	img := image.NewRGBA(image.Rect(0, 0, 16, 9))
	img.Set(0, 0, color.RGBA{R: 255, G: 100, B: 50, A: 255})

	capItem, err := store.AddFromImage(img, "game-1", "Test Game")
	if err != nil {
		t.Fatalf("AddFromImage failed: %v", err)
	}
	if capItem.Width != 16 || capItem.Height != 9 {
		t.Fatalf("unexpected dimensions: %dx%d", capItem.Width, capItem.Height)
	}
	if capItem.GameID != "game-1" || capItem.GameTitle != "Test Game" {
		t.Fatalf("unexpected metadata: %+v", capItem)
	}

	list := store.List()
	if len(list) != 1 {
		t.Fatalf("expected 1 capture after add, got %d", len(list))
	}

	// Valid path resolves inside store dir
	resolved, err := store.FilePath(capItem.FileName)
	if err != nil {
		t.Fatalf("FilePath failed: %v", err)
	}
	if _, err := os.Stat(resolved); err != nil {
		t.Fatalf("expected capture file to exist: %v", err)
	}

	// Reject traversal attempts
	badNames := []string{
		"../secret.png",
		`..\secret.png`,
		"sub/file.png",
		"..",
		".",
		"",
	}
	for _, name := range badNames {
		if _, err := store.FilePath(name); err == nil {
			t.Errorf("expected error for invalid filename %q", name)
		}
	}

	// Delete removes metadata and file
	if err := store.Delete(capItem.ID); err != nil {
		t.Fatalf("Delete failed: %v", err)
	}
	if got := len(store.List()); got != 0 {
		t.Fatalf("expected 0 captures after delete, got %d", got)
	}
	if _, err := os.Stat(filepath.Join(dir, capItem.FileName)); !os.IsNotExist(err) {
		t.Fatalf("expected capture file to be removed, stat err=%v", err)
	}
}
