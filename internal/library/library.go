package library

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/metadata"
)

// Achievement represents a trophy/achievement displayed for a game.
type Achievement struct {
	APIName     string `json:"apiName,omitempty"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	IconURL     string `json:"iconUrl"`
	Hidden      bool   `json:"hidden,omitempty"`
	Unlocked    bool   `json:"unlocked"`
}

// Game represents an executable game registered in Pixelnite.
type Game struct {
	ID                   string        `json:"id"`
	Title                string        `json:"title"`
	ExecutablePath       string        `json:"executablePath"`
	WorkingDir           string        `json:"workingDir"`
	Args                 string        `json:"args"`
	CoverDataURL         string        `json:"coverDataUrl"`
	HeroDataURL          string        `json:"heroDataUrl,omitempty"`
	EmulateXInput        bool          `json:"emulateXInput"`
	PlayTimeSeconds      int64         `json:"playTimeSeconds"`
	LastPlayedAt         string        `json:"lastPlayedAt"`
	CreatedAt            string        `json:"createdAt"`
	SteamAppID           int           `json:"steamAppId,omitempty"`
	Synopsis             string        `json:"synopsis,omitempty"`
	Developer            string        `json:"developer,omitempty"`
	ReleaseDate          string        `json:"releaseDate,omitempty"`
	Genres               []string      `json:"genres,omitempty"`
	CoverURL             string        `json:"coverUrl,omitempty"`
	HeroURL              string        `json:"heroUrl,omitempty"`
	AchievementsTotal    int           `json:"achievementsTotal,omitempty"`
	AchievementsUnlocked int           `json:"achievementsUnlocked,omitempty"`
	Achievements         []Achievement `json:"achievements,omitempty"`
}

// GameInput holds editable fields when creating or updating a game.
type GameInput struct {
	Title          string `json:"title"`
	ExecutablePath string `json:"executablePath"`
	WorkingDir     string `json:"workingDir"`
	Args           string `json:"args"`
	CoverDataURL   string `json:"coverDataUrl"`
	HeroDataURL    string `json:"heroDataUrl,omitempty"`
	EmulateXInput  bool   `json:"emulateXInput"`
}

// Store persists the game library as JSON in the user's AppData directory.
type Store struct {
	mu       sync.RWMutex
	filePath string
	games    []Game
}

// NewStore opens or initializes the library JSON store.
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
		filePath: filepath.Join(dir, "library.json"),
		games:    []Game{},
	}
	if err := s.load(); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) load() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	data, err := os.ReadFile(s.filePath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	if len(strings.TrimSpace(string(data))) == 0 {
		return nil
	}
	return json.Unmarshal(data, &s.games)
}

func (s *Store) saveLocked() error {
	data, err := json.MarshalIndent(s.games, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.filePath + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.filePath)
}

// List returns a sorted copy of all games.
func (s *Store) List() []Game {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]Game, len(s.games))
	copy(out, s.games)
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Title) < strings.ToLower(out[j].Title)
	})
	return out
}

// Get returns a game by ID.
func (s *Store) Get(id string) (Game, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	for _, g := range s.games {
		if g.ID == id {
			return g, nil
		}
	}
	return Game{}, errors.New("jogo não encontrado")
}

// Add validates and persists a new game entry.
func (s *Store) Add(input GameInput) (Game, error) {
	input.Title = strings.TrimSpace(input.Title)
	input.ExecutablePath = strings.TrimSpace(input.ExecutablePath)
	if input.ExecutablePath == "" {
		return Game{}, errors.New("selecione o executável (.exe) do jogo")
	}
	if input.Title == "" {
		base := filepath.Base(input.ExecutablePath)
		input.Title = strings.TrimSuffix(base, filepath.Ext(base))
	}
	if strings.TrimSpace(input.WorkingDir) == "" {
		input.WorkingDir = filepath.Dir(input.ExecutablePath)
	}

	g := Game{
		ID:             newID(),
		Title:          input.Title,
		ExecutablePath: input.ExecutablePath,
		WorkingDir:     strings.TrimSpace(input.WorkingDir),
		Args:           strings.TrimSpace(input.Args),
		CoverDataURL:   input.CoverDataURL,
		HeroDataURL:    input.HeroDataURL,
		EmulateXInput:  input.EmulateXInput,
		CreatedAt:      time.Now().UTC().Format(time.RFC3339),
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	s.games = append(s.games, g)
	if err := s.saveLocked(); err != nil {
		return Game{}, err
	}
	return g, nil
}

// AddBatch adds multiple games in a single write, skipping empty or duplicate executable paths.
func (s *Store) AddBatch(inputs []GameInput) ([]Game, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	existing := make(map[string]bool, len(s.games))
	for _, g := range s.games {
		p := strings.TrimSpace(g.ExecutablePath)
		if p != "" {
			existing[strings.ToLower(filepath.Clean(p))] = true
		}
	}

	added := make([]Game, 0, len(inputs))
	now := time.Now().UTC().Format(time.RFC3339)

	for _, input := range inputs {
		execPath := strings.TrimSpace(input.ExecutablePath)
		if execPath == "" {
			continue
		}
		execPath = filepath.Clean(execPath)
		key := strings.ToLower(execPath)
		if existing[key] {
			continue
		}
		existing[key] = true

		title := strings.TrimSpace(input.Title)
		if title == "" {
			base := filepath.Base(execPath)
			title = strings.TrimSuffix(base, filepath.Ext(base))
		}
		workDir := strings.TrimSpace(input.WorkingDir)
		if workDir == "" {
			workDir = filepath.Dir(execPath)
		}

		g := Game{
			ID:             newID(),
			Title:          title,
			ExecutablePath: execPath,
			WorkingDir:     workDir,
			Args:           strings.TrimSpace(input.Args),
			CoverDataURL:   input.CoverDataURL,
			HeroDataURL:    input.HeroDataURL,
			EmulateXInput:  input.EmulateXInput,
			CreatedAt:      now,
		}
		s.games = append(s.games, g)
		added = append(added, g)
	}

	if len(added) > 0 {
		if err := s.saveLocked(); err != nil {
			return nil, err
		}
	}
	return added, nil
}

// Update modifies an existing game entry.
func (s *Store) Update(id string, input GameInput) (Game, error) {
	input.Title = strings.TrimSpace(input.Title)
	input.ExecutablePath = strings.TrimSpace(input.ExecutablePath)
	if input.ExecutablePath == "" {
		return Game{}, errors.New("selecione o executável (.exe) do jogo")
	}
	if input.Title == "" {
		base := filepath.Base(input.ExecutablePath)
		input.Title = strings.TrimSuffix(base, filepath.Ext(base))
	}
	if strings.TrimSpace(input.WorkingDir) == "" {
		input.WorkingDir = filepath.Dir(input.ExecutablePath)
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.games {
		if s.games[i].ID == id {
			s.games[i].Title = input.Title
			s.games[i].ExecutablePath = input.ExecutablePath
			s.games[i].WorkingDir = strings.TrimSpace(input.WorkingDir)
			s.games[i].Args = strings.TrimSpace(input.Args)
			s.games[i].CoverDataURL = input.CoverDataURL
			s.games[i].HeroDataURL = input.HeroDataURL
			s.games[i].EmulateXInput = input.EmulateXInput
			if err := s.saveLocked(); err != nil {
				return Game{}, err
			}
			return s.games[i], nil
		}
	}
	return Game{}, errors.New("jogo não encontrado")
}

// ApplyMetadata updates a game's PT-BR metadata, artwork URLs, and achievements.
func (s *Store) ApplyMetadata(id string, meta metadata.GameMetadata) (Game, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.games {
		if s.games[i].ID == id {
			if strings.TrimSpace(meta.Title) != "" {
				s.games[i].Title = strings.TrimSpace(meta.Title)
			}
			s.games[i].SteamAppID = meta.SteamAppID
			s.games[i].Synopsis = meta.Synopsis
			s.games[i].Developer = meta.Developer
			s.games[i].ReleaseDate = meta.ReleaseDate
			s.games[i].Genres = meta.Genres
			s.games[i].CoverURL = meta.CoverURL
			s.games[i].HeroURL = meta.HeroURL
			s.games[i].AchievementsTotal = meta.AchievementsTotal
			s.games[i].AchievementsUnlocked = meta.AchievementsUnlocked

			achs := make([]Achievement, 0, len(meta.Achievements))
			for _, a := range meta.Achievements {
				achs = append(achs, Achievement{
					APIName:     a.APIName,
					Name:        a.Name,
					Description: a.Description,
					IconURL:     a.IconURL,
					Hidden:      a.Hidden,
					Unlocked:    a.Unlocked,
				})
			}
			s.games[i].Achievements = achs

			if err := s.saveLocked(); err != nil {
				return Game{}, err
			}
			return s.games[i], nil
		}
	}
	return Game{}, errors.New("jogo não encontrado")
}

// UpdateUnlockedAchievements updates the unlocked trophy count and per-achievement unlocked flags for a game.
func (s *Store) UpdateUnlockedAchievements(id string, unlocked int, unlockedIDs map[string]bool) (Game, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.games {
		if s.games[i].ID == id {
			s.games[i].AchievementsUnlocked = unlocked
			if len(unlockedIDs) > 0 {
				for j := range s.games[i].Achievements {
					key := strings.ToLower(strings.TrimSpace(s.games[i].Achievements[j].APIName))
					if key != "" {
						s.games[i].Achievements[j].Unlocked = unlockedIDs[key]
					}
				}
			}
			if err := s.saveLocked(); err != nil {
				return Game{}, err
			}
			return s.games[i], nil
		}
	}
	return Game{}, errors.New("jogo não encontrado")
}

// Delete removes a game from the library.
func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.games {
		if s.games[i].ID == id {
			s.games = append(s.games[:i], s.games[i+1:]...)
			return s.saveLocked()
		}
	}
	return errors.New("jogo não encontrado")
}

// RecordSession adds playtime and updates LastPlayedAt.
func (s *Store) RecordSession(id string, durationSeconds int64) error {
	if durationSeconds < 0 {
		durationSeconds = 0
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.games {
		if s.games[i].ID == id {
			s.games[i].PlayTimeSeconds += durationSeconds
			s.games[i].LastPlayedAt = time.Now().UTC().Format(time.RFC3339)
			return s.saveLocked()
		}
	}
	return nil
}

func newID() string {
	b := make([]byte, 8)
	if _, err := rand.Read(b); err != nil {
		return time.Now().Format("20060102150405.000000")
	}
	return hex.EncodeToString(b)
}
