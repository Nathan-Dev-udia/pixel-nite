package captures

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/appdata"
)

// Capture stores metadata for a saved screenshot or imported capture.
type Capture struct {
	ID        string `json:"id"`
	GameID    string `json:"gameId"`
	GameTitle string `json:"gameTitle"`
	FileName  string `json:"fileName"`
	Width     int    `json:"width"`
	Height    int    `json:"height"`
	CreatedAt string `json:"createdAt"`
}

// Store persists capture images and metadata under <UserConfigDir>/pixelnite/captures/.
type Store struct {
	mu       sync.RWMutex
	dir      string
	metaPath string
	items    []Capture
}

// NewStore opens or creates the default captures store.
func NewStore() (*Store, error) {
	return NewStoreAtDir(filepath.Join(appdata.Dir(), "captures"))
}

// NewStoreAtDir opens or creates a captures store in the specified directory.
func NewStoreAtDir(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	s := &Store{
		dir:      dir,
		metaPath: filepath.Join(dir, "captures.json"),
		items:    []Capture{},
	}
	if err := s.load(); err != nil {
		return nil, err
	}
	return s, nil
}

// Dir returns the directory where capture images are stored.
func (s *Store) Dir() string {
	return s.dir
}

func (s *Store) load() error {
	data, err := os.ReadFile(s.metaPath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	var items []Capture
	if err := json.Unmarshal(data, &items); err != nil {
		return nil
	}
	s.items = items
	return nil
}

func (s *Store) saveLocked() error {
	data, err := json.MarshalIndent(s.items, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.metaPath + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.metaPath)
}

func newID() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return hex.EncodeToString(b[:])
}

func sanitizeExt(ext string) string {
	switch strings.ToLower(ext) {
	case ".png", ".jpg", ".jpeg", ".webp":
		return strings.ToLower(ext)
	default:
		return ".png"
	}
}

// List returns all captures whose image files exist on disk, newest first.
func (s *Store) List() []Capture {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]Capture, 0, len(s.items))
	for _, c := range s.items {
		base := filepath.Base(c.FileName)
		if base == "" || base == "." || base != c.FileName {
			continue
		}
		if _, err := os.Stat(filepath.Join(s.dir, base)); err != nil {
			continue
		}
		out = append(out, c)
	}
	sort.SliceStable(out, func(i, j int) bool {
		return out[i].CreatedAt > out[j].CreatedAt
	})
	return out
}

// AddFromImage encodes img as PNG, saves it inside the store directory, and records metadata.
func (s *Store) AddFromImage(img image.Image, gameID, gameTitle string) (Capture, error) {
	if img == nil {
		return Capture{}, errors.New("imagem vazia")
	}
	now := time.Now()
	id := newID()
	fileName := fmt.Sprintf("cap_%s_%s.png", now.Format("20060102_150405"), id[:6])
	fullPath := filepath.Join(s.dir, fileName)

	f, err := os.Create(fullPath)
	if err != nil {
		return Capture{}, err
	}
	if err := png.Encode(f, img); err != nil {
		_ = f.Close()
		_ = os.Remove(fullPath)
		return Capture{}, err
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(fullPath)
		return Capture{}, err
	}

	bounds := img.Bounds()
	title := strings.TrimSpace(gameTitle)
	if title == "" {
		title = "Captura de Tela"
	}
	cap := Capture{
		ID:        id,
		GameID:    strings.TrimSpace(gameID),
		GameTitle: title,
		FileName:  fileName,
		Width:     bounds.Dx(),
		Height:    bounds.Dy(),
		CreatedAt: now.Format(time.RFC3339Nano),
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	s.items = append(s.items, cap)
	if err := s.saveLocked(); err != nil {
		s.items = s.items[:len(s.items)-1]
		_ = os.Remove(fullPath)
		return Capture{}, err
	}
	return cap, nil
}

// ImportFile copies an existing image file into the captures store and records metadata.
func (s *Store) ImportFile(srcPath, gameID, gameTitle string) (Capture, error) {
	if strings.TrimSpace(srcPath) == "" {
		return Capture{}, errors.New("caminho inválido")
	}
	src, err := os.Open(srcPath)
	if err != nil {
		return Capture{}, err
	}
	defer src.Close()

	ext := sanitizeExt(filepath.Ext(srcPath))
	now := time.Now()
	id := newID()
	fileName := fmt.Sprintf("cap_%s_%s%s", now.Format("20060102_150405"), id[:6], ext)
	dstPath := filepath.Join(s.dir, fileName)

	dst, err := os.Create(dstPath)
	if err != nil {
		return Capture{}, err
	}
	if _, err := io.Copy(dst, src); err != nil {
		_ = dst.Close()
		_ = os.Remove(dstPath)
		return Capture{}, err
	}
	if err := dst.Close(); err != nil {
		_ = os.Remove(dstPath)
		return Capture{}, err
	}

	var w, h int
	if cfgFile, err := os.Open(dstPath); err == nil {
		if cfg, _, err := image.DecodeConfig(cfgFile); err == nil {
			w, h = cfg.Width, cfg.Height
		}
		_ = cfgFile.Close()
	}

	title := strings.TrimSpace(gameTitle)
	if title == "" {
		title = "Imagem Importada"
	}
	cap := Capture{
		ID:        id,
		GameID:    strings.TrimSpace(gameID),
		GameTitle: title,
		FileName:  fileName,
		Width:     w,
		Height:    h,
		CreatedAt: now.Format(time.RFC3339Nano),
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	s.items = append(s.items, cap)
	if err := s.saveLocked(); err != nil {
		s.items = s.items[:len(s.items)-1]
		_ = os.Remove(dstPath)
		return Capture{}, err
	}
	return cap, nil
}

// FilePathByID resolves the full on-disk path for a capture ID, rejecting missing or unsafe filenames.
func (s *Store) FilePathByID(id string) (string, error) {
	s.mu.RLock()
	fileName := ""
	for _, c := range s.items {
		if c.ID == id {
			fileName = c.FileName
			break
		}
	}
	s.mu.RUnlock()
	if fileName == "" {
		return "", errors.New("captura não encontrada")
	}
	return s.FilePath(fileName)
}

// Delete removes a capture entry and its underlying file.
func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	idx := -1
	for i, c := range s.items {
		if c.ID == id {
			idx = i
			break
		}
	}
	if idx < 0 {
		return errors.New("captura não encontrada")
	}
	target := s.items[idx]
	s.items = append(s.items[:idx], s.items[idx+1:]...)
	if err := s.saveLocked(); err != nil {
		return err
	}
	if base := filepath.Base(target.FileName); base == target.FileName && base != "" && base != "." {
		_ = os.Remove(filepath.Join(s.dir, base))
	}
	return nil
}

// FilePath safely resolves a capture file name inside the store directory.
func (s *Store) FilePath(fileName string) (string, error) {
	if fileName == "" || strings.ContainsAny(fileName, `/\`) {
		return "", errors.New("nome de arquivo inválido")
	}
	base := filepath.Base(fileName)
	if base == "" || base == "." || base == ".." || base != fileName {
		return "", errors.New("nome de arquivo inválido")
	}
	full := filepath.Join(s.dir, base)
	absDir, err := filepath.Abs(s.dir)
	if err != nil {
		return "", err
	}
	absFull, err := filepath.Abs(full)
	if err != nil {
		return "", err
	}
	if filepath.Dir(absFull) != absDir {
		return "", errors.New("acesso negado")
	}
	return absFull, nil
}
