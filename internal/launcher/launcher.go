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
)

// StateEvent is emitted when a launched game starts or exits.
type StateEvent struct {
	GameID  string `json:"gameId"`
	Running bool   `json:"running"`
	Error   string `json:"error,omitempty"`
}

// Manager launches external executables and tracks running game sessions.
type Manager struct {
	mu      sync.Mutex
	store   *library.Store
	bridge  *inputbridge.Manager
	running map[string]*exec.Cmd
	onState func(StateEvent)
}

// NewManager creates a launcher manager.
func NewManager(store *library.Store, bridge *inputbridge.Manager, onState func(StateEvent)) *Manager {
	return &Manager{
		store:   store,
		bridge:  bridge,
		running: make(map[string]*exec.Cmd),
		onState: onState,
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

	startedAt := time.Now()
	m.running[game.ID] = cmd
	m.mu.Unlock()

	if game.EmulateXInput && m.bridge != nil {
		m.bridge.StartForGame(game.ID)
	}

	if m.onState != nil {
		m.onState(StateEvent{GameID: game.ID, Running: true})
	}

	go func() {
		waitErr := cmd.Wait()
		duration := int64(time.Since(startedAt).Seconds())

		m.mu.Lock()
		delete(m.running, game.ID)
		m.mu.Unlock()

		if game.EmulateXInput && m.bridge != nil {
			m.bridge.Stop(game.ID)
		}

		_ = m.store.RecordSession(game.ID, duration)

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
