package settings

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// Settings stores persistent Pixelnite preferences.
type Settings struct {
	IntroVideoPath        string `json:"introVideoPath"`
	IntroVideoFit         string `json:"introVideoFit"` // "ambient" | "cover" | "contain"
	PlayIntroOnFullscreen bool   `json:"playIntroOnFullscreen"`
	Theme                 string `json:"theme"` // "pixelnite" | "ps5" | "ps4" | "xbox"
}

// Store persists application settings in %AppData%/pixelnite/settings.json.
type Store struct {
	mu       sync.RWMutex
	filePath string
	data     Settings
}

func defaultSettings() Settings {
	return Settings{
		IntroVideoPath:        "",
		IntroVideoFit:         "ambient",
		PlayIntroOnFullscreen: true,
		Theme:                 "pixelnite",
	}
}

// NewStore opens or creates the settings store.
func NewStore() (*Store, error) {
	configDir, err := os.UserConfigDir()
	if err != nil {
		configDir = "."
	}
	dir := filepath.Join(configDir, "pixelnite")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}

	s := &Store{
		filePath: filepath.Join(dir, "settings.json"),
		data:     defaultSettings(),
	}
	if err := s.load(); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) load() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	raw, err := os.ReadFile(s.filePath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		return nil
	}
	if err := json.Unmarshal(raw, &s.data); err != nil {
		return err
	}
	s.normalizeLocked()
	return nil
}

func (s *Store) normalizeLocked() {
	switch s.data.IntroVideoFit {
	case "ambient", "cover", "contain":
	default:
		s.data.IntroVideoFit = "ambient"
	}
	switch s.data.Theme {
	case "pixelnite", "ps5", "ps4", "xbox":
	default:
		s.data.Theme = "pixelnite"
	}
}

func (s *Store) saveLocked() error {
	raw, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.filePath + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.filePath)
}

// Get returns a copy of current settings.
func (s *Store) Get() Settings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.data
}

// Update normalizes and persists settings.
func (s *Store) Update(next Settings) (Settings, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	next.IntroVideoPath = strings.TrimSpace(next.IntroVideoPath)
	s.data = next
	s.normalizeLocked()
	if err := s.saveLocked(); err != nil {
		return Settings{}, err
	}
	return s.data, nil
}
