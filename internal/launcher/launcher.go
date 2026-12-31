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

// TrophyUnlockedEvent is emitted when a game unlocks a new achievement/trophy locally during gameplay.
type TrophyUnlockedEvent struct {
	GameID        string `json:"gameId"`
	GameTitle     string `json:"gameTitle"`
	APIName       string `json:"apiName"`
	Name          string `json:"name"`
	Description   string `json:"description,omitempty"`
	IconURL       string `json:"iconUrl,omitempty"`
	Tier          string `json:"tier"`
	UnlockedCount int    `json:"unlockedCount"`
	TotalCount    int    `json:"totalCount"`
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
	onTrophy  func(TrophyUnlockedEvent)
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

// SetOnTrophy registers a callback fired whenever a newly unlocked trophy is detected.
func (m *Manager) SetOnTrophy(fn func(TrophyUnlockedEvent)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.onTrophy = fn
}

func inferTrophyTier(idx, total int) string {
	if total <= 0 {
		return "bronze"
	}
	if idx == 0 && total >= 5 {
		return "gold"
	}
	if idx < total/3 {
		return "silver"
	}
	return "bronze"
}

func (m *Manager) checkAndEmitNewTrophies(gameID string, appID int, known map[string]bool) {
	unlockedIDs, unlockedCount := metadata.LoadLocalUnlockedAchievementIDs(appID)
	if len(unlockedIDs) == 0 {
		return
	}
	var newKeys []string
	for k, ok := range unlockedIDs {
		if ok && !known[k] {
			known[k] = true
			newKeys = append(newKeys, k)
		}
	}
	if len(newKeys) == 0 {
		return
	}
	_, _ = m.store.UpdateUnlockedAchievements(gameID, unlockedCount, unlockedIDs)

	m.mu.Lock()
	cb := m.onTrophy
	m.mu.Unlock()
	if cb == nil {
		return
	}
	latest, err := m.store.Get(gameID)
	if err != nil {
		return
	}
	totalCount := latest.AchievementsTotal
	if len(latest.Achievements) > totalCount {
		totalCount = len(latest.Achievements)
	}
	for _, key := range newKeys {
		evt := TrophyUnlockedEvent{
			GameID:        latest.ID,
			GameTitle:     latest.Title,
			APIName:       key,
			Name:          key,
			Tier:          "bronze",
			UnlockedCount: unlockedCount,
			TotalCount:    totalCount,
		}
		for idx, a := range latest.Achievements {
			if strings.ToLower(strings.TrimSpace(a.APIName)) == key {
				if strings.TrimSpace(a.Name) != "" {
					evt.Name = strings.TrimSpace(a.Name)
				}
				evt.Description = strings.TrimSpace(a.Description)
				evt.IconURL = strings.TrimSpace(a.IconURL)
				evt.Tier = inferTrophyTier(idx, len(latest.Achievements))
				break
			}
		}
		cb(evt)
	}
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

	_ = m.store.MarkLaunched(game.ID)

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

	knownTrophies := map[string]bool{}
	if game.SteamAppID > 0 {
		for _, a := range game.Achievements {
			if a.Unlocked {
				if k := strings.ToLower(strings.TrimSpace(a.APIName)); k != "" {
					knownTrophies[k] = true
				}
			}
		}
		if curIDs, _ := metadata.LoadLocalUnlockedAchievementIDs(game.SteamAppID); len(curIDs) > 0 {
			for k, ok := range curIDs {
				if ok {
					knownTrophies[k] = true
				}
			}
		}
	}

	stopTrophyPoll := make(chan struct{})
	if game.SteamAppID > 0 {
		go func(gid string, appID int) {
			ticker := time.NewTicker(3 * time.Second)
			defer ticker.Stop()
			for {
				select {
				case <-stopTrophyPoll:
					return
				case <-ticker.C:
					m.checkAndEmitNewTrophies(gid, appID, knownTrophies)
				}
			}
		}(game.ID, game.SteamAppID)
	}

	go func() {
		waitErr := cmd.Wait()
		close(stopTrophyPoll)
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
			m.checkAndEmitNewTrophies(game.ID, latest.SteamAppID, knownTrophies)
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
