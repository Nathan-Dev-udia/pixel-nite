package launcher

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/emulators"
	"pixelnite/internal/inputbridge"
	"pixelnite/internal/library"
	"pixelnite/internal/metadata"
	"pixelnite/internal/plugins"
	"pixelnite/internal/steam"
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

type runningSession struct {
	cmd        *exec.Cmd
	startedAt  time.Time
	trackedPID uint32
	cancel     func()
}

type uriProbe struct {
	pollInterval            time.Duration
	startupTimeout          time.Duration
	exitGraceTicks          int
	bootstrapperWaitTimeout time.Duration
	directExitGraceTicks    int
	isSteamAppActive        func(appID int) (running bool, updating bool)
	findProcessInDir        func(dir string) uint32
	isProcessAlive          func(pid uint32) bool
	findGameWindowByHint    func(title, execPath, workDir string) uintptr
	getWindowPID            func(hwnd uintptr) uint32
}

func defaultURIProbe() uriProbe {
	return uriProbe{
		pollInterval:            1 * time.Second,
		startupTimeout:          180 * time.Second,
		exitGraceTicks:          8,
		bootstrapperWaitTimeout: 12 * time.Second,
		directExitGraceTicks:    3,
		isSteamAppActive:        isSteamAppActive,
		findProcessInDir:        findProcessInDir,
		isProcessAlive:          isProcessAlive,
		findGameWindowByHint:    FindGameWindowByHint,
		getWindowPID:            GetWindowPID,
	}
}

// Manager launches external executables and tracks running game sessions.
type Manager struct {
	mu        sync.Mutex
	store     *library.Store
	bridge    *inputbridge.Manager
	emulators *emulators.Store
	plugins   *plugins.Manager
	sessions  map[string]*runningSession
	probe     uriProbe
	onState   func(StateEvent)
	onTrophy  func(TrophyUnlockedEvent)
}

// NewManager creates a launcher manager.
func NewManager(store *library.Store, bridge *inputbridge.Manager, onState func(StateEvent)) *Manager {
	return &Manager{
		store:    store,
		bridge:   bridge,
		sessions: make(map[string]*runningSession),
		probe:    defaultURIProbe(),
		onState:  onState,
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

func isURILaunch(execPath string) bool {
	lower := strings.ToLower(strings.TrimSpace(execPath))
	return strings.HasPrefix(lower, "shell:") ||
		strings.HasPrefix(lower, "steam://") ||
		strings.HasPrefix(lower, "com.epicgames.launcher://") ||
		strings.HasPrefix(lower, "uplay://") ||
		strings.HasPrefix(lower, "origin2://") ||
		strings.HasPrefix(lower, "goggalaxy://")
}

func parseSteamAppIDFromURI(execPath string) int {
	lower := strings.ToLower(strings.TrimSpace(execPath))
	for _, prefix := range []string{"steam://rungameid/", "steam://run/"} {
		if !strings.HasPrefix(lower, prefix) {
			continue
		}
		rest := lower[len(prefix):]
		for i := 0; i < len(rest); i++ {
			if rest[i] < '0' || rest[i] > '9' {
				rest = rest[:i]
				break
			}
		}
		if id, err := strconv.Atoi(rest); err == nil && id > 0 {
			return id
		}
	}
	return 0
}

func resolveURIInstallDir(steamAppID int, workDir string) string {
	if steamAppID > 0 {
		if steamPath := steam.FindSteamPath(); steamPath != "" {
			apps := steam.ScanInstalledApps(steamPath)
			if app, ok := apps[steamAppID]; ok && app.LibraryDir != "" && app.InstallDir != "" {
				dir := filepath.Join(app.LibraryDir, "steamapps", "common", app.InstallDir)
				if info, err := os.Stat(dir); err == nil && info.IsDir() {
					return dir
				}
			}
		}
	}
	if wd := strings.TrimSpace(workDir); wd != "" && !strings.Contains(wd, "://") {
		if info, err := os.Stat(wd); err == nil && info.IsDir() {
			return wd
		}
	}
	return ""
}

func (m *Manager) loadKnownTrophies(game library.Game, steamAppID int) map[string]bool {
	known := map[string]bool{}
	if steamAppID <= 0 {
		return known
	}
	for _, a := range game.Achievements {
		if a.Unlocked {
			if k := strings.ToLower(strings.TrimSpace(a.APIName)); k != "" {
				known[k] = true
			}
		}
	}
	if curIDs, _ := metadata.LoadLocalUnlockedAchievementIDs(steamAppID); len(curIDs) > 0 {
		for k, ok := range curIDs {
			if ok {
				known[k] = true
			}
		}
	}
	return known
}

func (m *Manager) startTrophyPoller(gameID string, steamAppID int, known map[string]bool) chan struct{} {
	stopCh := make(chan struct{})
	if steamAppID > 0 {
		go func(gid string, appID int) {
			ticker := time.NewTicker(3 * time.Second)
			defer ticker.Stop()
			for {
				select {
				case <-stopCh:
					return
				case <-ticker.C:
					m.checkAndEmitNewTrophies(gid, appID, known)
				}
			}
		}(gameID, steamAppID)
	}
	return stopCh
}

func (m *Manager) finishSession(game library.Game, duration int64, knownTrophies map[string]bool, plugMgr *plugins.Manager, hookCtx plugins.HookContext, waitErr error) {
	m.mu.Lock()
	delete(m.sessions, game.ID)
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
}

func (m *Manager) waitForDirectGameDescendants(sess *runningSession, gameDir string, elapsed time.Duration, cancelCh <-chan struct{}) bool {
	if strings.TrimSpace(gameDir) == "" {
		return false
	}

	m.mu.Lock()
	probe := m.probe
	m.mu.Unlock()

	if probe.findProcessInDir == nil {
		return false
	}
	if probe.pollInterval <= 0 {
		probe.pollInterval = 1 * time.Second
	}
	if probe.bootstrapperWaitTimeout <= 0 {
		probe.bootstrapperWaitTimeout = 12 * time.Second
	}
	if probe.directExitGraceTicks <= 0 {
		probe.directExitGraceTicks = 3
	}

	dirPID := probe.findProcessInDir(gameDir)
	if dirPID == 0 && elapsed < 15*time.Second {
		ticker := time.NewTicker(probe.pollInterval)
		defer ticker.Stop()
		deadline := time.Now().Add(probe.bootstrapperWaitTimeout)
		for dirPID == 0 {
			select {
			case <-cancelCh:
				return false
			case now := <-ticker.C:
				dirPID = probe.findProcessInDir(gameDir)
				if dirPID != 0 {
					break
				}
				if !now.Before(deadline) {
					return false
				}
			}
		}
	}
	if dirPID == 0 {
		return false
	}

	m.mu.Lock()
	sess.trackedPID = dirPID
	m.mu.Unlock()

	ticker := time.NewTicker(probe.pollInterval)
	defer ticker.Stop()
	inactiveTicks := 0
	for {
		select {
		case <-cancelCh:
			return true
		case <-ticker.C:
			pid := probe.findProcessInDir(gameDir)
			if pid != 0 {
				inactiveTicks = 0
				m.mu.Lock()
				sess.trackedPID = pid
				m.mu.Unlock()
				continue
			}
			inactiveTicks++
			if inactiveTicks >= probe.directExitGraceTicks {
				return true
			}
		}
	}
}

func (m *Manager) watchURISession(
	game library.Game,
	sess *runningSession,
	steamAppID int,
	installDir string,
	workDir string,
	cancelCh <-chan struct{},
	stopTrophyPoll chan struct{},
	knownTrophies map[string]bool,
	plugMgr *plugins.Manager,
	hookCtx plugins.HookContext,
) {
	m.mu.Lock()
	probe := m.probe
	m.mu.Unlock()

	if probe.pollInterval <= 0 {
		probe.pollInterval = 1 * time.Second
	}
	if probe.startupTimeout <= 0 {
		probe.startupTimeout = 180 * time.Second
	}
	if probe.exitGraceTicks <= 0 {
		probe.exitGraceTicks = 8
	}

	ticker := time.NewTicker(probe.pollInterval)
	defer ticker.Stop()

	deadline := time.Now().Add(probe.startupTimeout)
	seenActive := false
	inactiveTicks := 0

	for {
		select {
		case <-cancelCh:
			close(stopTrophyPoll)
			duration := int64(0)
			if seenActive {
				duration = int64(time.Since(sess.startedAt).Seconds())
			}
			m.finishSession(game, duration, knownTrophies, plugMgr, hookCtx, nil)
			return
		case now := <-ticker.C:
			steamRunning, steamUpdating := false, false
			if steamAppID > 0 && probe.isSteamAppActive != nil {
				steamRunning, steamUpdating = probe.isSteamAppActive(steamAppID)
			}

			var dirPID uint32
			if installDir != "" && probe.findProcessInDir != nil {
				dirPID = probe.findProcessInDir(installDir)
			}

			var hintPID uint32
			if steamAppID == 0 && installDir == "" && probe.findGameWindowByHint != nil && probe.getWindowPID != nil {
				if hwnd := probe.findGameWindowByHint(game.Title, "", workDir); hwnd != 0 {
					hintPID = probe.getWindowPID(hwnd)
				}
			}

			if !seenActive {
				if steamUpdating {
					deadline = now.Add(probe.startupTimeout)
					continue
				}
				if steamRunning || dirPID != 0 || hintPID != 0 {
					seenActive = true
					inactiveTicks = 0
					if pid := dirPID; pid != 0 {
						m.mu.Lock()
						sess.trackedPID = pid
						m.mu.Unlock()
					} else if hintPID != 0 {
						m.mu.Lock()
						sess.trackedPID = hintPID
						m.mu.Unlock()
					}
					continue
				}
				if !now.Before(deadline) {
					close(stopTrophyPoll)
					m.finishSession(game, 0, knownTrophies, plugMgr, hookCtx, nil)
					return
				}
				continue
			}

			// Phase 2: session is active; keep alive while Steam, installDir process, or tracked PID is alive.
			if dirPID != 0 {
				m.mu.Lock()
				sess.trackedPID = dirPID
				m.mu.Unlock()
			}

			m.mu.Lock()
			trackedPID := sess.trackedPID
			m.mu.Unlock()

			pidAlive := false
			if installDir == "" && trackedPID != 0 && probe.isProcessAlive != nil {
				pidAlive = probe.isProcessAlive(trackedPID)
			}

			if steamRunning || steamUpdating || dirPID != 0 || pidAlive {
				inactiveTicks = 0
				continue
			}

			inactiveTicks++
			if inactiveTicks >= probe.exitGraceTicks {
				close(stopTrophyPoll)
				duration := int64(time.Since(sess.startedAt).Seconds())
				m.finishSession(game, duration, knownTrophies, plugMgr, hookCtx, nil)
				return
			}
		}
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

	if isURILaunch(execPath) {
		m.mu.Lock()
		if _, exists := m.sessions[game.ID]; exists {
			m.mu.Unlock()
			return errors.New("este jogo já está em execução")
		}
		m.mu.Unlock()

		if plugMgr != nil {
			plugMgr.RunHook("before_launch", hookCtx, game.PreLaunchScript)
		}

		if strings.HasPrefix(strings.ToLower(execPath), "shell:") {
			if err := exec.Command("explorer.exe", execPath).Start(); err != nil {
				return err
			}
		} else {
			if err := exec.Command("rundll32", "url.dll,FileProtocolHandler", execPath).Start(); err != nil {
				return err
			}
		}

		_ = m.store.MarkLaunched(game.ID)

		steamAppID := game.SteamAppID
		if steamAppID <= 0 {
			steamAppID = parseSteamAppIDFromURI(execPath)
		}
		installDir := resolveURIInstallDir(steamAppID, workDir)

		cancelCh := make(chan struct{})
		var cancelOnce sync.Once
		cancelFn := func() {
			cancelOnce.Do(func() {
				close(cancelCh)
			})
		}

		startTime := time.Now()
		sess := &runningSession{
			startedAt: startTime,
			cancel:    cancelFn,
		}

		m.mu.Lock()
		m.sessions[game.ID] = sess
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

		knownTrophies := m.loadKnownTrophies(game, steamAppID)
		stopTrophyPoll := m.startTrophyPoller(game.ID, steamAppID, knownTrophies)

		go m.watchURISession(
			game,
			sess,
			steamAppID,
			installDir,
			workDir,
			cancelCh,
			stopTrophyPoll,
			knownTrophies,
			plugMgr,
			hookCtx,
		)
		return nil
	}

	if _, err := os.Stat(execPath); err != nil {
		return errors.New("executável não encontrado: " + execPath)
	}

	m.mu.Lock()
	if _, exists := m.sessions[game.ID]; exists {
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

	cancelCh := make(chan struct{})
	var cancelOnce sync.Once
	cancelFn := func() {
		cancelOnce.Do(func() {
			close(cancelCh)
		})
	}

	startTime := time.Now()
	sess := &runningSession{
		cmd:       cmd,
		startedAt: startTime,
		cancel:    cancelFn,
	}

	m.mu.Lock()
	m.sessions[game.ID] = sess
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

	knownTrophies := m.loadKnownTrophies(game, game.SteamAppID)
	stopTrophyPoll := m.startTrophyPoller(game.ID, game.SteamAppID, knownTrophies)

	go func() {
		waitErr := cmd.Wait()
		if m.waitForDirectGameDescendants(sess, filepath.Dir(execPath), time.Since(startTime), cancelCh) {
			waitErr = nil
		}
		close(stopTrophyPoll)
		duration := int64(time.Since(startTime).Seconds())
		m.finishSession(game, duration, knownTrophies, plugMgr, hookCtx, waitErr)
	}()

	return nil
}

// Stop terminates a running game process or cancels a tracked URI game session.
func (m *Manager) Stop(gameID string) error {
	m.mu.Lock()
	sess, exists := m.sessions[gameID]
	if !exists {
		m.mu.Unlock()
		return errors.New("o jogo não está em execução")
	}
	cmd := sess.cmd
	trackedPID := sess.trackedPID
	cancel := sess.cancel
	m.mu.Unlock()

	if cmd != nil && cmd.Process != nil {
		killErr := cmd.Process.Kill()
		if trackedPID == 0 {
			if cancel != nil {
				cancel()
			}
			return killErr
		}
		var stopErr error
		if hwnd := FindMainWindowByPIDTree(trackedPID); hwnd != 0 {
			stopErr = CloseWindowProcess(hwnd)
		} else {
			stopErr = terminateProcessByPID(trackedPID)
		}
		if cancel != nil {
			cancel()
		}
		if stopErr != nil {
			return stopErr
		}
		return killErr
	}

	var stopErr error
	if trackedPID != 0 {
		if hwnd := FindMainWindowByPIDTree(trackedPID); hwnd != 0 {
			stopErr = CloseWindowProcess(hwnd)
		} else {
			stopErr = terminateProcessByPID(trackedPID)
		}
	}
	if cancel != nil {
		cancel()
	}
	return stopErr
}

// RunningIDs returns the IDs of all currently running games.
func (m *Manager) RunningIDs() []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	ids := make([]string, 0, len(m.sessions))
	for id := range m.sessions {
		ids = append(ids, id)
	}
	return ids
}

// RunningSessions returns gameId -> session start timestamp (Unix ms).
func (m *Manager) RunningSessions() map[string]int64 {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make(map[string]int64, len(m.sessions))
	for id, sess := range m.sessions {
		out[id] = sess.startedAt.UnixMilli()
	}
	return out
}

// ActiveGamePID returns the OS process ID of a currently running launched game, or 0 if none.
func (m *Manager) ActiveGamePID() uint32 {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, sess := range m.sessions {
		if sess.trackedPID > 0 {
			return sess.trackedPID
		}
		if sess.cmd != nil && sess.cmd.Process != nil && sess.cmd.Process.Pid > 0 {
			return uint32(sess.cmd.Process.Pid)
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
