package launcher

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/inputbridge"
	"pixelnite/internal/library"
	"pixelnite/internal/metadata"
)

// StateEvent is emitted when a launched game starts or exits.
type StateEvent struct {
	GameID          string `json:"gameId"`
	Running         bool   `json:"running"`
	StartedAtUnixMs int64  `json:"startedAtUnixMs,omitempty"`
	Error           string `json:"error,omitempty"`
}

// Manager launches external executables and tracks running game sessions.
type Manager struct {
	mu        sync.Mutex
	store     *library.Store
	bridge    *inputbridge.Manager
	running   map[string]*exec.Cmd
	startedAt map[string]time.Time
	onState   func(StateEvent)
}

// NewManager creates a launcher manager.
func NewManager(store *library.Store, bridge *inputbridge.Manager, onState func(StateEvent)) *Manager {
	return &Manager{
		store:     store,
		bridge:    bridge,
		running:   make(map[string]*exec.Cmd),
		startedAt: make(map[string]time.Time),
		onState:   onState,
	}
}

// Launch starts a game executable and optionally activates controller emulation.
func (m *Manager) Launch(gameID string) error {
	game, err := m.store.Get(gameID)
	if err != nil {
		return err
	}

	if _, err := os.Stat(game.ExecutablePath); err != nil {
		return errors.New("executável não encontrado: " + game.ExecutablePath)
	}

	m.mu.Lock()
	if _, exists := m.running[game.ID]; exists {
		m.mu.Unlock()
		return errors.New("este jogo já está em execução")
	}

	workDir := strings.TrimSpace(game.WorkingDir)
	if workDir == "" {
		workDir = filepath.Dir(game.ExecutablePath)
	}

	args := splitArgs(game.Args)
	cmd := exec.Command(game.ExecutablePath, args...)
	cmd.Dir = workDir

	if err := cmd.Start(); err != nil {
		m.mu.Unlock()
		return err
	}

	startTime := time.Now()
	m.running[game.ID] = cmd
	m.startedAt[game.ID] = startTime
	m.mu.Unlock()

	if game.EmulateXInput && m.bridge != nil {
		m.bridge.StartForGame(game.ID)
	}

	if m.onState != nil {
		m.onState(StateEvent{
			GameID:          game.ID,
			Running:         true,
			StartedAtUnixMs: startTime.UnixMilli(),
		})
	}

	go func() {
		waitErr := cmd.Wait()
		duration := int64(time.Since(startTime).Seconds())

		m.mu.Lock()
		delete(m.running, game.ID)
		delete(m.startedAt, game.ID)
		m.mu.Unlock()

		if game.EmulateXInput && m.bridge != nil {
			m.bridge.Stop(game.ID)
		}

		_ = m.store.RecordSession(game.ID, duration)

		if latest, gErr := m.store.Get(game.ID); gErr == nil && latest.SteamAppID > 0 {
			unlockedIDs, unlocked := metadata.LoadLocalUnlockedAchievementIDs(latest.SteamAppID)
			_, _ = m.store.UpdateUnlockedAchievements(game.ID, unlocked, unlockedIDs)
		}

		if m.onState != nil {
			evt := StateEvent{GameID: game.ID, Running: false}
			if waitErr != nil {
				evt.Error = waitErr.Error()
			}
			m.onState(evt)
		}
	}()

	return nil
}

// Stop terminates a running game process.
func (m *Manager) Stop(gameID string) error {
	m.mu.Lock()
	cmd, exists := m.running[gameID]
	m.mu.Unlock()
	if !exists || cmd.Process == nil {
		return errors.New("o jogo não está em execução")
	}
	return cmd.Process.Kill()
}

// RunningIDs returns the IDs of all currently running games.
func (m *Manager) RunningIDs() []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	ids := make([]string, 0, len(m.running))
	for id := range m.running {
		ids = append(ids, id)
	}
	return ids
}

// RunningSessions returns gameId -> session start timestamp (Unix ms).
func (m *Manager) RunningSessions() map[string]int64 {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make(map[string]int64, len(m.startedAt))
	for id, ts := range m.startedAt {
		out[id] = ts.UnixMilli()
	}
	return out
}

func splitArgs(raw string) []string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	var args []string
	var current strings.Builder
	inQuotes := false
	for _, r := range raw {
		switch r {
		case '"':
			inQuotes = !inQuotes
		case ' ', '\t':
			if inQuotes {
				current.WriteRune(r)
			} else if current.Len() > 0 {
				args = append(args, current.String())
				current.Reset()
			}
		default:
			current.WriteRune(r)
		}
	}
	if current.Len() > 0 {
		args = append(args, current.String())
	}
	return args
}
