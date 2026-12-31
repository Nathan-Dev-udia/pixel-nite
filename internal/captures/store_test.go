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

func TestEncodeImageAsDIB(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	// Top-left (0,0): red, Bottom-left (0,1): blue
	img.SetRGBA(0, 0, color.RGBA{R: 255, G: 0, B: 0, A: 255})
	img.SetRGBA(0, 1, color.RGBA{R: 0, G: 0, B: 255, A: 255})

	dib := encodeImageAsDIB(img)
	const wantLen = 40 + 2*2*4
	if len(dib) != wantLen {
		t.Fatalf("expected DIB len %d, got %d", wantLen, len(dib))
	}
	// Bottom-up: first pixel in buffer is bottom-left (0,1) = blue -> BGRA(255, 0, 0, 255)
	if dib[40] != 255 || dib[41] != 0 || dib[42] != 0 || dib[43] != 255 {
		t.Fatalf("expected bottom-left BGRA(255,0,0,255), got (%d,%d,%d,%d)", dib[40], dib[41], dib[42], dib[43])
	}
	// Top-left (0,0) sits on row 1 of bottom-up DIB (offset 40 + 2*4 = 48): red -> BGRA(0, 0, 255, 255)
	if dib[48] != 0 || dib[49] != 0 || dib[50] != 255 || dib[51] != 255 {
		t.Fatalf("expected top-left BGRA(0,0,255,255), got (%d,%d,%d,%d)", dib[48], dib[49], dib[50], dib[51])
	}
}
