package library

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/appdata"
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

// LaunchOption represents an alternate executable/arguments launch choice for a game (e.g., DX11, DX12, Mod Launcher).
type LaunchOption struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	ExecutablePath string `json:"executablePath,omitempty"`
	Args           string `json:"args,omitempty"`
	WorkingDir     string `json:"workingDir,omitempty"`
}

// Game represents an executable game registered in Pixelnite.
type Game struct {
	ID                   string         `json:"id"`
	Title                string         `json:"title"`
	ExecutablePath       string         `json:"executablePath"`
	WorkingDir           string         `json:"workingDir"`
	Args                 string         `json:"args"`
	CoverDataURL         string         `json:"coverDataUrl"`
	HeroDataURL          string         `json:"heroDataUrl,omitempty"`
	EmulateXInput        bool           `json:"emulateXInput"`
	EmulateXInputManual  bool           `json:"emulateXInputManual,omitempty"`
	PlayTimeSeconds      int64          `json:"playTimeSeconds"`
	LastPlayedAt         string         `json:"lastPlayedAt"`
	CreatedAt            string         `json:"createdAt"`
	SteamAppID           int            `json:"steamAppId,omitempty"`
	Source               string         `json:"source,omitempty"`
	Synopsis             string         `json:"synopsis,omitempty"`
	Developer            string         `json:"developer,omitempty"`
	ReleaseDate          string         `json:"releaseDate,omitempty"`
	Genres               []string       `json:"genres,omitempty"`
	CoverURL             string         `json:"coverUrl,omitempty"`
	SquareCoverURL       string         `json:"squareCoverUrl,omitempty"`
	PortraitCoverURL     string         `json:"portraitCoverUrl,omitempty"`
	HeroURL              string         `json:"heroUrl,omitempty"`
	AchievementsTotal    int            `json:"achievementsTotal,omitempty"`
	AchievementsUnlocked int            `json:"achievementsUnlocked,omitempty"`
	Achievements         []Achievement  `json:"achievements,omitempty"`
	CompletionStatus       string         `json:"completionStatus,omitempty"`
	CompletionStatusManual bool           `json:"completionStatusManual,omitempty"`
	Tags                   []string       `json:"tags,omitempty"`
	Platform             string         `json:"platform,omitempty"`
	EmulatorID           string         `json:"emulatorId,omitempty"`
	RomPath              string         `json:"romPath,omitempty"`
	LaunchOptions        []LaunchOption `json:"launchOptions,omitempty"`
	PreLaunchScript      string         `json:"preLaunchScript,omitempty"`
	PostExitScript       string         `json:"postExitScript,omitempty"`
	Removed              bool           `json:"removed,omitempty"`
	RemovedAt            string         `json:"removedAt,omitempty"`
}

// GameInput holds editable fields when creating or updating a game.
type GameInput struct {
	Title            string         `json:"title"`
	ExecutablePath   string         `json:"executablePath"`
	WorkingDir       string         `json:"workingDir"`
	Args             string         `json:"args"`
	CoverDataURL     string         `json:"coverDataUrl"`
	HeroDataURL      string         `json:"heroDataUrl,omitempty"`
	EmulateXInput    bool           `json:"emulateXInput"`
	CompletionStatus string         `json:"completionStatus,omitempty"`
	Tags             []string       `json:"tags,omitempty"`
	Platform         string         `json:"platform,omitempty"`
	EmulatorID       string         `json:"emulatorId,omitempty"`
	RomPath          string         `json:"romPath,omitempty"`
	LaunchOptions    []LaunchOption `json:"launchOptions,omitempty"`
	PreLaunchScript  string         `json:"preLaunchScript,omitempty"`
	PostExitScript   string         `json:"postExitScript,omitempty"`
}

// BatchUpdateInput defines fields to apply across multiple selected games at once.
type BatchUpdateInput struct {
	GameIDs             []string `json:"gameIds"`
	SetCompletionStatus *string  `json:"setCompletionStatus,omitempty"`
	AddTags             []string `json:"addTags,omitempty"`
	RemoveTags          []string `json:"removeTags,omitempty"`
	SetEmulateXInput    *bool    `json:"setEmulateXInput,omitempty"`
	SetPlatform         *string  `json:"setPlatform,omitempty"`
	DeleteGames         bool     `json:"deleteGames,omitempty"`
}

func normalizeCompletionStatus(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "backlog", "playing", "completed", "beaten_100", "on_hold", "dropped":
		return strings.ToLower(strings.TrimSpace(status))
	default:
		return ""
	}
}

func normalizeTags(raw []string) []string {
	if len(raw) == 0 {
		return nil
	}
	seen := map[string]bool{}
	out := make([]string, 0, len(raw))
	for _, t := range raw {
		trimmed := strings.TrimSpace(t)
		if trimmed == "" {
			continue
		}
		key := strings.ToLower(trimmed)
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, trimmed)
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func normalizeLaunchOptions(raw []LaunchOption) []LaunchOption {
	if len(raw) == 0 {
		return nil
	}
	out := make([]LaunchOption, 0, len(raw))
	for _, o := range raw {
		name := strings.TrimSpace(o.Name)
		if name == "" {
			continue
		}
		id := strings.TrimSpace(o.ID)
		if id == "" {
			id = "opt-" + newID()
		}
		out = append(out, LaunchOption{
			ID:             id,
			Name:           name,
			ExecutablePath: strings.TrimSpace(o.ExecutablePath),
			Args:           strings.TrimSpace(o.Args),
			WorkingDir:     strings.TrimSpace(o.WorkingDir),
		})
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// Store persists the game library as JSON in the user's AppData directory.
type Store struct {
	mu       sync.RWMutex
	filePath string
	games    []Game
}

// NewStore opens or initializes the library JSON store.
func NewStore() (*Store, error) {
	dir := appdata.Dir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	return NewStoreAt(filepath.Join(dir, "library.json"))
}

// NewStoreAt opens or creates a library store at a custom file path (useful for tests).
func NewStoreAt(filePath string) (*Store, error) {
	s := &Store{
		filePath: filePath,
		games:    []Game{},
	}
	if err := s.load(); err != nil {
		return nil, err
	}
	s.mu.Lock()
	changedStatus := s.reconcileStatusesLocked(time.Now().UTC())
	changedEmu := s.reconcileEmulateXInputLocked()
	if changedStatus || changedEmu {
		_ = s.saveLocked()
	}
	s.mu.Unlock()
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

// List returns a sorted copy of all active (non-removed) games.
func (s *Store) List() []Game {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]Game, 0, len(s.games))
	for _, g := range s.games {
		if !g.Removed {
			out = append(out, g)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Title) < strings.ToLower(out[j].Title)
	})
	return out
}

// ListArchived returns a sorted copy of games removed from the visible library whose history is preserved.
func (s *Store) ListArchived() []Game {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]Game, 0)
	for _, g := range s.games {
		if g.Removed {
			out = append(out, g)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Title) < strings.ToLower(out[j].Title)
	})
	return out
}

// HasSteamAppOrTitle reports whether ANY game entry (including soft-deleted/removed ones)
// matches the given SteamAppID or normalized title.
func (s *Store) HasSteamAppOrTitle(steamAppID int, title string) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()

	normTitle := normalizeMatchTitle(title)
	for _, g := range s.games {
		if steamAppID > 0 && g.SteamAppID == steamAppID {
			return true
		}
		if normTitle != "" && normalizeMatchTitle(g.Title) == normTitle {
			return true
		}
	}
	return false
}

// findRemovedMatchLocked locates an archived game matching SteamAppID, ExecutablePath, RomPath, or normalized title.
// Caller must hold s.mu.
func (s *Store) findRemovedMatchLocked(steamAppID int, execPath, romPath, title string) int {
	cleanExec := strings.TrimSpace(execPath)
	if cleanExec != "" {
		if !strings.Contains(cleanExec, "://") && !strings.HasPrefix(strings.ToLower(cleanExec), "shell:") {
			cleanExec = filepath.Clean(cleanExec)
		}
		cleanExec = strings.ToLower(cleanExec)
	}
	cleanRom := strings.TrimSpace(romPath)
	if cleanRom != "" {
		cleanRom = strings.ToLower(filepath.Clean(cleanRom))
	}
	normTitle := normalizeMatchTitle(title)

	if steamAppID > 0 {
		for i := range s.games {
			if s.games[i].Removed && s.games[i].SteamAppID == steamAppID {
				return i
			}
		}
	}
	if cleanExec != "" {
		for i := range s.games {
			if !s.games[i].Removed {
				continue
			}
			ge := strings.TrimSpace(s.games[i].ExecutablePath)
			if ge == "" {
				continue
			}
			if !strings.Contains(ge, "://") && !strings.HasPrefix(strings.ToLower(ge), "shell:") {
				ge = filepath.Clean(ge)
			}
			if strings.ToLower(ge) == cleanExec {
				return i
			}
		}
	}
	if cleanRom != "" {
		for i := range s.games {
			if !s.games[i].Removed {
				continue
			}
			gr := strings.TrimSpace(s.games[i].RomPath)
			if gr != "" && strings.ToLower(filepath.Clean(gr)) == cleanRom {
				return i
			}
		}
	}
	if normTitle != "" {
		for i := range s.games {
			if s.games[i].Removed && normalizeMatchTitle(s.games[i].Title) == normTitle {
				return i
			}
		}
	}
	return -1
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

// Add validates and persists a new game entry, restoring an archived record (hours & trophies) if matched.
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

	s.mu.Lock()
	defer s.mu.Unlock()

	if idx := s.findRemovedMatchLocked(0, input.ExecutablePath, input.RomPath, input.Title); idx >= 0 {
		g := &s.games[idx]
		g.Removed = false
		g.RemovedAt = ""
		g.Title = input.Title
		g.ExecutablePath = input.ExecutablePath
		g.WorkingDir = strings.TrimSpace(input.WorkingDir)
		g.Args = strings.TrimSpace(input.Args)
		g.CoverDataURL = input.CoverDataURL
		g.HeroDataURL = input.HeroDataURL
		g.EmulateXInput = input.EmulateXInput
		if st := normalizeCompletionStatus(input.CompletionStatus); st != "" {
			g.CompletionStatus = st
			g.CompletionStatusManual = true
		}
		g.Tags = normalizeTags(input.Tags)
		g.Platform = strings.TrimSpace(input.Platform)
		g.EmulatorID = strings.TrimSpace(input.EmulatorID)
		g.RomPath = strings.TrimSpace(input.RomPath)
		g.LaunchOptions = normalizeLaunchOptions(input.LaunchOptions)
		g.PreLaunchScript = strings.TrimSpace(input.PreLaunchScript)
		g.PostExitScript = strings.TrimSpace(input.PostExitScript)
		s.reconcileStatusesLocked(time.Now().UTC())
		if err := s.saveLocked(); err != nil {
			return Game{}, err
		}
		return *g, nil
	}

	g := Game{
		ID:               newID(),
		Title:            input.Title,
		ExecutablePath:   input.ExecutablePath,
		WorkingDir:       strings.TrimSpace(input.WorkingDir),
		Args:             strings.TrimSpace(input.Args),
		CoverDataURL:     input.CoverDataURL,
		HeroDataURL:      input.HeroDataURL,
		EmulateXInput:    input.EmulateXInput,
		CompletionStatus: normalizeCompletionStatus(input.CompletionStatus),
		Tags:             normalizeTags(input.Tags),
		Platform:         strings.TrimSpace(input.Platform),
		EmulatorID:       strings.TrimSpace(input.EmulatorID),
		RomPath:          strings.TrimSpace(input.RomPath),
		LaunchOptions:    normalizeLaunchOptions(input.LaunchOptions),
		PreLaunchScript:  strings.TrimSpace(input.PreLaunchScript),
		PostExitScript:   strings.TrimSpace(input.PostExitScript),
		CreatedAt:        time.Now().UTC().Format(time.RFC3339),
	}

	s.games = append(s.games, g)
	s.reconcileStatusesLocked(time.Now().UTC())
	if err := s.saveLocked(); err != nil {
		return Game{}, err
	}
	return s.games[len(s.games)-1], nil
}

// AddBatch adds multiple games in a single write, skipping empty or duplicate active executable paths,
// and restoring archived records (preserving playtime & trophies) when matched.
func (s *Store) AddBatch(inputs []GameInput) ([]Game, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	existing := make(map[string]bool, len(s.games))
	for _, g := range s.games {
		if g.Removed {
			continue
		}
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

		if idx := s.findRemovedMatchLocked(0, execPath, input.RomPath, title); idx >= 0 {
			g := &s.games[idx]
			g.Removed = false
			g.RemovedAt = ""
			g.Title = title
			g.ExecutablePath = execPath
			g.WorkingDir = workDir
			g.Args = strings.TrimSpace(input.Args)
			g.CoverDataURL = input.CoverDataURL
			g.HeroDataURL = input.HeroDataURL
			g.EmulateXInput = input.EmulateXInput
			if st := normalizeCompletionStatus(input.CompletionStatus); st != "" {
				g.CompletionStatus = st
				g.CompletionStatusManual = true
			}
			g.Tags = normalizeTags(input.Tags)
			g.Platform = strings.TrimSpace(input.Platform)
			g.EmulatorID = strings.TrimSpace(input.EmulatorID)
			g.RomPath = strings.TrimSpace(input.RomPath)
			g.LaunchOptions = normalizeLaunchOptions(input.LaunchOptions)
			g.PreLaunchScript = strings.TrimSpace(input.PreLaunchScript)
			g.PostExitScript = strings.TrimSpace(input.PostExitScript)
			added = append(added, *g)
			continue
		}

		g := Game{
			ID:               newID(),
			Title:            title,
			ExecutablePath:   execPath,
			WorkingDir:       workDir,
			Args:             strings.TrimSpace(input.Args),
			CoverDataURL:     input.CoverDataURL,
			HeroDataURL:      input.HeroDataURL,
			EmulateXInput:    input.EmulateXInput,
			CompletionStatus: normalizeCompletionStatus(input.CompletionStatus),
			Tags:             normalizeTags(input.Tags),
			Platform:         strings.TrimSpace(input.Platform),
			EmulatorID:       strings.TrimSpace(input.EmulatorID),
			RomPath:          strings.TrimSpace(input.RomPath),
			LaunchOptions:    normalizeLaunchOptions(input.LaunchOptions),
			PreLaunchScript:  strings.TrimSpace(input.PreLaunchScript),
			PostExitScript:   strings.TrimSpace(input.PostExitScript),
			CreatedAt:        now,
		}
		s.games = append(s.games, g)
		added = append(added, g)
	}

	if len(added) > 0 {
		s.reconcileStatusesLocked(time.Now().UTC())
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
	if strings.TrimSpace(input.WorkingDir) == "" && !strings.Contains(input.ExecutablePath, "://") && !strings.HasPrefix(strings.ToLower(input.ExecutablePath), "shell:") {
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
			s.games[i].EmulateXInputManual = true
			newStatus := normalizeCompletionStatus(input.CompletionStatus)
			if newStatus != s.games[i].CompletionStatus {
				s.games[i].CompletionStatus = newStatus
				s.games[i].CompletionStatusManual = (newStatus != "")
			}
			s.games[i].Tags = normalizeTags(input.Tags)
			s.games[i].Platform = strings.TrimSpace(input.Platform)
			s.games[i].EmulatorID = strings.TrimSpace(input.EmulatorID)
			s.games[i].RomPath = strings.TrimSpace(input.RomPath)
			s.games[i].LaunchOptions = normalizeLaunchOptions(input.LaunchOptions)
			s.games[i].PreLaunchScript = strings.TrimSpace(input.PreLaunchScript)
			s.games[i].PostExitScript = strings.TrimSpace(input.PostExitScript)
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
			if strings.TrimSpace(meta.SquareCoverURL) != "" {
				s.games[i].SquareCoverURL = strings.TrimSpace(meta.SquareCoverURL)
			}
			if strings.TrimSpace(meta.PortraitCoverURL) != "" {
				s.games[i].PortraitCoverURL = strings.TrimSpace(meta.PortraitCoverURL)
			}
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

			// Consolidate any archived duplicate matching the same SteamAppID so playtime & trophies carry over without double counting.
			if meta.SteamAppID > 0 {
				dupIdx := -1
				for j := range s.games {
					if j != i && s.games[j].Removed && s.games[j].SteamAppID == meta.SteamAppID {
						dupIdx = j
						break
					}
				}
				if dupIdx >= 0 {
					dup := s.games[dupIdx]
					cur := &s.games[i]
					if dup.PlayTimeSeconds > cur.PlayTimeSeconds {
						cur.PlayTimeSeconds = dup.PlayTimeSeconds
					}
					if dup.LastPlayedAt != "" && dup.LastPlayedAt > cur.LastPlayedAt {
						cur.LastPlayedAt = dup.LastPlayedAt
					}
					if len(dup.Achievements) > 0 {
						merged, unlocked := mergeAchievements(dup.Achievements, cur.Achievements)
						cur.Achievements = merged
						if len(merged) > cur.AchievementsTotal {
							cur.AchievementsTotal = len(merged)
						}
						if unlocked > cur.AchievementsUnlocked {
							cur.AchievementsUnlocked = unlocked
						}
					} else if dup.AchievementsUnlocked > cur.AchievementsUnlocked {
						cur.AchievementsUnlocked = dup.AchievementsUnlocked
					}
					s.games = append(s.games[:dupIdx], s.games[dupIdx+1:]...)
					if dupIdx < i {
						i--
					}
				}
			}

			s.reconcileStatusesLocked(time.Now().UTC())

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
			s.reconcileStatusesLocked(time.Now().UTC())
			if err := s.saveLocked(); err != nil {
				return Game{}, err
			}
			return s.games[i], nil
		}
	}
	return Game{}, errors.New("jogo não encontrado")
}

// SteamUpsertInput carries data synced from a connected Steam account.
type SteamUpsertInput struct {
	SteamAppID           int
	Title                string
	PlayTimeSeconds      int64
	LastPlayedAt         string
	CoverURL             string
	SquareCoverURL       string
	PortraitCoverURL     string
	HeroURL              string
	AchievementsTotal    int
	AchievementsUnlocked int
	Achievements         []Achievement
	CreateIfMissing      bool
}

func mergeAchievements(existing []Achievement, incoming []Achievement) ([]Achievement, int) {
	if len(incoming) == 0 {
		unlocked := 0
		for _, a := range existing {
			if a.Unlocked {
				unlocked++
			}
		}
		return existing, unlocked
	}
	prevUnlocked := make(map[string]bool, len(existing))
	for _, a := range existing {
		if !a.Unlocked {
			continue
		}
		if k := strings.ToLower(strings.TrimSpace(a.APIName)); k != "" {
			prevUnlocked[k] = true
		} else if k := "name:" + strings.ToLower(strings.TrimSpace(a.Name)); a.Name != "" {
			prevUnlocked[k] = true
		}
	}
	merged := make([]Achievement, 0, len(incoming))
	unlocked := 0
	for _, a := range incoming {
		key := strings.ToLower(strings.TrimSpace(a.APIName))
		if key == "" && a.Name != "" {
			key = "name:" + strings.ToLower(strings.TrimSpace(a.Name))
		}
		if prevUnlocked[key] {
			a.Unlocked = true
		}
		if a.Unlocked {
			unlocked++
		}
		merged = append(merged, a)
	}
	return merged, unlocked
}

func normalizeMatchTitle(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// UpsertSteamGame updates an existing library entry matching SteamAppID or title,
// or creates a new Steam entry when CreateIfMissing is true.
// Returns (game, created, error).
func (s *Store) UpsertSteamGame(in SteamUpsertInput) (Game, bool, error) {
	if in.SteamAppID <= 0 {
		return Game{}, false, errors.New("AppID Steam inválido")
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	matchIdx := -1
	normInTitle := normalizeMatchTitle(in.Title)
	for i := range s.games {
		if !s.games[i].Removed && s.games[i].SteamAppID == in.SteamAppID {
			matchIdx = i
			break
		}
	}
	if matchIdx < 0 && normInTitle != "" {
		for i := range s.games {
			if !s.games[i].Removed && normalizeMatchTitle(s.games[i].Title) == normInTitle {
				matchIdx = i
				break
			}
		}
	}

	restored := false
	if matchIdx < 0 {
		if !in.CreateIfMissing {
			return Game{}, false, nil
		}
		removedIdx := s.findRemovedMatchLocked(in.SteamAppID, "", "", in.Title)
		if removedIdx >= 0 {
			matchIdx = removedIdx
			s.games[matchIdx].Removed = false
			s.games[matchIdx].RemovedAt = ""
			restored = true
		}
	}

	if matchIdx >= 0 {
		g := &s.games[matchIdx]
		g.SteamAppID = in.SteamAppID
		if strings.TrimSpace(g.ExecutablePath) == "" {
			g.ExecutablePath = fmt.Sprintf("steam://rungameid/%d", in.SteamAppID)
			if g.Source == "" {
				g.Source = "steam"
			}
		}
		if in.PlayTimeSeconds > g.PlayTimeSeconds {
			g.PlayTimeSeconds = in.PlayTimeSeconds
		}
		if in.LastPlayedAt != "" && in.LastPlayedAt > g.LastPlayedAt {
			g.LastPlayedAt = in.LastPlayedAt
		}
		inCover := strings.TrimSpace(in.CoverURL)
		curCover := strings.TrimSpace(g.CoverURL)
		inIsPortrait := strings.Contains(inCover, "library_600x900") || strings.Contains(inCover, "library_capsule")
		if inCover != "" && needsHashedSteamCover(curCover) && (!inIsPortrait || curCover == "") {
			g.CoverURL = inCover
		}
		inHero := strings.TrimSpace(in.HeroURL)
		curHero := strings.TrimSpace(g.HeroURL)
		if inHero != "" && (curHero == "" || strings.Contains(curHero, "cdn.cloudflare.steamstatic.com")) {
			g.HeroURL = inHero
		}
		inSquare := strings.TrimSpace(in.SquareCoverURL)
		curSquare := strings.TrimSpace(g.SquareCoverURL)
		if inSquare != "" && (curSquare == "" || strings.Contains(curSquare, "cdn.cloudflare.steamstatic.com")) {
			g.SquareCoverURL = inSquare
		}
		inPortrait := strings.TrimSpace(in.PortraitCoverURL)
		curPortrait := strings.TrimSpace(g.PortraitCoverURL)
		if inPortrait != "" && (curPortrait == "" || strings.Contains(curPortrait, "cdn.cloudflare.steamstatic.com")) {
			g.PortraitCoverURL = inPortrait
		}
		if len(in.Achievements) > 0 {
			merged, unlocked := mergeAchievements(g.Achievements, in.Achievements)
			g.Achievements = merged
			g.AchievementsTotal = len(merged)
			if in.AchievementsTotal > g.AchievementsTotal {
				g.AchievementsTotal = in.AchievementsTotal
			}
			if in.AchievementsUnlocked > unlocked {
				unlocked = in.AchievementsUnlocked
			}
			g.AchievementsUnlocked = unlocked
		} else if in.AchievementsTotal > 0 {
			if in.AchievementsTotal > g.AchievementsTotal {
				g.AchievementsTotal = in.AchievementsTotal
			}
			if in.AchievementsUnlocked > g.AchievementsUnlocked {
				g.AchievementsUnlocked = in.AchievementsUnlocked
			}
		}
		s.reconcileStatusesLocked(time.Now().UTC())
		if err := s.saveLocked(); err != nil {
			return Game{}, false, err
		}
		return *g, restored, nil
	}

	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = fmt.Sprintf("Steam App %d", in.SteamAppID)
	}
	g := Game{
		ID:                   newID(),
		Title:                title,
		ExecutablePath:       fmt.Sprintf("steam://rungameid/%d", in.SteamAppID),
		EmulateXInput:        true,
		Source:               "steam",
		SteamAppID:           in.SteamAppID,
		PlayTimeSeconds:      in.PlayTimeSeconds,
		LastPlayedAt:         in.LastPlayedAt,
		CreatedAt:            time.Now().UTC().Format(time.RFC3339),
		CoverURL:             strings.TrimSpace(in.CoverURL),
		SquareCoverURL:       strings.TrimSpace(in.SquareCoverURL),
		PortraitCoverURL:     strings.TrimSpace(in.PortraitCoverURL),
		HeroURL:              strings.TrimSpace(in.HeroURL),
		AchievementsTotal:    in.AchievementsTotal,
		AchievementsUnlocked: in.AchievementsUnlocked,
		Achievements:         in.Achievements,
	}
	if len(g.Achievements) > g.AchievementsTotal {
		g.AchievementsTotal = len(g.Achievements)
	}
	s.games = append(s.games, g)
	s.reconcileStatusesLocked(time.Now().UTC())
	if err := s.saveLocked(); err != nil {
		return Game{}, false, err
	}
	return s.games[len(s.games)-1], true, nil
}

// UpsertStoreGame inserts a game detected from a storefront launcher or links an existing match.
// Returns (game, created, error).
func (s *Store) UpsertStoreGame(source, title, execPath, workDir string) (Game, bool, error) {
	title = strings.TrimSpace(title)
	execPath = strings.TrimSpace(execPath)
	if execPath == "" {
		return Game{}, false, errors.New("caminho/URI de execução vazio")
	}
	if title == "" {
		title = filepath.Base(execPath)
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	normTitle := normalizeMatchTitle(title)
	lowerExec := strings.ToLower(execPath)
	for i := range s.games {
		if s.games[i].Removed {
			continue
		}
		if strings.ToLower(strings.TrimSpace(s.games[i].ExecutablePath)) == lowerExec ||
			(normTitle != "" && normalizeMatchTitle(s.games[i].Title) == normTitle) {
			if s.games[i].Source == "" {
				s.games[i].Source = source
			}
			if strings.TrimSpace(s.games[i].WorkingDir) == "" && strings.TrimSpace(workDir) != "" {
				s.games[i].WorkingDir = strings.TrimSpace(workDir)
			}
			if err := s.saveLocked(); err != nil {
				return Game{}, false, err
			}
			return s.games[i], false, nil
		}
	}

	if idx := s.findRemovedMatchLocked(0, execPath, "", title); idx >= 0 {
		g := &s.games[idx]
		g.Removed = false
		g.RemovedAt = ""
		g.ExecutablePath = execPath
		if strings.TrimSpace(workDir) != "" {
			g.WorkingDir = strings.TrimSpace(workDir)
		}
		if source != "" {
			g.Source = source
		}
		s.reconcileStatusesLocked(time.Now().UTC())
		if err := s.saveLocked(); err != nil {
			return Game{}, false, err
		}
		return *g, true, nil
	}

	g := Game{
		ID:             newID(),
		Title:          title,
		ExecutablePath: execPath,
		WorkingDir:     strings.TrimSpace(workDir),
		EmulateXInput:  true,
		Source:         source,
		CreatedAt:      time.Now().UTC().Format(time.RFC3339),
	}
	s.games = append(s.games, g)
	s.reconcileStatusesLocked(time.Now().UTC())
	if err := s.saveLocked(); err != nil {
		return Game{}, false, err
	}
	return s.games[len(s.games)-1], true, nil
}

// BatchUpdate applies status, tags, platform, XInput, or deletion across multiple games in a single write.
func (s *Store) BatchUpdate(input BatchUpdateInput) ([]Game, error) {
	if len(input.GameIDs) == 0 {
		return s.List(), nil
	}
	idSet := make(map[string]bool, len(input.GameIDs))
	for _, id := range input.GameIDs {
		if trimmed := strings.TrimSpace(id); trimmed != "" {
			idSet[trimmed] = true
		}
	}
	if len(idSet) == 0 {
		return s.List(), nil
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	if input.DeleteGames {
		now := time.Now().UTC().Format(time.RFC3339)
		for i := range s.games {
			if idSet[s.games[i].ID] {
				s.games[i].Removed = true
				s.games[i].RemovedAt = now
			}
		}
	} else {
		addTags := normalizeTags(input.AddTags)
		removeSet := map[string]bool{}
		for _, t := range input.RemoveTags {
			if k := strings.ToLower(strings.TrimSpace(t)); k != "" {
				removeSet[k] = true
			}
		}
		for i := range s.games {
			if !idSet[s.games[i].ID] {
				continue
			}
			if input.SetCompletionStatus != nil {
				newStatus := normalizeCompletionStatus(*input.SetCompletionStatus)
				s.games[i].CompletionStatus = newStatus
				s.games[i].CompletionStatusManual = (newStatus != "")
			}
			if input.SetEmulateXInput != nil {
				s.games[i].EmulateXInput = *input.SetEmulateXInput
				s.games[i].EmulateXInputManual = true
			}
			if input.SetPlatform != nil {
				s.games[i].Platform = strings.TrimSpace(*input.SetPlatform)
			}
			if len(addTags) > 0 || len(removeSet) > 0 {
				var next []string
				for _, existing := range s.games[i].Tags {
					if !removeSet[strings.ToLower(strings.TrimSpace(existing))] {
						next = append(next, existing)
					}
				}
				next = append(next, addTags...)
				s.games[i].Tags = normalizeTags(next)
			}
		}
	}

	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	out := make([]Game, 0, len(s.games))
	for _, g := range s.games {
		if !g.Removed {
			out = append(out, g)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Title) < strings.ToLower(out[j].Title)
	})
	return out, nil
}

// Delete soft-deletes a game from the visible library while preserving playtime and trophy history.
func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.games {
		if s.games[i].ID == id {
			s.games[i].Removed = true
			s.games[i].RemovedAt = time.Now().UTC().Format(time.RFC3339)
			return s.saveLocked()
		}
	}
	return errors.New("jogo não encontrado")
}

// MarkLaunched marks a game as launched now and moves it to "playing" (unless already completed/platinum).
func (s *Store) MarkLaunched(id string) error {
	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.games {
		if s.games[i].ID == id {
			s.games[i].LastPlayedAt = now.Format(time.RFC3339)
			if s.games[i].CompletionStatus != "completed" && s.games[i].CompletionStatus != "beaten_100" {
				s.games[i].CompletionStatus = "playing"
				s.games[i].CompletionStatusManual = false
			}
			s.reconcileStatusesLocked(now)
			return s.saveLocked()
		}
	}
	return nil
}

// RecordSession adds playtime, updates LastPlayedAt, and reconciles automatic completion statuses.
func (s *Store) RecordSession(id string, durationSeconds int64) error {
	if durationSeconds < 0 {
		durationSeconds = 0
	}
	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.games {
		if s.games[i].ID == id {
			s.games[i].PlayTimeSeconds += durationSeconds
			s.games[i].LastPlayedAt = now.Format(time.RFC3339)
			if s.games[i].CompletionStatus != "completed" && s.games[i].CompletionStatus != "beaten_100" {
				s.games[i].CompletionStatus = "playing"
				s.games[i].CompletionStatusManual = false
			}
			s.reconcileStatusesLocked(now)
			return s.saveLocked()
		}
	}
	return nil
}

var platinumKeywords = []string{
	"platin",
	"todos os troféus",
	"todos os trofeus",
	"todas as conquistas",
	"all achievements",
	"all trophies",
	"unlock all trophies",
	"unlock all achievements",
}

var storyCompletionKeywords = []string{
	"conclua a história",
	"conclua a historia",
	"complete a história",
	"complete a historia",
	"termine a história",
	"termine a historia",
	"finalizar a história",
	"finalizar a historia",
	"finalize a história",
	"finalize a historia",
	"modo história",
	"modo historia",
	"campanha principal",
	"conclua a campanha",
	"complete a campanha",
	"termine a campanha",
	"termine o jogo",
	"conclua o jogo",
	"complete o jogo",
	"zere o jogo",
	"zerar o jogo",
	"capítulo final",
	"capitulo final",
	"missão final",
	"missao final",
	"epílogo",
	"epilogo",
	"créditos finais",
	"creditos finais",
	"complete the story",
	"finish the story",
	"complete the main story",
	"finish the main story",
	"complete the campaign",
	"finish the campaign",
	"beat the game",
	"complete the game",
	"finish the game",
	"story complete",
	"campaign complete",
	"main quest complete",
	"final chapter",
	"final mission",
	"epilogue",
	"end credits",
}

func hasPlatinumAchievement(g Game) bool {
	if g.AchievementsTotal > 0 && g.AchievementsUnlocked >= g.AchievementsTotal {
		return true
	}
	for _, a := range g.Achievements {
		if !a.Unlocked {
			continue
		}
		hay := strings.ToLower(a.Name + " " + a.Description)
		for _, kw := range platinumKeywords {
			if strings.Contains(hay, kw) {
				return true
			}
		}
	}
	return false
}

func hasStoryCompletionAchievement(g Game) bool {
	for _, a := range g.Achievements {
		if !a.Unlocked {
			continue
		}
		hay := strings.ToLower(a.Name + " " + a.Description + " " + a.APIName)
		for _, kw := range storyCompletionKeywords {
			if strings.Contains(hay, kw) {
				return true
			}
		}
	}
	return false
}

// reconcileStatusesLocked automatically updates completion statuses based on trophies,
// elapsed time since last played, and backlog order. Caller must hold s.mu.
func (s *Store) reconcileStatusesLocked(now time.Time) bool {
	changed := false
	const pausedAfter = 252 * time.Hour     // 1.5 weeks (10.5 days)
	const droppedAfter = 30 * 24 * time.Hour // 1 month

	for i := range s.games {
		g := &s.games[i]
		if g.Removed {
			continue
		}
		prev := g.CompletionStatus
		if hasPlatinumAchievement(*g) {
			g.CompletionStatus = "beaten_100"
		} else if g.CompletionStatus != "completed" && !g.CompletionStatusManual && hasStoryCompletionAchievement(*g) {
			g.CompletionStatus = "completed"
		} else if !g.CompletionStatusManual && g.CompletionStatus != "completed" && g.CompletionStatus != "beaten_100" && strings.TrimSpace(g.LastPlayedAt) != "" {
			if lp, err := time.Parse(time.RFC3339, strings.TrimSpace(g.LastPlayedAt)); err == nil {
				elapsed := now.Sub(lp)
				if elapsed >= droppedAfter {
					g.CompletionStatus = "dropped"
				} else if elapsed >= pausedAfter {
					g.CompletionStatus = "on_hold"
				} else {
					g.CompletionStatus = "playing"
				}
			}
		}
		if g.CompletionStatus != prev {
			changed = true
		}
	}

	// Backlog rule: the last unstarted game added before the most recently active "playing" game.
	playingIdx := -1
	var bestLastPlayed time.Time
	var bestCreated time.Time
	for i := range s.games {
		g := &s.games[i]
		if g.Removed || g.CompletionStatus != "playing" {
			continue
		}
		lp, _ := time.Parse(time.RFC3339, strings.TrimSpace(g.LastPlayedAt))
		cr, _ := time.Parse(time.RFC3339, strings.TrimSpace(g.CreatedAt))
		if playingIdx < 0 || lp.After(bestLastPlayed) || (lp.Equal(bestLastPlayed) && cr.After(bestCreated)) {
			playingIdx = i
			bestLastPlayed = lp
			bestCreated = cr
		}
	}

	backlogIdx := -1
	if playingIdx >= 0 && !bestCreated.IsZero() {
		var latestBeforePlaying time.Time
		for i := range s.games {
			g := &s.games[i]
			if g.Removed || strings.TrimSpace(g.LastPlayedAt) != "" || g.PlayTimeSeconds > 0 || g.CompletionStatusManual {
				continue
			}
			if g.CompletionStatus != "" && g.CompletionStatus != "backlog" {
				continue
			}
			cr, err := time.Parse(time.RFC3339, strings.TrimSpace(g.CreatedAt))
			if err != nil || !cr.Before(bestCreated) {
				continue
			}
			if backlogIdx < 0 || cr.After(latestBeforePlaying) {
				backlogIdx = i
				latestBeforePlaying = cr
			}
		}
	}

	for i := range s.games {
		g := &s.games[i]
		if g.Removed || strings.TrimSpace(g.LastPlayedAt) != "" || g.PlayTimeSeconds > 0 || g.CompletionStatusManual {
			continue
		}
		if g.CompletionStatus != "" && g.CompletionStatus != "backlog" {
			continue
		}
		want := ""
		if i == backlogIdx {
			want = "backlog"
		}
		if g.CompletionStatus != want {
			g.CompletionStatus = want
			changed = true
		}
	}

	return changed
}

func isStoreOrURIGame(g Game) bool {
	if strings.TrimSpace(g.Source) != "" {
		return true
	}
	exec := strings.TrimSpace(g.ExecutablePath)
	return strings.Contains(exec, "://") || strings.HasPrefix(strings.ToLower(exec), "shell:")
}

func (s *Store) reconcileEmulateXInputLocked() bool {
	changed := false
	for i := range s.games {
		g := &s.games[i]
		if !g.EmulateXInput && !g.EmulateXInputManual && isStoreOrURIGame(*g) {
			g.EmulateXInput = true
			changed = true
		}
	}
	return changed
}

// NeedsHashedSteamCover reports whether a stored Steam cover URL is empty, unhashed, or portrait-only.
func NeedsHashedSteamCover(u string) bool {
	return needsHashedSteamCover(u)
}

func needsHashedSteamCover(u string) bool {
	s := strings.TrimSpace(u)
	return s == "" ||
		strings.Contains(s, "cdn.cloudflare.steamstatic.com") ||
		strings.Contains(s, "library_600x900") ||
		strings.Contains(s, "library_capsule")
}

func newID() string {
	b := make([]byte, 8)
	if _, err := rand.Read(b); err != nil {
		return time.Now().Format("20060102150405.000000")
	}
	return hex.EncodeToString(b)
}
