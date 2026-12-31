package settings

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"pixelnite/internal/appdata"
)

// ControllerSettings holds DS4 lightbar preferences and advanced input calibration.
type ControllerSettings struct {
	LightbarMode       string `json:"lightbarMode"`  // "static" | "battery" | "off"
	LightbarColor      string `json:"lightbarColor"` // "#rrggbb"
	LeftStickDeadzone  int    `json:"leftStickDeadzone"`
	RightStickDeadzone int    `json:"rightStickDeadzone"`
	TriggerDeadzone    int    `json:"triggerDeadzone"`
	InvertLeftY        bool   `json:"invertLeftY"`
	InvertRightY       bool   `json:"invertRightY"`
	SwapFaceButtons    bool   `json:"swapFaceButtons"`
}

// SteamSettings stores the connected Steam account and sync metadata.
type SteamSettings struct {
	SteamID     string `json:"steamId"`
	PersonaName string `json:"personaName"`
	AvatarURL   string `json:"avatarUrl"`
	APIKey      string `json:"apiKey"`
	LastSyncAt  string `json:"lastSyncAt"`
}

// Settings stores persistent Pixelnite preferences.
type Settings struct {
	IntroVideoPath        string             `json:"introVideoPath"`
	IntroVideoByTheme     map[string]string  `json:"introVideoByTheme"`
	IntroVideoFit         string             `json:"introVideoFit"` // "ambient" | "cover" | "contain"
	IntroVideoVolume      int                `json:"introVideoVolume"`
	PlayIntroOnFullscreen      bool               `json:"playIntroOnFullscreen"`
	StartFullscreen            bool               `json:"startFullscreen"`
	UISoundsEnabled            bool               `json:"uiSoundsEnabled"`
	TrophyNotificationsEnabled bool               `json:"trophyNotificationsEnabled"`
	BackgroundTrailerEnabled   bool               `json:"backgroundTrailerEnabled"`
	Theme                      string             `json:"theme"` // "pixelnite" | "ps5" | "ps4" | "xbox" | "steamdeck" | "switch"
	ScanFolders           []string           `json:"scanFolders"`
	Controller            ControllerSettings `json:"controller"`
	Steam                 SteamSettings      `json:"steam"`
}

// IntroVideoForTheme returns the configured intro video path for the given theme.
func (s Settings) IntroVideoForTheme(theme string) string {
	if s.IntroVideoByTheme == nil {
		return ""
	}
	return s.IntroVideoByTheme[theme]
}

// Store persists application settings in %AppData%/pixelnite/settings.json.
type Store struct {
	mu       sync.RWMutex
	filePath string
	data     Settings
}

func defaultControllerSettings() ControllerSettings {
	return ControllerSettings{
		LightbarMode:       "static",
		LightbarColor:      "#3b82f6",
		LeftStickDeadzone:  8,
		RightStickDeadzone: 8,
		TriggerDeadzone:    5,
		InvertLeftY:        false,
		InvertRightY:       false,
		SwapFaceButtons:    false,
	}
}

func defaultSettings() Settings {
	return Settings{
		IntroVideoPath:        "",
		IntroVideoByTheme:     map[string]string{},
		IntroVideoFit:         "ambient",
		IntroVideoVolume:      100,
		PlayIntroOnFullscreen:      true,
		StartFullscreen:            false,
		UISoundsEnabled:            true,
		TrophyNotificationsEnabled: true,
		BackgroundTrailerEnabled:   false,
		Theme:                      "pixelnite",
		ScanFolders:           []string{},
		Controller:            defaultControllerSettings(),
	}
}

// NewStore opens or creates the settings store.
func NewStore() (*Store, error) {
	dir := appdata.Dir()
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
	s.data.IntroVideoVolume = clampInt(s.data.IntroVideoVolume, 0, 100)
	switch s.data.Theme {
	case "pixelnite", "ps5", "ps4", "xbox", "steamdeck", "switch":
	default:
		s.data.Theme = "pixelnite"
	}

	cleanedVideos := map[string]string{}
	for key, val := range s.data.IntroVideoByTheme {
		switch key {
		case "pixelnite", "ps5", "ps4", "xbox", "steamdeck", "switch":
			trimmed := strings.TrimSpace(val)
			if trimmed != "" {
				cleanedVideos[key] = trimmed
			}
		}
	}
	legacyPath := strings.TrimSpace(s.data.IntroVideoPath)
	if legacyPath != "" && len(cleanedVideos) == 0 {
		cleanedVideos[s.data.Theme] = legacyPath
	}
	s.data.IntroVideoPath = ""
	s.data.IntroVideoByTheme = cleanedVideos

	cleaned := make([]string, 0, len(s.data.ScanFolders))
	seen := make(map[string]bool, len(s.data.ScanFolders))
	for _, folder := range s.data.ScanFolders {
		f := strings.TrimSpace(folder)
		if f == "" {
			continue
		}
		f = filepath.Clean(f)
		key := strings.ToLower(f)
		if seen[key] {
			continue
		}
		seen[key] = true
		cleaned = append(cleaned, f)
	}
	s.data.ScanFolders = cleaned
	s.normalizeControllerLocked()
	s.data.Steam.SteamID = strings.TrimSpace(s.data.Steam.SteamID)
	s.data.Steam.PersonaName = strings.TrimSpace(s.data.Steam.PersonaName)
	s.data.Steam.AvatarURL = strings.TrimSpace(s.data.Steam.AvatarURL)
	s.data.Steam.APIKey = strings.TrimSpace(s.data.Steam.APIKey)
	s.data.Steam.LastSyncAt = strings.TrimSpace(s.data.Steam.LastSyncAt)
}

func (s *Store) normalizeControllerLocked() {
	c := &s.data.Controller
	switch c.LightbarMode {
	case "static", "battery", "off":
	default:
		c.LightbarMode = "static"
	}
	c.LightbarColor = normalizeHexColor(c.LightbarColor, "#3b82f6")
	c.LeftStickDeadzone = clampInt(c.LeftStickDeadzone, 0, 45)
	c.RightStickDeadzone = clampInt(c.RightStickDeadzone, 0, 45)
	c.TriggerDeadzone = clampInt(c.TriggerDeadzone, 0, 40)
}

func clampInt(v, minVal, maxVal int) int {
	if v < minVal {
		return minVal
	}
	if v > maxVal {
		return maxVal
	}
	return v
}

func normalizeHexColor(raw, fallback string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	if len(s) != 7 || s[0] != '#' {
		return fallback
	}
	for i := 1; i < 7; i++ {
		ch := s[i]
		isHex := (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f')
		if !isHex {
			return fallback
		}
	}
	return s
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

func cloneSettings(src Settings) Settings {
	out := src
	videos := make(map[string]string, len(src.IntroVideoByTheme))
	for k, v := range src.IntroVideoByTheme {
		videos[k] = v
	}
	out.IntroVideoByTheme = videos
	if src.ScanFolders != nil {
		folders := make([]string, len(src.ScanFolders))
		copy(folders, src.ScanFolders)
		out.ScanFolders = folders
	} else {
		out.ScanFolders = []string{}
	}
	return out
}

// Get returns a copy of current settings.
func (s *Store) Get() Settings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return cloneSettings(s.data)
}

// Update normalizes and persists settings.
func (s *Store) Update(next Settings) (Settings, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	next.IntroVideoPath = strings.TrimSpace(next.IntroVideoPath)
	s.data = cloneSettings(next)
	s.normalizeLocked()
	if err := s.saveLocked(); err != nil {
		return Settings{}, err
	}
	return cloneSettings(s.data), nil
}
