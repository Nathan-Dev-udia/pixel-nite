package launcher

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/emulators"
	"pixelnite/internal/inputbridge"
	"pixelnite/internal/library"
	"pixelnite/internal/metadata"
	"pixelnite/internal/plugins"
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
	emulators *emulators.Store
	plugins   *plugins.Manager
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

// SetEmulators attaches the emulator profile store used to resolve ROM launch commands.
func (m *Manager) SetEmulators(s *emulators.Store) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.emulators = s
}

// SetPlugins attaches the plugins/scripts manager for before/after game hooks.
func (m *Manager) SetPlugins(p *plugins.Manager) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.plugins = p
}

// Launch starts a game using its default launch configuration.
func (m *Manager) Launch(gameID string) error {
	return m.LaunchWithOption(gameID, "")
}

// LaunchWithOption starts a game using an optional alternate LaunchOption ID, emulator profile, and pre/post hooks.
func (m *Manager) LaunchWithOption(gameID, optionID string) error {
	game, err := m.store.Get(gameID)
	if err != nil {
		return err
	}

	execPath := strings.TrimSpace(game.ExecutablePath)
	rawArgs := strings.TrimSpace(game.Args)
	workDir := strings.TrimSpace(game.WorkingDir)

	m.mu.Lock()
	emuStore := m.emulators
	plugMgr := m.plugins
	m.mu.Unlock()

	optID := strings.TrimSpace(optionID)
	if optID != "" {
		for _, opt := range game.LaunchOptions {
			if opt.ID == optID {
				if strings.TrimSpace(opt.ExecutablePath) != "" {
					execPath = strings.TrimSpace(opt.ExecutablePath)
				}
				rawArgs = strings.TrimSpace(opt.Args)
				if strings.TrimSpace(opt.WorkingDir) != "" {
					workDir = strings.TrimSpace(opt.WorkingDir)
				}
				break
			}
		}
	} else if game.EmulatorID != "" && game.RomPath != "" && emuStore != nil {
		if prof, pErr := emuStore.Get(game.EmulatorID); pErr == nil {
			if strings.TrimSpace(prof.ExecutablePath) != "" {
				execPath = strings.TrimSpace(prof.ExecutablePath)
			}
			rawArgs = emulators.BuildLaunchArgs(prof.ArgsTemplate, game.RomPath)
			if workDir == "" && execPath != "" {
				workDir = filepath.Dir(execPath)
			}
		}
	}

	if workDir == "" && execPath != "" && !strings.Contains(execPath, "://") && !strings.HasPrefix(strings.ToLower(execPath), "shell:") {
		workDir = filepath.Dir(execPath)
	}

	hookCtx := plugins.HookContext{
		GameID:         game.ID,
		GameTitle:      game.Title,
		ExecutablePath: execPath,
		WorkingDir:     workDir,
		Platform:       game.Platform,
	}

	lowerExec := strings.ToLower(execPath)
	if strings.HasPrefix(lowerExec, "shell:") {
		if plugMgr != nil {
			plugMgr.RunHook("before_launch", hookCtx, game.PreLaunchScript)
		}
		if err := exec.Command("explorer.exe", execPath).Start(); err != nil {
			return err
		}
		_ = m.store.RecordSession(game.ID, 0)
		return nil
	}
	if strings.HasPrefix(lowerExec, "steam://") ||
		strings.HasPrefix(lowerExec, "com.epicgames.launcher://") ||
		strings.HasPrefix(lowerExec, "uplay://") ||
		strings.HasPrefix(lowerExec, "origin2://") ||
		strings.HasPrefix(lowerExec, "goggalaxy://") {
		if plugMgr != nil {
			plugMgr.RunHook("before_launch", hookCtx, game.PreLaunchScript)
		}
		if err := exec.Command("rundll32", "url.dll,FileProtocolHandler", execPath).Start(); err != nil {
			return err
		}
		_ = m.store.RecordSession(game.ID, 0)
		return nil
	}

	if _, err := os.Stat(execPath); err != nil {
		return errors.New("executável não encontrado: " + execPath)
	}

	m.mu.Lock()
	if _, exists := m.running[game.ID]; exists {
		m.mu.Unlock()
		return errors.New("este jogo já está em execução")
	}
	m.mu.Unlock()

	if plugMgr != nil {
		plugMgr.RunHook("before_launch", hookCtx, game.PreLaunchScript)
	}

	args := splitArgs(rawArgs)
	cmd := exec.Command(execPath, args...)
	cmd.Dir = workDir

	if err := cmd.Start(); err != nil {
		return err
	}

	m.mu.Lock()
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

		if plugMgr != nil {
			exitCtx := hookCtx
			exitCtx.DurationSeconds = duration
			plugMgr.RunHook("after_exit", exitCtx, game.PostExitScript)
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

// ActiveGamePID returns the OS process ID of a currently running launched game, or 0 if none.
func (m *Manager) ActiveGamePID() uint32 {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, cmd := range m.running {
		if cmd != nil && cmd.Process != nil && cmd.Process.Pid > 0 {
			return uint32(cmd.Process.Pid)
		}
	}
	return 0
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
