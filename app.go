package main

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"pixelnite/internal/captures"
	"pixelnite/internal/deals"
	"pixelnite/internal/emulators"
	"pixelnite/internal/inputbridge"
	"pixelnite/internal/launcher"
	"pixelnite/internal/library"
	"pixelnite/internal/media"
	"pixelnite/internal/metadata"
	"pixelnite/internal/ondapixel"
	"pixelnite/internal/plugins"
	"pixelnite/internal/scanner"
	"pixelnite/internal/settings"
	"pixelnite/internal/steam"
	"pixelnite/internal/stores"
	"pixelnite/internal/uninstaller"
	"pixelnite/internal/updater"
	"pixelnite/internal/winproc"
	"pixelnite/internal/wishlist"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// App struct exposes backend methods to the React frontend via Wails bindings.
type App struct {
	ctx             context.Context
	store           *library.Store
	settings        *settings.Store
	captures        *captures.Store
	wishlist        *wishlist.Store
	emulators       *emulators.Store
	plugins         *plugins.Manager
	media           *media.Manager
	ondapixel       *ondapixel.Store
	bridge          *inputbridge.Manager
	launcher        *launcher.Manager
	stopHotkey       func()
	steamAuthMu              sync.Mutex
	steamAuthCancel          context.CancelFunc
	windowMu                 sync.Mutex
	lastExternalHwnd         uintptr
	lastLaunchedTitle        string
	lastLaunchedExec         string
	lastLaunchedDir          string
	lastLaunchAt             time.Time
	wasFullscreenBeforeYield bool
	stopFocusWatch           context.CancelFunc
	stopSteamWatch           context.CancelFunc
	isDomReady               atomic.Bool
}

// NewApp creates a new App instance.
func NewApp() *App {
	store, err := library.NewStore()
	if err != nil {
		panic(fmt.Sprintf("falha ao inicializar biblioteca: %v", err))
	}
	settingsStore, err := settings.NewStore()
	if err != nil {
		panic(fmt.Sprintf("falha ao inicializar configurações: %v", err))
	}
	capturesStore, err := captures.NewStore()
	if err != nil {
		panic(fmt.Sprintf("falha ao inicializar capturas: %v", err))
	}
	wishlistStore, err := wishlist.NewStore()
	if err != nil {
		panic(fmt.Sprintf("falha ao inicializar lista de desejos: %v", err))
	}
	emulatorsStore, err := emulators.NewStore()
	if err != nil {
		panic(fmt.Sprintf("falha ao inicializar emuladores: %v", err))
	}
	pluginsMgr, err := plugins.NewManager()
	if err != nil {
		panic(fmt.Sprintf("falha ao inicializar plugins: %v", err))
	}

	app := &App{
		store:     store,
		settings:  settingsStore,
		captures:  capturesStore,
		wishlist:  wishlistStore,
		emulators: emulatorsStore,
		plugins:   pluginsMgr,
		ondapixel: ondapixel.NewStore(),
	}
	app.media = media.NewManager(func(st media.SessionState) {
		if app.ctx != nil {
			runtime.EventsEmit(app.ctx, "media:state", st)
		}
	})
	app.bridge = inputbridge.NewManager(
		func(st inputbridge.Status) {
			if app.ctx != nil {
				runtime.EventsEmit(app.ctx, "bridge:status", st)
			}
		},
		func(controllers []inputbridge.ControllerTelemetry) {
			if app.ctx != nil {
				runtime.EventsEmit(app.ctx, "controller:telemetry", controllers)
			}
		},
		func(evt inputbridge.HomeEvent) {
			if app.ctx == nil {
				return
			}
			app.bridge.SetMediaMode(false)
			if app.media != nil {
				app.media.SetControllerMode(false)
			}
			selfFocused := launcher.IsSelfForeground()
			if !selfFocused {
				if fg := launcher.GetForegroundWindowHandle(); fg != 0 && launcher.IsReturnableExternalWindow(fg) {
					app.windowMu.Lock()
					prevAlive := app.lastExternalHwnd != 0 && launcher.IsReturnableWindowAlive(app.lastExternalHwnd)
					if !launcher.IsNonGameAppWindow(fg) || !prevAlive {
						if !launcher.IsNonGameAppWindow(fg) {
							app.lastExternalHwnd = fg
						}
					}
					app.windowMu.Unlock()
				}
				app.restoreSelfWindow()
			}
			hasReturn := app.HasReturnableGame()
			runtime.EventsEmit(app.ctx, "controller:home", map[string]any{
				"kind":              evt.Kind,
				"source":            evt.Source,
				"wasInGame":         !selfFocused,
				"hasReturnableGame": hasReturn,
			})
		},
		func(navEvt inputbridge.NavEvent) {
			if app.ctx != nil && app.isDomReady.Load() && launcher.IsSelfForeground() {
				runtime.EventsEmit(app.ctx, "controller:nav", navEvt)
			}
		},
	)
	app.launcher = launcher.NewManager(store, app.bridge, func(evt launcher.StateEvent) {
		if app.ctx != nil {
			runtime.EventsEmit(app.ctx, "game:state", evt)
		}
		if !evt.Running && app.ctx != nil {
			app.windowMu.Lock()
			app.lastExternalHwnd = 0
			app.windowMu.Unlock()
			if app.launcher != nil && len(app.launcher.RunningIDs()) == 0 {
				app.restoreSelfWindow()
			}
		}
	})
	app.launcher.SetEmulators(emulatorsStore)
	app.launcher.SetPlugins(pluginsMgr)
	app.launcher.SetOnTrophy(func(evt launcher.TrophyUnlockedEvent) {
		if app.ctx == nil {
			return
		}
		runtime.EventsEmit(app.ctx, "library:updated", nil)
		cfg := app.settings.Get()
		if !cfg.TrophyNotificationsEnabled {
			return
		}
		runtime.EventsEmit(app.ctx, "trophy:unlocked", evt)
		if !launcher.IsSelfForeground() {
			launcher.ShowTrophyOverlay(cfg.Theme, evt.GameTitle, evt.Name, evt.Tier, evt.IconURL)
		}
	})
	app.bridge.ApplyControllerConfig(toBridgeControllerConfig(settingsStore.Get().Controller))
	app.bridge.StartBackgroundMonitor()
	return app
}

func (a *App) syncLocalSteamPlaytimes() bool {
	steamPath := steam.FindSteamPath()
	if steamPath == "" {
		return false
	}
	localPlaytimes := steam.ReadLocalPlaytimes(steamPath, a.settings.Get().Steam.SteamID)
	if len(localPlaytimes) == 0 {
		return false
	}
	updatedAny := false
	for _, g := range a.store.List() {
		if g.SteamAppID <= 0 {
			continue
		}
		lp, ok := localPlaytimes[g.SteamAppID]
		if !ok {
			continue
		}
		playSec := int64(lp.PlaytimeMinutes) * 60
		lastPlayedISO := ""
		if lp.LastPlayedUnix > 0 {
			lastPlayedISO = time.Unix(lp.LastPlayedUnix, 0).UTC().Format(time.RFC3339)
		}
		if playSec > g.PlayTimeSeconds || (lastPlayedISO != "" && lastPlayedISO > g.LastPlayedAt) {
			if _, _, err := a.store.UpsertSteamGame(library.SteamUpsertInput{
				SteamAppID:      g.SteamAppID,
				Title:           g.Title,
				PlayTimeSeconds: playSec,
				LastPlayedAt:    lastPlayedISO,
				CreateIfMissing: false,
			}); err == nil {
				updatedAny = true
			}
		}
	}
	return updatedAny
}

func toBridgeControllerConfig(c settings.ControllerSettings) inputbridge.ControllerConfig {
	return inputbridge.ControllerConfig{
		LightbarMode:       c.LightbarMode,
		LightbarColor:      c.LightbarColor,
		LeftStickDeadzone:  c.LeftStickDeadzone,
		RightStickDeadzone: c.RightStickDeadzone,
		TriggerDeadzone:    c.TriggerDeadzone,
		InvertLeftY:        c.InvertLeftY,
		InvertRightY:       c.InvertRightY,
		SwapFaceButtons:    c.SwapFaceButtons,
	}
}

// ShouldStartFullscreen returns whether the user configured Pixelnite to always open in fullscreen.
func (a *App) ShouldStartFullscreen() bool {
	return a.settings != nil && a.settings.Get().StartFullscreen
}

func (a *App) syncInstalledSteamGames() bool {
	if a.store == nil || a.settings == nil {
		return false
	}
	steamCfg := a.settings.Get().Steam
	if strings.TrimSpace(steamCfg.SteamID) == "" {
		return false
	}
	steamPath := steam.FindSteamPath()
	if steamPath == "" {
		return false
	}
	installedMap := steam.ScanInstalledApps(steamPath)
	if len(installedMap) == 0 {
		return false
	}

	newApps := make([]steam.InstalledApp, 0)
	newAppIDs := make([]int, 0)
	for _, inst := range installedMap {
		if a.store.HasSteamAppOrTitle(inst.AppID, inst.Name) {
			continue
		}
		newApps = append(newApps, inst)
		newAppIDs = append(newAppIDs, inst.AppID)
	}
	if len(newApps) == 0 {
		return false
	}

	localPlaytimes := steam.ReadLocalPlaytimes(steamPath, steamCfg.SteamID)
	batchArt := metadata.FetchSteamStoreAssetsBatch(newAppIDs)

	createdIDs := make([]string, 0, len(newApps))
	for _, instApp := range newApps {
		lp := localPlaytimes[instApp.AppID]
		playSec := int64(lp.PlaytimeMinutes) * 60
		lastUnix := instApp.LastPlayedUnix
		if lp.LastPlayedUnix > lastUnix {
			lastUnix = lp.LastPlayedUnix
		}
		lastPlayedISO := ""
		if lastUnix > 0 {
			lastPlayedISO = time.Unix(lastUnix, 0).UTC().Format(time.RFC3339)
		}

		coverURL, squareURL, portraitURL, heroURL := "", "", "", ""
		if art, ok := batchArt[instApp.AppID]; ok && (art.CoverURL != "" || art.HeroURL != "" || art.SquareCoverURL != "" || art.PortraitCoverURL != "") {
			coverURL = art.CoverURL
			squareURL = art.SquareCoverURL
			portraitURL = art.PortraitCoverURL
			heroURL = art.HeroURL
		} else {
			coverURL, heroURL = steam.FastArtworkURLs(instApp.AppID)
		}

		g, created, err := a.store.UpsertSteamGame(library.SteamUpsertInput{
			SteamAppID:       instApp.AppID,
			Title:            instApp.Name,
			PlayTimeSeconds:  playSec,
			LastPlayedAt:     lastPlayedISO,
			CoverURL:         coverURL,
			SquareCoverURL:   squareURL,
			PortraitCoverURL: portraitURL,
			HeroURL:          heroURL,
			CreateIfMissing:  true,
		})
		if err == nil && created {
			createdIDs = append(createdIDs, g.ID)
		}
	}

	if len(createdIDs) == 0 {
		return false
	}

	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "library:updated", nil)
	}

	go func(ids []string) {
		enrichedAny := false
		for _, id := range ids {
			if _, err := a.AutoFetchMetadata(id); err == nil {
				enrichedAny = true
			}
		}
		if enrichedAny && a.ctx != nil {
			runtime.EventsEmit(a.ctx, "library:updated", nil)
		}
	}(createdIDs)

	return true
}

func (a *App) runSteamInstallWatcher(ctx context.Context) {
	ticker := time.NewTicker(60 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			a.syncInstalledSteamGames()
		}
	}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	go func() {
		// Clean up any leftover *.old binaries left behind by a rename-aside update swap.
		if exe, err := os.Executable(); err == nil {
			exeDir := filepath.Dir(exe)
			if matches, gErr := filepath.Glob(filepath.Join(exeDir, "*.old")); gErr == nil {
				for _, m := range matches {
					_ = os.Remove(m)
				}
			}
		}
		changedInstalled := a.syncInstalledSteamGames()
		changedPlaytime := a.syncLocalSteamPlaytimes()
		changedArt := a.refreshStaleSteamArtwork()
		if (changedInstalled || changedPlaytime || changedArt) && a.ctx != nil {
			runtime.EventsEmit(a.ctx, "library:updated", nil)
		}
	}()
	if a.bridge != nil {
		a.bridge.StartBackgroundMonitor()
	}
	if a.stopFocusWatch == nil {
		watchCtx, watchCancel := context.WithCancel(context.Background())
		a.stopFocusWatch = watchCancel
		go a.runFocusWatcher(watchCtx)
	}
	if a.stopSteamWatch == nil {
		steamWatchCtx, steamWatchCancel := context.WithCancel(context.Background())
		a.stopSteamWatch = steamWatchCancel
		go a.runSteamInstallWatcher(steamWatchCtx)
	}
	if a.stopHotkey == nil {
		a.stopHotkey = captures.StartGlobalHotkey(func() {
			gameID := ""
			if a.launcher != nil {
				if ids := a.launcher.RunningIDs(); len(ids) > 0 {
					gameID = ids[0]
				}
			}
			capItem, err := a.CaptureScreen(gameID)
			if err == nil && a.ctx != nil {
				runtime.EventsEmit(a.ctx, "capture:created", capItem)
			}
		})
	}
}

func (a *App) refreshStaleSteamArtwork() bool {
	if a.store == nil {
		return false
	}
	games := a.store.List()
	staleIDs := make([]int, 0)
	staleGames := make([]library.Game, 0)
	for _, g := range games {
		if g.SteamAppID <= 0 {
			continue
		}
		if library.NeedsHashedSteamCover(g.CoverURL) ||
			strings.TrimSpace(g.HeroURL) == "" ||
			strings.Contains(g.HeroURL, "cdn.cloudflare.steamstatic.com") ||
			strings.TrimSpace(g.SquareCoverURL) == "" ||
			strings.TrimSpace(g.PortraitCoverURL) == "" {
			staleIDs = append(staleIDs, g.SteamAppID)
			staleGames = append(staleGames, g)
		}
	}
	if len(staleIDs) == 0 {
		return false
	}
	batchArt := metadata.FetchSteamStoreAssetsBatch(staleIDs)
	if len(batchArt) == 0 {
		return false
	}
	updatedAny := false
	for _, g := range staleGames {
		art, ok := batchArt[g.SteamAppID]
		if !ok || (art.CoverURL == "" && art.HeroURL == "" && art.SquareCoverURL == "" && art.PortraitCoverURL == "") {
			continue
		}
		if art.CoverURL == g.CoverURL &&
			art.HeroURL == g.HeroURL &&
			art.SquareCoverURL == g.SquareCoverURL &&
			art.PortraitCoverURL == g.PortraitCoverURL {
			continue
		}
		if _, _, err := a.store.UpsertSteamGame(library.SteamUpsertInput{
			SteamAppID:       g.SteamAppID,
			Title:            g.Title,
			CoverURL:         art.CoverURL,
			SquareCoverURL:   art.SquareCoverURL,
			PortraitCoverURL: art.PortraitCoverURL,
			HeroURL:          art.HeroURL,
			CreateIfMissing:  false,
		}); err == nil {
			updatedAny = true
		}
	}
	return updatedAny
}

func (a *App) domReady(ctx context.Context) {
	a.isDomReady.Store(true)
}

func (a *App) restoreSelfWindow() {
	if a.ctx == nil {
		return
	}
	a.windowMu.Lock()
	restoreFs := a.wasFullscreenBeforeYield || (a.settings != nil && a.settings.Get().StartFullscreen)
	a.wasFullscreenBeforeYield = false
	a.windowMu.Unlock()
	runtime.WindowUnminimise(a.ctx)
	runtime.WindowShow(a.ctx)
	launcher.BringSelfToForeground()
	if restoreFs && !runtime.WindowIsFullscreen(a.ctx) {
		runtime.WindowFullscreen(a.ctx)
	}
}

func (a *App) runFocusWatcher(ctx context.Context) {
	ticker := time.NewTicker(1 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			// Keep media controller mode strictly tied to the active media window foreground state.
			if a.media != nil {
				if mh := a.media.ActiveHwnd(); mh != 0 {
					if !launcher.IsReturnableWindowAlive(mh) {
						if a.bridge != nil {
							a.bridge.SetMediaMode(false)
						}
						a.media.ClearActive()
						if a.ctx != nil && (runtime.WindowIsMinimised(a.ctx) || !launcher.IsSelfForeground()) &&
							(a.launcher == nil || len(a.launcher.RunningIDs()) == 0) {
							a.restoreSelfWindow()
						}
					} else {
						fg := launcher.GetForegroundWindowHandle()
						isMediaFg := fg != 0 && (fg == mh || (launcher.GetWindowPID(fg) == launcher.GetWindowPID(mh) && !launcher.IsSelfForeground() && !launcher.IsShellOrSystemWindow(fg)))
						if a.bridge != nil {
							a.bridge.SetMediaMode(isMediaFg)
						}
						a.media.SetControllerMode(isMediaFg)
					}
				}
			}

			// Check if a previously tracked external game window closed (e.g. Steam/Epic URI launch).
			a.windowMu.Lock()
			prev := a.lastExternalHwnd
			a.windowMu.Unlock()
			if prev != 0 && !launcher.IsReturnableWindowAlive(prev) {
				a.windowMu.Lock()
				a.lastExternalHwnd = 0
				a.windowMu.Unlock()
				if a.ctx != nil && (runtime.WindowIsMinimised(a.ctx) || !launcher.IsSelfForeground()) &&
					(a.launcher == nil || len(a.launcher.RunningIDs()) == 0) {
					a.restoreSelfWindow()
				}
				continue
			}

			if launcher.IsSelfForeground() {
				continue
			}
			fg := launcher.GetForegroundWindowHandle()
			if fg == 0 || !launcher.IsReturnableExternalWindow(fg) || launcher.IsNonGameAppWindow(fg) {
				continue
			}
			var activePID uint32
			if a.launcher != nil {
				activePID = a.launcher.ActiveGamePID()
			}
			fgPID := launcher.GetWindowPID(fg)
			matchesRunning := activePID > 0 && launcher.IsPIDInTree(activePID, fgPID)
			isFsLike := launcher.IsWindowFullscreenLike(fg)

			a.windowMu.Lock()
			prev = a.lastExternalHwnd
			prevAlive := prev != 0 && launcher.IsReturnableWindowAlive(prev)
			if !prevAlive || matchesRunning || isFsLike {
				a.lastExternalHwnd = fg
			}
			a.windowMu.Unlock()
		}
	}
}

func (a *App) shutdown(ctx context.Context) {
	a.CancelSteamLogin()
	if a.stopFocusWatch != nil {
		a.stopFocusWatch()
		a.stopFocusWatch = nil
	}
	if a.stopSteamWatch != nil {
		a.stopSteamWatch()
		a.stopSteamWatch = nil
	}
	if a.stopHotkey != nil {
		a.stopHotkey()
		a.stopHotkey = nil
	}
	if a.ondapixel != nil {
		a.ondapixel.ShutdownStreamServer(ctx)
	}
	if a.bridge != nil {
		a.bridge.Shutdown()
	}
}

func (a *App) GetGames() []library.Game {
	return a.store.List()
}

// GetArchivedGames returns games removed from the visible library whose playtime and trophies are preserved.
func (a *App) GetArchivedGames() []library.Game {
	return a.store.ListArchived()
}

// QuitApp shuts down background sidecars and exits Pixelnite cleanly.
func (a *App) QuitApp() {
	if a.bridge != nil {
		a.bridge.Shutdown()
	}
	if a.ctx != nil {
		runtime.Quit(a.ctx)
	}
}

// ShutdownPC initiates a Windows system shutdown.
func (a *App) ShutdownPC() error {
	cmd := exec.Command("shutdown.exe", "/s", "/t", "0")
	winproc.HideWindow(cmd)
	return cmd.Start()
}

func (a *App) AddGame(input library.GameInput) (library.Game, error) {
	return a.store.Add(input)
}

func (a *App) UpdateGame(id string, input library.GameInput) (library.Game, error) {
	return a.store.Update(id, input)
}

func (a *App) DeleteGame(id string) error {
	return a.store.Delete(id)
}

// UninstallGame triggers the game's native uninstaller (Steam, local uninstaller, Windows Registry,
// Recycle Bin for ROMs, or Windows Apps / Explorer fallback) and soft-deletes the game from the
// active list while preserving playtime and trophy history.
func (a *App) UninstallGame(id string) (string, error) {
	g, err := a.store.Get(id)
	if err != nil {
		return "", err
	}
	if a.launcher != nil {
		for _, runID := range a.launcher.RunningIDs() {
			if runID == id {
				_ = a.StopGame(id)
				break
			}
		}
	}
	msg, err := uninstaller.Uninstall(g)
	if err != nil {
		return "", err
	}
	if delErr := a.store.Delete(id); delErr != nil {
		return msg, delErr
	}
	return msg, nil
}

func (a *App) LaunchGame(id string) error {
	return a.LaunchGameWithOption(id, "")
}

// LaunchGameWithOption starts a game using an optional LaunchOption ID and records hints for window resume.
func (a *App) LaunchGameWithOption(id, optionID string) error {
	g, _ := a.store.Get(id)
	wasFs := a.ctx != nil && runtime.WindowIsFullscreen(a.ctx)
	err := a.launcher.LaunchWithOption(id, optionID)
	if err == nil {
		a.windowMu.Lock()
		if wasFs {
			a.wasFullscreenBeforeYield = true
		}
		a.lastLaunchAt = time.Now()
		a.lastLaunchedTitle = g.Title
		a.lastLaunchedExec = g.ExecutablePath
		a.lastLaunchedDir = g.WorkingDir
		if g.EmulatorID != "" && a.emulators != nil {
			if prof, pErr := a.emulators.Get(g.EmulatorID); pErr == nil {
				a.lastLaunchedExec = prof.ExecutablePath
				a.lastLaunchedDir = filepath.Dir(prof.ExecutablePath)
			}
		}
		a.windowMu.Unlock()
	}
	return err
}

func (a *App) resolveReturnableGameHwnd() uintptr {
	if a.launcher != nil {
		if pid := a.launcher.ActiveGamePID(); pid > 0 {
			if hwnd := launcher.FindMainWindowByPIDTree(pid); hwnd != 0 {
				return hwnd
			}
		}
	}
	a.windowMu.Lock()
	hwnd := a.lastExternalHwnd
	title := a.lastLaunchedTitle
	execPath := a.lastLaunchedExec
	workDir := a.lastLaunchedDir
	a.windowMu.Unlock()

	if hwnd != 0 && launcher.IsReturnableWindowAlive(hwnd) && !launcher.IsNonGameAppWindow(hwnd) {
		return hwnd
	}
	if hinted := launcher.FindGameWindowByHint(title, execPath, workDir); hinted != 0 {
		return hinted
	}
	if hwnd != 0 && launcher.IsReturnableWindowAlive(hwnd) {
		return hwnd
	}
	return 0
}

func (a *App) StopGame(id string) error {
	err := a.launcher.Stop(id)
	if err == nil {
		a.windowMu.Lock()
		a.lastExternalHwnd = 0
		a.windowMu.Unlock()
		return nil
	}
	hwnd := a.resolveReturnableGameHwnd()
	if hwnd != 0 {
		closeErr := launcher.CloseWindowProcess(hwnd)
		a.windowMu.Lock()
		a.lastExternalHwnd = 0
		a.windowMu.Unlock()
		return closeErr
	}
	return err
}

// CloseActiveGame gracefully closes (or force-terminates) the currently running or minimized game window.
func (a *App) CloseActiveGame() error {
	if a.launcher != nil {
		ids := a.launcher.RunningIDs()
		if len(ids) > 0 {
			var lastErr error
			for _, id := range ids {
				if err := a.launcher.Stop(id); err != nil {
					lastErr = err
				}
			}
			a.windowMu.Lock()
			a.lastExternalHwnd = 0
			a.windowMu.Unlock()
			return lastErr
		}
	}
	hwnd := a.resolveReturnableGameHwnd()
	if hwnd == 0 {
		if a.media != nil && a.media.HasActiveWindow() {
			return a.CloseActiveMedia()
		}
		return errors.New("nenhum jogo em execução encontrado")
	}
	err := launcher.CloseWindowProcess(hwnd)
	a.windowMu.Lock()
	a.lastExternalHwnd = 0
	a.windowMu.Unlock()
	return err
}

func (a *App) GetRunningGameIDs() []string {
	return a.launcher.RunningIDs()
}

// HasReturnableGame reports whether there is a running game, active media window, or remembered foreground game window.
func (a *App) HasReturnableGame() bool {
	if a.launcher != nil && a.launcher.ActiveGamePID() > 0 {
		return true
	}
	if a.resolveReturnableGameHwnd() != 0 {
		return true
	}
	return a.media != nil && a.media.HasActiveWindow()
}

// FocusActiveGame restores and focuses the currently running game window (or the last external / active media window).
func (a *App) FocusActiveGame() bool {
	targetHwnd := a.resolveReturnableGameHwnd()
	if targetHwnd == 0 {
		a.windowMu.Lock()
		a.lastExternalHwnd = 0
		a.windowMu.Unlock()
		if a.media != nil && a.media.HasActiveWindow() {
			return a.FocusActiveMedia()
		}
		return false
	}

	wasFs := a.ctx != nil && runtime.WindowIsFullscreen(a.ctx)
	a.windowMu.Lock()
	a.wasFullscreenBeforeYield = wasFs
	a.lastExternalHwnd = targetHwnd
	a.windowMu.Unlock()

	// 1. Bring game up FIRST while Pixelnite holds foreground lock.
	launcher.BringWindowToForeground(targetHwnd)
	// 2. Minimize Pixelnite through Wails (exact WebView2 HWND) AND Win32 fallback.
	if a.ctx != nil {
		runtime.WindowMinimise(a.ctx)
	}
	ok := launcher.FocusExternalWindowAndYieldSelf(targetHwnd)
	// 3. Final focus nudge after window minimize animation settles.
	time.Sleep(60 * time.Millisecond)
	if launcher.GetForegroundWindowHandle() != targetHwnd {
		ok = launcher.BringWindowToForeground(targetHwnd) || ok
	}
	return ok
}

func (a *App) GetRunningSessions() map[string]int64 {
	return a.launcher.RunningSessions()
}

func (a *App) SearchMetadata(query string) ([]metadata.SearchResult, error) {
	return metadata.SearchSteamPTBR(query)
}

func (a *App) PreviewMetadataByAppID(appID int) (metadata.GameMetadata, error) {
	return metadata.FetchSteamDetailsPTBR(appID)
}

func (a *App) AutoFetchMetadata(gameID string) (library.Game, error) {
	g, err := a.store.Get(gameID)
	if err != nil {
		return library.Game{}, err
	}
	var updated library.Game
	if g.SteamAppID > 0 {
		meta, mErr := metadata.FetchSteamDetailsPTBR(g.SteamAppID)
		if mErr == nil {
			updated, err = a.store.ApplyMetadata(gameID, meta)
		} else {
			meta, mErr := metadata.AutoFetchPTBR(g.Title)
			if mErr != nil {
				return library.Game{}, mErr
			}
			updated, err = a.store.ApplyMetadata(gameID, meta)
		}
	} else {
		meta, mErr := metadata.AutoFetchPTBR(g.Title)
		if mErr != nil {
			return library.Game{}, mErr
		}
		updated, err = a.store.ApplyMetadata(gameID, meta)
	}
	if err != nil {
		return library.Game{}, err
	}

	steamCfg := a.settings.Get().Steam
	if updated.SteamAppID > 0 {
		if lp, ok := steam.ReadLocalPlaytimes(steam.FindSteamPath(), steamCfg.SteamID)[updated.SteamAppID]; ok {
			lastPlayedISO := ""
			if lp.LastPlayedUnix > 0 {
				lastPlayedISO = time.Unix(lp.LastPlayedUnix, 0).UTC().Format(time.RFC3339)
			}
			if merged, _, uErr := a.store.UpsertSteamGame(library.SteamUpsertInput{
				SteamAppID:      updated.SteamAppID,
				Title:           updated.Title,
				PlayTimeSeconds: int64(lp.PlaytimeMinutes) * 60,
				LastPlayedAt:    lastPlayedISO,
				CreateIfMissing: false,
			}); uErr == nil {
				updated = merged
			}
		}
	}
	if steamCfg.SteamID != "" && updated.SteamAppID > 0 {
		if achs, unlocked, aErr := steam.FetchPlayerAchievements(steamCfg.SteamID, updated.SteamAppID, steamCfg.APIKey); aErr == nil && len(achs) > 0 {
			libAchs := make([]library.Achievement, 0, len(achs))
			for _, ach := range achs {
				libAchs = append(libAchs, library.Achievement{
					APIName:     ach.APIName,
					Name:        ach.Name,
					Description: ach.Description,
					IconURL:     ach.IconURL,
					Hidden:      ach.Hidden,
					Unlocked:    ach.Unlocked,
				})
			}
			if merged, _, uErr := a.store.UpsertSteamGame(library.SteamUpsertInput{
				SteamAppID:           updated.SteamAppID,
				Title:                updated.Title,
				AchievementsTotal:    len(libAchs),
				AchievementsUnlocked: unlocked,
				Achievements:         libAchs,
				CreateIfMissing:      false,
			}); uErr == nil {
				updated = merged
			}
		}
	}
	return updated, nil
}

func (a *App) ApplyMetadataByAppID(gameID string, appID int) (library.Game, error) {
	meta, err := metadata.FetchSteamDetailsPTBR(appID)
	if err != nil {
		return library.Game{}, err
	}
	updated, err := a.store.ApplyMetadata(gameID, meta)
	if err != nil {
		return library.Game{}, err
	}
	if updated.SteamAppID > 0 {
		if lp, ok := steam.ReadLocalPlaytimes(steam.FindSteamPath(), a.settings.Get().Steam.SteamID)[updated.SteamAppID]; ok {
			lastPlayedISO := ""
			if lp.LastPlayedUnix > 0 {
				lastPlayedISO = time.Unix(lp.LastPlayedUnix, 0).UTC().Format(time.RFC3339)
			}
			if merged, _, uErr := a.store.UpsertSteamGame(library.SteamUpsertInput{
				SteamAppID:      updated.SteamAppID,
				Title:           updated.Title,
				PlayTimeSeconds: int64(lp.PlaytimeMinutes) * 60,
				LastPlayedAt:    lastPlayedISO,
				CreateIfMissing: false,
			}); uErr == nil {
				updated = merged
			}
		}
	}
	return updated, nil
}

func (a *App) FetchAllMetadata() ([]library.Game, error) {
	games := a.store.List()
	for _, g := range games {
		var meta metadata.GameMetadata
		var err error
		if g.SteamAppID > 0 {
			meta, err = metadata.FetchSteamDetailsPTBR(g.SteamAppID)
		} else {
			meta, err = metadata.AutoFetchPTBR(g.Title)
		}
		if err != nil {
			continue
		}
		_, _ = a.store.ApplyMetadata(g.ID, meta)
	}
	return a.store.List(), nil
}

func (a *App) GetBridgeStatus() inputbridge.Status {
	return a.bridge.Status()
}

func (a *App) RefreshBridgeStatus() inputbridge.Status {
	return a.bridge.Refresh()
}

func (a *App) InstallViGEmBus() error {
	return a.bridge.InstallViGEmBus()
}

func (a *App) GetControllers() []inputbridge.ControllerTelemetry {
	return a.bridge.Controllers()
}

func (a *App) IsFullscreen() bool {
	if a.ctx == nil {
		return false
	}
	return runtime.WindowIsFullscreen(a.ctx)
}

func (a *App) ToggleFullscreen() bool {
	if a.ctx == nil {
		return false
	}
	if runtime.WindowIsFullscreen(a.ctx) {
		runtime.WindowUnfullscreen(a.ctx)
		runtime.WindowUnmaximise(a.ctx)
		runtime.WindowSetSize(a.ctx, 1240, 800)
		runtime.WindowCenter(a.ctx)
		return false
	}
	runtime.WindowFullscreen(a.ctx)
	return true
}

func (a *App) GetSettings() settings.Settings {
	return a.settings.Get()
}

func (a *App) UpdateSettings(next settings.Settings) (settings.Settings, error) {
	saved, err := a.settings.Update(next)
	if err != nil {
		return settings.Settings{}, err
	}
	if a.bridge != nil {
		a.bridge.ApplyControllerConfig(toBridgeControllerConfig(saved.Controller))
	}
	return saved, nil
}

// PreviewControllerConfig applies controller settings (e.g. DS4 lightbar color) live without writing settings.json.
func (a *App) PreviewControllerConfig(cfg settings.ControllerSettings) {
	if a.bridge != nil {
		a.bridge.ApplyControllerConfig(toBridgeControllerConfig(cfg))
	}
}

// PickIntroVideo opens a native file dialog to pick a fullscreen intro video.
func (a *App) PickIntroVideo() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Selecionar vídeo de abertura",
		Filters: []runtime.FileFilter{
			{DisplayName: "Vídeos (*.mp4;*.webm;*.mov;*.mkv)", Pattern: "*.mp4;*.webm;*.mov;*.mkv"},
			{DisplayName: "Todos os arquivos (*.*)", Pattern: "*.*"},
		},
	})
}

// serveIntroVideo streams the configured local intro video for the requested theme with HTTP Range support.
func (a *App) serveIntroVideo(w http.ResponseWriter, r *http.Request) {
	cfg := a.settings.Get()
	theme := strings.TrimSpace(r.URL.Query().Get("theme"))
	if theme == "" {
		theme = cfg.Theme
	}
	path := cfg.IntroVideoForTheme(theme)
	if path == "" {
		http.NotFound(w, r)
		return
	}
	info, err := os.Stat(path)
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	http.ServeFile(w, r, path)
}

// PickDirectory opens a native directory selection dialog.
func (a *App) PickDirectory(title string) (string, error) {
	if title == "" {
		title = "Selecionar pasta de jogos"
	}
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: title,
	})
}

// ScanFolder scans a single directory for candidate game executables.
func (a *App) ScanFolder(dir string) (scanner.ScanResult, error) {
	games := a.store.List()
	existing := make([]string, 0, len(games))
	for _, g := range games {
		existing = append(existing, g.ExecutablePath)
	}
	return scanner.ScanFolder(dir, existing)
}

// ScanConfiguredFolders scans all saved scan folders, skipping directories that no longer exist.
func (a *App) ScanConfiguredFolders() ([]scanner.ScanResult, error) {
	folders := a.settings.Get().ScanFolders
	games := a.store.List()
	existing := make([]string, 0, len(games))
	for _, g := range games {
		existing = append(existing, g.ExecutablePath)
	}
	results := make([]scanner.ScanResult, 0, len(folders))
	for _, dir := range folders {
		res, err := scanner.ScanFolder(dir, existing)
		if err != nil {
			continue
		}
		results = append(results, res)
	}
	return results, nil
}

// ImportScannedGames adds a batch of reviewed scanned games into the library.
func (a *App) ImportScannedGames(inputs []library.GameInput) ([]library.Game, error) {
	return a.store.AddBatch(inputs)
}

// PickExecutable opens a native file dialog to pick a game .exe.
func (a *App) PickExecutable() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Selecionar executável do jogo",
		Filters: []runtime.FileFilter{
			{DisplayName: "Executáveis (*.exe)", Pattern: "*.exe"},
			{DisplayName: "Todos os arquivos (*.*)", Pattern: "*.*"},
		},
	})
}

// PickCoverImage opens a native image dialog and returns a data URL for preview/storage.
func (a *App) PickCoverImage() (string, error) {
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Selecionar imagem de capa",
		Filters: []runtime.FileFilter{
			{DisplayName: "Imagens (*.png;*.jpg;*.jpeg;*.webp)", Pattern: "*.png;*.jpg;*.jpeg;*.webp"},
		},
	})
	if err != nil || path == "" {
		return "", err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	mimeType := mime.TypeByExtension(filepath.Ext(path))
	if mimeType == "" {
		mimeType = "image/png"
	}
	encoded := base64.StdEncoding.EncodeToString(data)
	return fmt.Sprintf("data:%s;base64,%s", mimeType, encoded), nil
}

func (a *App) resolveCaptureGame(gameID string) (string, string) {
	id := strings.TrimSpace(gameID)
	if id == "" && a.launcher != nil {
		if ids := a.launcher.RunningIDs(); len(ids) > 0 {
			id = ids[0]
		}
	}
	if id == "" {
		return "", "Captura de Tela"
	}
	if g, err := a.store.Get(id); err == nil {
		return g.ID, g.Title
	}
	return "", "Captura de Tela"
}

// GetCaptures lists saved screenshots and imported images, newest first.
func (a *App) GetCaptures() []captures.Capture {
	if a.captures == nil {
		return []captures.Capture{}
	}
	return a.captures.List()
}

// CaptureScreen captures the primary monitor and saves it to the captures gallery.
func (a *App) CaptureScreen(gameID string) (captures.Capture, error) {
	img, err := captures.CapturePrimaryScreen()
	if err != nil {
		return captures.Capture{}, err
	}
	resolvedID, title := a.resolveCaptureGame(gameID)
	return a.captures.AddFromImage(img, resolvedID, title)
}

// ImportCapture opens a file picker to import an existing screenshot into the captures gallery.
func (a *App) ImportCapture(gameID string) (captures.Capture, error) {
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Importar imagem para Capturas",
		Filters: []runtime.FileFilter{
			{DisplayName: "Imagens (*.png;*.jpg;*.jpeg;*.webp)", Pattern: "*.png;*.jpg;*.jpeg;*.webp"},
		},
	})
	if err != nil || path == "" {
		return captures.Capture{}, err
	}
	resolvedID, title := a.resolveCaptureGame(gameID)
	if resolvedID == "" {
		title = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
	}
	return a.captures.ImportFile(path, resolvedID, title)
}

// DeleteCapture removes a saved capture entry and file.
func (a *App) DeleteCapture(id string) error {
	return a.captures.Delete(id)
}

// CopyCaptureToClipboard copies a saved screenshot image directly to the Windows clipboard.
func (a *App) CopyCaptureToClipboard(id string) error {
	if a.captures == nil {
		return errors.New("galeria de capturas indisponível")
	}
	path, err := a.captures.FilePathByID(id)
	if err != nil {
		return err
	}
	return captures.CopyImageFileToClipboard(path)
}

// OpenCapturesFolder opens the local captures directory in Windows Explorer.
func (a *App) OpenCapturesFolder() error {
	return captures.OpenFolderInExplorer(a.captures.Dir())
}

// serveCapture serves a saved capture image safely from the captures directory.
func (a *App) serveCapture(w http.ResponseWriter, r *http.Request) {
	if a.captures == nil {
		http.NotFound(w, r)
		return
	}
	fileName := strings.TrimPrefix(r.URL.Path, "/local-media/captures/")
	fullPath, err := a.captures.FilePath(fileName)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	if _, err := os.Stat(fullPath); err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=3600")
	http.ServeFile(w, r, fullPath)
}

// DetectLocalSteamAccounts returns remembered Steam accounts found in loginusers.vdf.
func (a *App) DetectLocalSteamAccounts() []steam.LocalAccount {
	steamPath := steam.FindSteamPath()
	return steam.DetectLocalAccounts(steamPath)
}

// CancelSteamLogin cancels any in-progress Steam OpenID browser login.
func (a *App) CancelSteamLogin() {
	a.steamAuthMu.Lock()
	cancel := a.steamAuthCancel
	a.steamAuthCancel = nil
	a.steamAuthMu.Unlock()
	if cancel != nil {
		cancel()
	}
}

// StartSteamLogin opens the user's browser for Steam OpenID 2.0 authentication.
func (a *App) StartSteamLogin() (steam.Profile, error) {
	a.CancelSteamLogin()
	ctx, cancel := context.WithCancel(context.Background())
	a.steamAuthMu.Lock()
	a.steamAuthCancel = cancel
	a.steamAuthMu.Unlock()

	defer func() {
		cancel()
		a.steamAuthMu.Lock()
		a.steamAuthCancel = nil
		a.steamAuthMu.Unlock()
	}()

	profile, err := steam.StartOpenIDLogin(ctx, func(url string) {
		if a.ctx != nil {
			runtime.BrowserOpenURL(a.ctx, url)
		}
	})
	if err != nil {
		return steam.Profile{}, err
	}

	cfg := a.settings.Get()
	cfg.Steam.SteamID = profile.SteamID
	cfg.Steam.PersonaName = profile.PersonaName
	cfg.Steam.AvatarURL = profile.AvatarURL
	if _, sErr := a.settings.Update(cfg); sErr != nil {
		return steam.Profile{}, sErr
	}
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "steam:auth", profile)
	}
	return profile, nil
}

// ConnectSteamAccount connects a Steam account using a SteamID64, profile URL, or vanity name.
func (a *App) ConnectSteamAccount(identifier string, apiKey string) (steam.Profile, error) {
	key := strings.TrimSpace(apiKey)
	if key == "" {
		key = a.settings.Get().Steam.APIKey
	}
	steamID, err := steam.ResolveSteamID(identifier, key)
	if err != nil {
		return steam.Profile{}, err
	}
	profile, err := steam.FetchProfile(steamID, key)
	if err != nil {
		profile = steam.Profile{
			SteamID:     steamID,
			PersonaName: steamID,
			ProfileURL:  fmt.Sprintf("https://steamcommunity.com/profiles/%s", steamID),
		}
	}

	cfg := a.settings.Get()
	cfg.Steam.SteamID = profile.SteamID
	cfg.Steam.PersonaName = profile.PersonaName
	cfg.Steam.AvatarURL = profile.AvatarURL
	if strings.TrimSpace(apiKey) != "" {
		cfg.Steam.APIKey = strings.TrimSpace(apiKey)
	}
	if _, sErr := a.settings.Update(cfg); sErr != nil {
		return steam.Profile{}, sErr
	}
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "steam:auth", profile)
	}
	return profile, nil
}

// DisconnectSteamAccount clears the connected Steam account from settings.
func (a *App) DisconnectSteamAccount() (settings.Settings, error) {
	cfg := a.settings.Get()
	cfg.Steam = settings.SteamSettings{}
	return a.settings.Update(cfg)
}

func (a *App) emitSteamProgress(p steam.SyncProgress) {
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "steam:sync-progress", p)
	}
}

// SyncSteamLibrary imports games, playtime hours, and achievements from the connected Steam account.
func (a *App) SyncSteamLibrary(opts steam.SyncOptions) (steam.SyncSummary, error) {
	cfg := a.settings.Get()
	steamID := strings.TrimSpace(cfg.Steam.SteamID)
	if steamID == "" {
		return steam.SyncSummary{}, errors.New("nenhuma conta Steam conectada")
	}

	apiKey := strings.TrimSpace(opts.APIKey)
	if apiKey == "" {
		apiKey = strings.TrimSpace(cfg.Steam.APIKey)
	} else if apiKey != cfg.Steam.APIKey {
		cfg.Steam.APIKey = apiKey
		_, _ = a.settings.Update(cfg)
	}

	mode := strings.TrimSpace(opts.Mode)
	if mode == "" {
		mode = "installed"
	}

	a.emitSteamProgress(steam.SyncProgress{
		Stage:   "scan",
		Current: 0,
		Total:   0,
		Message: "Detectando jogos Steam instalados no PC...",
	})

	steamPath := steam.FindSteamPath()
	installedMap := steam.ScanInstalledApps(steamPath)
	localPlaytimes := steam.ReadLocalPlaytimes(steamPath, steamID)

	a.emitSteamProgress(steam.SyncProgress{
		Stage:   "games",
		Current: 0,
		Total:   0,
		Message: "Consultando biblioteca, horas jogadas e histórico na Steam...",
	})

	ownedGames, fetchErr := steam.FetchOwnedGames(steamID, apiKey)
	if fetchErr != nil && len(installedMap) == 0 && len(localPlaytimes) == 0 {
		return steam.SyncSummary{}, fetchErr
	}

	existingGames := a.store.List()
	existingAppIDs := make(map[int]bool, len(existingGames))
	existingByAppID := make(map[int]library.Game, len(existingGames))
	for _, eg := range existingGames {
		if eg.SteamAppID > 0 {
			existingAppIDs[eg.SteamAppID] = true
			existingByAppID[eg.SteamAppID] = eg
		}
	}

	// Merge installed apps, localconfig.vdf playtimes, and owned games so hours are always imported.
	byAppID := make(map[int]steam.OwnedGame, len(ownedGames)+len(installedMap)+len(existingByAppID))
	for _, g := range ownedGames {
		_, inst := installedMap[g.AppID]
		g.Installed = inst
		if instApp, ok := installedMap[g.AppID]; ok && instApp.LastPlayedUnix > g.LastPlayedUnix {
			g.LastPlayedUnix = instApp.LastPlayedUnix
		}
		if lp, ok := localPlaytimes[g.AppID]; ok {
			if lp.PlaytimeMinutes > g.PlaytimeMinutes {
				g.PlaytimeMinutes = lp.PlaytimeMinutes
			}
			if lp.LastPlayedUnix > g.LastPlayedUnix {
				g.LastPlayedUnix = lp.LastPlayedUnix
			}
		}
		byAppID[g.AppID] = g
	}
	for appID, instApp := range installedMap {
		if _, exists := byAppID[appID]; !exists {
			lp := localPlaytimes[appID]
			lastPlayed := instApp.LastPlayedUnix
			if lp.LastPlayedUnix > lastPlayed {
				lastPlayed = lp.LastPlayedUnix
			}
			byAppID[appID] = steam.OwnedGame{
				AppID:           appID,
				Name:            instApp.Name,
				PlaytimeMinutes: lp.PlaytimeMinutes,
				LastPlayedUnix:  lastPlayed,
				Installed:       true,
			}
		}
	}
	for appID, eg := range existingByAppID {
		if _, exists := byAppID[appID]; !exists {
			if lp, ok := localPlaytimes[appID]; ok {
				byAppID[appID] = steam.OwnedGame{
					AppID:           appID,
					Name:            eg.Title,
					PlaytimeMinutes: lp.PlaytimeMinutes,
					LastPlayedUnix:  lp.LastPlayedUnix,
				}
			}
		}
	}

	candidates := make([]steam.OwnedGame, 0, len(byAppID))
	for _, g := range byAppID {
		switch mode {
		case "all":
			candidates = append(candidates, g)
		case "update-only":
			if existingAppIDs[g.AppID] {
				candidates = append(candidates, g)
			}
		default: // "installed"
			if g.Installed || existingAppIDs[g.AppID] {
				candidates = append(candidates, g)
			}
		}
	}

	summary := steam.SyncSummary{
		TotalSteamGames: len(byAppID),
		InstalledCount:  len(installedMap),
	}

	// Fetch exact hashed Steam CDN artwork URLs in batch so demos & new releases never 404.
	appIDsForArt := make([]int, 0, len(candidates))
	for _, g := range candidates {
		if g.AppID > 0 {
			appIDsForArt = append(appIDsForArt, g.AppID)
		}
	}
	batchArt := metadata.FetchSteamStoreAssetsBatch(appIDsForArt)

	// Upsert games & playtime.
	achTargets := make([]steam.OwnedGame, 0)
	for idx, g := range candidates {
		a.emitSteamProgress(steam.SyncProgress{
			Stage:   "upsert",
			Current: idx + 1,
			Total:   len(candidates),
			Message: fmt.Sprintf("Sincronizando %s...", g.Name),
		})

		lastPlayedISO := ""
		if g.LastPlayedUnix > 0 {
			lastPlayedISO = time.Unix(g.LastPlayedUnix, 0).UTC().Format(time.RFC3339)
		}

		coverURL, squareURL, portraitURL, heroURL := "", "", "", ""
		if art, ok := batchArt[g.AppID]; ok && (art.CoverURL != "" || art.HeroURL != "" || art.SquareCoverURL != "" || art.PortraitCoverURL != "") {
			coverURL = art.CoverURL
			squareURL = art.SquareCoverURL
			portraitURL = art.PortraitCoverURL
			heroURL = art.HeroURL
		} else if !existingAppIDs[g.AppID] || mode == "installed" || mode == "all" {
			coverURL, heroURL = steam.FastArtworkURLs(g.AppID)
		}

		_, created, uErr := a.store.UpsertSteamGame(library.SteamUpsertInput{
			SteamAppID:       g.AppID,
			Title:            g.Name,
			PlayTimeSeconds:  int64(g.PlaytimeMinutes) * 60,
			LastPlayedAt:     lastPlayedISO,
			CoverURL:         coverURL,
			SquareCoverURL:   squareURL,
			PortraitCoverURL: portraitURL,
			HeroURL:          heroURL,
			CreateIfMissing:  mode != "update-only",
		})
		if uErr != nil {
			continue
		}
		if created {
			summary.Added++
		} else {
			summary.Updated++
		}

		if opts.SyncAchievements && (g.PlaytimeMinutes > 0 || g.Installed || existingAppIDs[g.AppID]) {
			achTargets = append(achTargets, g)
		}
	}

	// Fetch achievements concurrently (up to 6 workers).
	if opts.SyncAchievements && len(achTargets) > 0 {
		type achResult struct {
			game     steam.OwnedGame
			achs     []library.Achievement
			unlocked int
		}
		jobs := make(chan steam.OwnedGame, len(achTargets))
		results := make(chan achResult, len(achTargets))
		workers := 6
		if len(achTargets) < workers {
			workers = len(achTargets)
		}
		var wg sync.WaitGroup
		for w := 0; w < workers; w++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for g := range jobs {
					rawAchs, unlocked, err := steam.FetchPlayerAchievements(steamID, g.AppID, apiKey)
					if err != nil || len(rawAchs) == 0 {
						results <- achResult{game: g}
						continue
					}
					libAchs := make([]library.Achievement, 0, len(rawAchs))
					for _, aItem := range rawAchs {
						libAchs = append(libAchs, library.Achievement{
							APIName:     aItem.APIName,
							Name:        aItem.Name,
							Description: aItem.Description,
							IconURL:     aItem.IconURL,
							Hidden:      aItem.Hidden,
							Unlocked:    aItem.Unlocked,
						})
					}
					results <- achResult{game: g, achs: libAchs, unlocked: unlocked}
				}
			}()
		}
		for _, g := range achTargets {
			jobs <- g
		}
		close(jobs)
		go func() {
			wg.Wait()
			close(results)
		}()

		done := 0
		for res := range results {
			done++
			a.emitSteamProgress(steam.SyncProgress{
				Stage:   "achievements",
				Current: done,
				Total:   len(achTargets),
				Message: fmt.Sprintf("Conquistas: %s (%d/%d)", res.game.Name, done, len(achTargets)),
			})
			if len(res.achs) > 0 {
				if _, _, uErr := a.store.UpsertSteamGame(library.SteamUpsertInput{
					SteamAppID:           res.game.AppID,
					Title:                res.game.Name,
					AchievementsTotal:    len(res.achs),
					AchievementsUnlocked: res.unlocked,
					Achievements:         res.achs,
					CreateIfMissing:      false,
				}); uErr == nil {
					summary.AchievementsSynced++
				}
			}
		}
	}

	cfg = a.settings.Get()
	cfg.Steam.LastSyncAt = time.Now().UTC().Format(time.RFC3339)
	_, _ = a.settings.Update(cfg)

	if fetchErr != nil {
		if len(localPlaytimes) > 0 {
			summary.Message = fmt.Sprintf(
				"Sincronização concluída (biblioteca e horas locais da Steam): %d adicionado(s), %d atualizado(s), %d jogo(s) com conquistas.",
				summary.Added, summary.Updated, summary.AchievementsSynced,
			)
		} else {
			summary.Message = fmt.Sprintf(
				"Sincronização parcial (Steam privada para horas/lista completa): %d adicionado(s), %d atualizado(s), %d com conquistas.",
				summary.Added, summary.Updated, summary.AchievementsSynced,
			)
		}
	} else {
		summary.Message = fmt.Sprintf(
			"Sincronização concluída: %d adicionado(s), %d atualizado(s), %d jogo(s) com conquistas.",
			summary.Added, summary.Updated, summary.AchievementsSynced,
		)
	}

	a.emitSteamProgress(steam.SyncProgress{
		Stage:   "done",
		Current: 1,
		Total:   1,
		Message: summary.Message,
	})
	return summary, nil
}

func (a *App) buildExistingLibrarySets() (map[string]bool, map[string]bool) {
	games := a.store.List()
	titles := make(map[string]bool, len(games))
	execs := make(map[string]bool, len(games))
	for _, g := range games {
		if norm := stores.NormalizeTitle(g.Title); norm != "" {
			titles[norm] = true
		}
		if e := strings.ToLower(strings.TrimSpace(g.ExecutablePath)); e != "" {
			execs[e] = true
		}
	}
	return titles, execs
}

// GetStoresOverview returns status and detected game counts for Epic, GOG, Xbox, Ubisoft and EA.
func (a *App) GetStoresOverview() []stores.StoreInfo {
	titles, execs := a.buildExistingLibrarySets()
	return stores.ListStores(titles, execs)
}

// ScanStoreGames scans a single storefront launcher for installed games.
func (a *App) ScanStoreGames(storeID string) ([]stores.StoreGame, error) {
	titles, execs := a.buildExistingLibrarySets()
	return stores.ScanStore(storeID, titles, execs)
}

// ImportStoreGames imports selected games from a storefront and optionally fetches PT-BR metadata.
func (a *App) ImportStoreGames(storeID string, games []stores.StoreGame, fetchMetadata bool) (stores.ImportResult, error) {
	res := stores.ImportResult{Store: storeID}
	for _, sg := range games {
		execTarget := strings.TrimSpace(sg.LaunchURI)
		if sg.Store == "gog" || sg.Store == "ea" {
			if strings.TrimSpace(sg.ExecutablePath) != "" {
				execTarget = strings.TrimSpace(sg.ExecutablePath)
			}
		}
		if execTarget == "" {
			execTarget = strings.TrimSpace(sg.ExecutablePath)
		}
		if execTarget == "" {
			continue
		}

		game, created, err := a.store.UpsertStoreGame(sg.Store, sg.Title, execTarget, sg.WorkingDir)
		if err != nil {
			continue
		}
		if created {
			res.Added++
		} else {
			res.Updated++
		}

		if fetchMetadata && (created || game.CoverURL == "") {
			if _, mErr := a.AutoFetchMetadata(game.ID); mErr == nil {
				res.MetadataFetched++
			}
		}
	}

	res.Message = fmt.Sprintf(
		"Importação concluída: %d adicionado(s), %d atualizado(s).",
		res.Added, res.Updated,
	)
	return res, nil
}

// GetFeaturedStoreDeals returns current live BR promotions from Steam and Nuuvem.
func (a *App) GetFeaturedStoreDeals() ([]deals.GameDealGroup, error) {
	return deals.GetFeaturedDeals()
}

// SearchStoreDeals compares game prices across Steam BR, Nuuvem BR, Epic, GOG, GMG, Fanatical, and Ubisoft.
func (a *App) SearchStoreDeals(query string) ([]deals.GameDealGroup, error) {
	return deals.SearchDeals(query)
}

// GetStoreDealsByCategory returns curated live offers for Steam/Epic-style categories and genres.
func (a *App) GetStoreDealsByCategory(category string) ([]deals.GameDealGroup, error) {
	return deals.GetDealsByCategory(category)
}

// GetStoreGameMedia fetches PT-BR description, genres, screenshots, and trailers for a store game.
func (a *App) GetStoreGameMedia(steamAppID int, title string) (deals.GameMediaInfo, error) {
	return deals.GetGameMedia(steamAppID, title)
}

// GetStoreGameReviews fetches Steam PT-BR rating summary and top user reviews for a store game.
func (a *App) GetStoreGameReviews(steamAppID int, title string, filter string) (deals.GameReviewsInfo, error) {
	return deals.GetGameReviews(steamAppID, title, filter)
}

// CompareStoreGameOffers fetches all matching store offers for a game immediately (CheapShark steamAppID + Steam BR + Nuuvem BR).
func (a *App) CompareStoreGameOffers(steamAppID int, title string) (deals.GameDealGroup, error) {
	return deals.CompareGameOffers(steamAppID, title)
}

// GetWishlist returns all games saved in the user's wishlist.
func (a *App) GetWishlist() []wishlist.WishlistItem {
	if a.wishlist == nil {
		return []wishlist.WishlistItem{}
	}
	return a.wishlist.List()
}

// ToggleWishlist adds or removes a game from the wishlist.
func (a *App) ToggleWishlist(input wishlist.WishlistInput) (wishlist.ToggleResult, error) {
	if a.wishlist == nil {
		return wishlist.ToggleResult{}, errors.New("lista de desejos indisponível")
	}
	return a.wishlist.Toggle(input)
}

// RemoveFromWishlist removes a game from the wishlist by its ID.
func (a *App) RemoveFromWishlist(id string) ([]wishlist.WishlistItem, error) {
	if a.wishlist == nil {
		return []wishlist.WishlistItem{}, nil
	}
	return a.wishlist.Remove(id)
}

// GetPromoNotifications returns active wishlist promotion notifications.
func (a *App) GetPromoNotifications() []wishlist.PromoNotification {
	if a.wishlist == nil {
		return []wishlist.PromoNotification{}
	}
	return a.wishlist.Notifications()
}

// CheckWishlistPromos checks live prices for wishlisted games and generates promo alerts.
func (a *App) CheckWishlistPromos() (wishlist.PromoCheckResult, error) {
	if a.wishlist == nil {
		return wishlist.PromoCheckResult{
			Items:            []wishlist.WishlistItem{},
			Notifications:    []wishlist.PromoNotification{},
			NewNotifications: []wishlist.PromoNotification{},
		}, nil
	}
	return a.wishlist.CheckPromos()
}

// ClearNotifications clears all wishlist promo notifications and acknowledges current discounts.
func (a *App) ClearNotifications() error {
	if a.wishlist == nil {
		return nil
	}
	return a.wishlist.ClearNotifications()
}

func (a *App) isDevBuild() bool {
	if a.ctx == nil {
		return false
	}
	return runtime.Environment(a.ctx).BuildType == "dev"
}

// GetAppVersion returns the current build version of Pixelnite.
func (a *App) GetAppVersion() string {
	if a.isDevBuild() {
		return "dev"
	}
	return AppVersion
}

// CheckForUpdates queries GitHub Releases for a newer version.
func (a *App) CheckForUpdates() (updater.UpdateInfo, error) {
	info, err := updater.CheckLatest(AppVersion)
	if err != nil {
		return info, err
	}
	if a.isDevBuild() {
		info.CurrentVersion = "dev"
		info.HasUpdate = false
	}
	return info, nil
}

// OpenUpdateURL opens a GitHub release page in the default browser.
func (a *App) OpenUpdateURL(target string) {
	if a.ctx != nil && strings.HasPrefix(strings.ToLower(strings.TrimSpace(target)), "https://") {
		runtime.BrowserOpenURL(a.ctx, target)
	}
}

var (
	steamAppURLRe = regexp.MustCompile(`/app/(\d+)`)
	epicSlugURLRe = regexp.MustCompile(`/(p|bundles)/([^/?#]+)`)
)

func openProtocolURI(uri string) error {
	return exec.Command("rundll32", "url.dll,FileProtocolHandler", uri).Start()
}

func (a *App) isStoreLauncherInstalled(storeID string) bool {
	if storeID == "steam" {
		return steam.FindSteamPath() != ""
	}
	for _, info := range stores.ListStores(map[string]bool{}, map[string]bool{}) {
		if strings.EqualFold(info.ID, storeID) {
			return info.Installed
		}
	}
	return false
}

// OpenStoreOffer opens Steam/Epic store pages directly in their native desktop launchers when installed,
// resolving CheapShark redirects to real store URLs as fallback.
func (a *App) OpenStoreOffer(storeID, offerURL string, steamAppID int, title string) {
	rawURL := strings.TrimSpace(offerURL)
	sid := strings.ToLower(strings.TrimSpace(storeID))
	if sid == "" {
		lcRaw := strings.ToLower(rawURL)
		switch {
		case strings.Contains(lcRaw, "steampowered.com") || steamAppID > 0:
			sid = "steam"
		case strings.Contains(lcRaw, "epicgames.com"):
			sid = "epic"
		}
	} else {
		switch {
		case strings.Contains(sid, "steam"):
			sid = "steam"
		case strings.Contains(sid, "epic"):
			sid = "epic"
		}
	}

	// Fast path: if we already have the Steam AppID, open immediately without waiting for CheapShark redirect resolution.
	if sid == "steam" && steamAppID > 0 {
		if a.isStoreLauncherInstalled("steam") {
			if openProtocolURI(fmt.Sprintf("steam://store/%d", steamAppID)) == nil {
				return
			}
		}
		a.OpenUpdateURL(fmt.Sprintf("https://store.steampowered.com/app/%d/", steamAppID))
		return
	}

	resolved := deals.ResolveRedirectURL(rawURL)
	lowerURL := strings.ToLower(resolved)
	if sid == "" {
		switch {
		case strings.Contains(lowerURL, "steampowered.com"):
			sid = "steam"
		case strings.Contains(lowerURL, "epicgames.com"):
			sid = "epic"
		}
	}

	if sid == "steam" {
		appID := steamAppID
		if appID <= 0 {
			if m := steamAppURLRe.FindStringSubmatch(resolved); len(m) >= 2 {
				_, _ = fmt.Sscanf(m[1], "%d", &appID)
			}
		}
		if appID > 0 {
			if a.isStoreLauncherInstalled("steam") {
				if openProtocolURI(fmt.Sprintf("steam://store/%d", appID)) == nil {
					return
				}
			}
			a.OpenUpdateURL(fmt.Sprintf("https://store.steampowered.com/app/%d/", appID))
			return
		}
	}

	if sid == "epic" {
		kind, slug := "p", ""
		if m := epicSlugURLRe.FindStringSubmatch(resolved); len(m) >= 3 {
			kind = m[1]
			slug = m[2]
		}
		if a.isStoreLauncherInstalled("epic") {
			if slug != "" {
				if openProtocolURI(fmt.Sprintf("com.epicgames.launcher://store/pt-BR/%s/%s", kind, slug)) == nil {
					return
				}
			} else if strings.TrimSpace(title) != "" {
				if openProtocolURI("com.epicgames.launcher://store/pt-BR/browse?q="+url.QueryEscape(strings.TrimSpace(title))) == nil {
					return
				}
			}
		}
		if slug != "" {
			a.OpenUpdateURL(fmt.Sprintf("https://store.epicgames.com/pt-BR/%s/%s", kind, slug))
			return
		}
		if strings.TrimSpace(title) != "" {
			a.OpenUpdateURL("https://store.epicgames.com/pt-BR/browse?q=" + url.QueryEscape(strings.TrimSpace(title)))
			return
		}
	}

	a.OpenUpdateURL(resolved)
}

// DownloadUpdate downloads the Windows release asset and highlights it in Explorer.
func (a *App) DownloadUpdate(downloadURL string) (string, error) {
	return updater.DownloadReleaseAsset(downloadURL)
}

// ApplyUpdate downloads and applies the update package seamlessly in place, then restarts Pixelnite.
func (a *App) ApplyUpdate(packageURL string) error {
	err := updater.ApplyZipUpdate(packageURL, func(p updater.UpdateProgress) {
		if a.ctx != nil {
			runtime.EventsEmit(a.ctx, "updater:progress", p)
		}
	})
	if err != nil {
		return err
	}
	go func() {
		time.Sleep(400 * time.Millisecond)
		if a.bridge != nil {
			a.bridge.Shutdown()
		}
		if a.ctx != nil {
			runtime.Quit(a.ctx)
		}
		time.Sleep(1500 * time.Millisecond)
		os.Exit(0)
	}()
	return nil
}

// BatchUpdateGames updates status, tags, platform, XInput, or deletes multiple selected games.
func (a *App) BatchUpdateGames(input library.BatchUpdateInput) ([]library.Game, error) {
	return a.store.BatchUpdate(input)
}

// GetEmulatorPresets returns built-in templates for popular emulators.
func (a *App) GetEmulatorPresets() []emulators.EmulatorPreset {
	return emulators.ListPresets()
}

// GetEmulators returns all saved emulator profiles.
func (a *App) GetEmulators() []emulators.EmulatorProfile {
	if a.emulators == nil {
		return []emulators.EmulatorProfile{}
	}
	return a.emulators.List()
}

// SaveEmulator creates or updates an emulator profile.
func (a *App) SaveEmulator(p emulators.EmulatorProfile) (emulators.EmulatorProfile, error) {
	if a.emulators == nil {
		return emulators.EmulatorProfile{}, errors.New("gerenciador de emuladores indisponível")
	}
	return a.emulators.Save(p)
}

// DeleteEmulator removes an emulator profile by ID.
func (a *App) DeleteEmulator(id string) error {
	if a.emulators == nil {
		return errors.New("gerenciador de emuladores indisponível")
	}
	return a.emulators.Delete(id)
}

// ScanEmulatorRoms scans the ROMs folder configured on an emulator profile.
func (a *App) ScanEmulatorRoms(emulatorID string) ([]emulators.RomCandidate, error) {
	if a.emulators == nil {
		return []emulators.RomCandidate{}, errors.New("gerenciador de emuladores indisponível")
	}
	existing := map[string]bool{}
	for _, g := range a.store.List() {
		if rp := strings.TrimSpace(g.RomPath); rp != "" {
			existing[strings.ToLower(filepath.Clean(rp))] = true
		}
	}
	return a.emulators.ScanRoms(emulatorID, existing)
}

// ImportEmulatorRoms imports selected ROMs into the library linked to the emulator profile.
func (a *App) ImportEmulatorRoms(emulatorID string, roms []emulators.RomCandidate, fetchMetadata bool) (int, error) {
	if a.emulators == nil {
		return 0, errors.New("gerenciador de emuladores indisponível")
	}
	prof, err := a.emulators.Get(emulatorID)
	if err != nil {
		return 0, err
	}
	existing := map[string]bool{}
	for _, g := range a.store.List() {
		if rp := strings.TrimSpace(g.RomPath); rp != "" {
			existing[strings.ToLower(filepath.Clean(rp))] = true
		}
	}
	added := 0
	for _, r := range roms {
		romPath := filepath.Clean(strings.TrimSpace(r.RomPath))
		if romPath == "" || existing[strings.ToLower(romPath)] {
			continue
		}
		existing[strings.ToLower(romPath)] = true
		title := strings.TrimSpace(r.Title)
		if title == "" {
			title = emulators.CleanRomTitle(filepath.Base(romPath))
		}
		g, aErr := a.store.Add(library.GameInput{
			Title:          title,
			ExecutablePath: prof.ExecutablePath,
			WorkingDir:     filepath.Dir(prof.ExecutablePath),
			Args:           emulators.BuildLaunchArgs(prof.ArgsTemplate, romPath),
			EmulateXInput:  prof.EmulateXInput,
			Platform:       prof.Platform,
			EmulatorID:     prof.ID,
			RomPath:        romPath,
			Tags:           []string{"Emulador", prof.Platform},
		})
		if aErr != nil {
			continue
		}
		added++
		if fetchMetadata {
			if meta, mErr := metadata.AutoFetchPTBR(g.Title); mErr == nil {
				_, _ = a.store.ApplyMetadata(g.ID, meta)
			}
		}
	}
	return added, nil
}

// GetPlugins returns all discovered community plugins.
func (a *App) GetPlugins() []plugins.PluginInfo {
	if a.plugins == nil {
		return []plugins.PluginInfo{}
	}
	return a.plugins.ListPlugins()
}

// SetPluginEnabled enables or disables a plugin manifest.
func (a *App) SetPluginEnabled(id string, enabled bool) error {
	if a.plugins == nil {
		return errors.New("gerenciador de plugins indisponível")
	}
	return a.plugins.SetPluginEnabled(id, enabled)
}

// InstallPluginTemplate installs a starter plugin template into the plugins folder.
func (a *App) InstallPluginTemplate(templateID string) (plugins.PluginInfo, error) {
	if a.plugins == nil {
		return plugins.PluginInfo{}, errors.New("gerenciador de plugins indisponível")
	}
	return a.plugins.InstallTemplate(templateID)
}

// DeletePlugin deletes a plugin folder from disk.
func (a *App) DeletePlugin(id string) error {
	if a.plugins == nil {
		return errors.New("gerenciador de plugins indisponível")
	}
	return a.plugins.DeletePlugin(id)
}

// TestPluginHook executes a plugin hook with sample context to verify output.
func (a *App) TestPluginHook(id, hook string) (plugins.ScriptLogEntry, error) {
	if a.plugins == nil {
		return plugins.ScriptLogEntry{}, errors.New("gerenciador de plugins indisponível")
	}
	return a.plugins.TestPlugin(id, hook)
}

// OpenPluginsFolder opens the plugins folder in Windows Explorer.
func (a *App) OpenPluginsFolder() error {
	if a.plugins == nil {
		return errors.New("gerenciador de plugins indisponível")
	}
	return captures.OpenFolderInExplorer(a.plugins.Dir())
}

// GetGlobalScripts returns global pre/post-launch PowerShell scripts.
func (a *App) GetGlobalScripts() plugins.GlobalScripts {
	if a.plugins == nil {
		return plugins.GlobalScripts{}
	}
	return a.plugins.GetGlobalScripts()
}

// SaveGlobalScripts persists global pre/post-launch PowerShell scripts.
func (a *App) SaveGlobalScripts(s plugins.GlobalScripts) (plugins.GlobalScripts, error) {
	if a.plugins == nil {
		return plugins.GlobalScripts{}, errors.New("gerenciador de plugins indisponível")
	}
	return a.plugins.SaveGlobalScripts(s)
}

// GetScriptLogs returns recent plugin and script execution logs.
func (a *App) GetScriptLogs() []plugins.ScriptLogEntry {
	if a.plugins == nil {
		return []plugins.ScriptLogEntry{}
	}
	return a.plugins.GetLogs()
}

// ClearScriptLogs clears the in-memory script log buffer.
func (a *App) ClearScriptLogs() {
	if a.plugins != nil {
		a.plugins.ClearLogs()
	}
}

// TestTrophyNotification previews the trophy unlocked card and sound immediately.
func (a *App) TestTrophyNotification() {
	if a.ctx == nil {
		return
	}
	cfg := a.settings.Get()
	evt := launcher.TrophyUnlockedEvent{
		GameID:        "test",
		GameTitle:     "Pixelnite",
		APIName:       "TEST_TROPHY",
		Name:          "Conquista de Teste",
		Description:   "As notificações de troféus estão funcionando perfeitamente!",
		Tier:          "gold",
		UnlockedCount: 1,
		TotalCount:    1,
	}
	// Prefer a real achievement artwork from the user's library for an authentic preview.
	var fallbackIcon, fallbackTitle string
	for _, g := range a.store.List() {
		for _, ach := range g.Achievements {
			icon := strings.TrimSpace(ach.IconURL)
			if icon == "" {
				continue
			}
			if ach.Unlocked {
				evt.IconURL = icon
				if strings.TrimSpace(ach.Name) != "" {
					evt.Name = strings.TrimSpace(ach.Name)
				}
				evt.GameTitle = g.Title
				break
			}
			if fallbackIcon == "" {
				fallbackIcon = icon
				fallbackTitle = g.Title
			}
		}
		if evt.IconURL != "" {
			break
		}
	}
	if evt.IconURL == "" && fallbackIcon != "" {
		evt.IconURL = fallbackIcon
		evt.GameTitle = fallbackTitle
	}
	if evt.IconURL == "" {
		for _, g := range a.store.List() {
			if strings.TrimSpace(g.CoverURL) != "" {
				evt.IconURL = strings.TrimSpace(g.CoverURL)
				evt.GameTitle = g.Title
				break
			}
			if strings.TrimSpace(g.CoverDataURL) != "" {
				evt.IconURL = strings.TrimSpace(g.CoverDataURL)
				evt.GameTitle = g.Title
				break
			}
		}
	}
	runtime.EventsEmit(a.ctx, "trophy:unlocked", evt)
	if !launcher.IsSelfForeground() {
		launcher.ShowTrophyOverlay(cfg.Theme, evt.GameTitle, evt.Name, evt.Tier, evt.IconURL)
	}
}

// GetMediaApps lazily detects and returns configured media apps (e.g., Netflix).
func (a *App) GetMediaApps(forceRefresh bool) []media.AppInfo {
	if a.media == nil {
		return []media.AppInfo{}
	}
	return a.media.ListApps(forceRefresh)
}

// GetActiveMediaSession returns the current active media session state.
func (a *App) GetActiveMediaSession() media.SessionState {
	if a.media == nil {
		return media.SessionState{}
	}
	return a.media.ActiveSession()
}

// LaunchMediaApp starts a media app in fullscreen mode, minimizes Pixelnite, and enables controller media mode.
func (a *App) LaunchMediaApp(appID string) (media.LaunchResult, error) {
	if a.media == nil {
		return media.LaunchResult{}, errors.New("gerenciador de mídia indisponível")
	}
	wasFs := a.ctx != nil && runtime.WindowIsFullscreen(a.ctx)
	res, err := a.media.Launch(appID)
	if err != nil {
		return media.LaunchResult{}, err
	}
	a.windowMu.Lock()
	if wasFs {
		a.wasFullscreenBeforeYield = true
	}
	a.windowMu.Unlock()
	if a.ctx != nil {
		runtime.WindowMinimise(a.ctx)
	}
	if a.bridge != nil {
		a.bridge.SetMediaMode(true)
	}
	return res, nil
}

// FocusActiveMedia brings the active media window back to the foreground and re-enables controller media mode.
func (a *App) FocusActiveMedia() bool {
	if a.media == nil {
		return false
	}
	hwnd := a.media.ActiveHwnd()
	if hwnd == 0 || !launcher.IsReturnableWindowAlive(hwnd) {
		return false
	}
	wasFs := a.ctx != nil && runtime.WindowIsFullscreen(a.ctx)
	a.windowMu.Lock()
	a.wasFullscreenBeforeYield = wasFs
	a.windowMu.Unlock()

	launcher.BringWindowToForeground(hwnd)
	if a.ctx != nil {
		runtime.WindowMinimise(a.ctx)
	}
	ok := launcher.FocusExternalWindowAndYieldSelf(hwnd)
	time.Sleep(60 * time.Millisecond)
	if launcher.GetForegroundWindowHandle() != hwnd {
		ok = launcher.BringWindowToForeground(hwnd) || ok
	}
	if a.bridge != nil {
		a.bridge.SetMediaMode(true)
	}
	a.media.SetControllerMode(true)
	return ok
}

// CloseActiveMedia disables controller media mode and closes the active media window gracefully.
func (a *App) CloseActiveMedia() error {
	if a.bridge != nil {
		a.bridge.SetMediaMode(false)
	}
	if a.media == nil {
		return nil
	}
	return a.media.CloseActive()
}

// OpenMediaStorePage opens the Microsoft Store product page for a media app.
func (a *App) OpenMediaStorePage(appID string) error {
	if a.media == nil {
		return errors.New("gerenciador de mídia indisponível")
	}
	return a.media.OpenStorePage(appID)
}

func (a *App) serveOndaPixelThumb(w http.ResponseWriter, r *http.Request) {
	if a.ondapixel == nil {
		http.NotFound(w, r)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "método não permitido", http.StatusMethodNotAllowed)
		return
	}
	fileName := r.URL.Query().Get("file")
	fullPath, err := a.ondapixel.ThumbFilePath(fileName)
	if err != nil {
		http.Error(w, "arquivo inválido", http.StatusBadRequest)
		return
	}
	info, err := os.Stat(fullPath)
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000")
	w.Header().Set("Content-Type", "image/jpeg")
	http.ServeFile(w, r, fullPath)
}

// OndaGetLibrary lazily loads and returns the embedded OndaPixel Media library snapshot.
func (a *App) OndaGetLibrary() (ondapixel.LibrarySnapshot, error) {
	if a.ondapixel == nil {
		return ondapixel.LibrarySnapshot{}, errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.Snapshot()
}

// OndaScanLibrary scans configured movie and series folders on demand.
func (a *App) OndaScanLibrary() (bool, error) {
	if a.ondapixel == nil {
		return false, errors.New("OndaPixel Media indisponível")
	}
	changed, err := a.ondapixel.ScanAll()
	if changed && a.ctx != nil {
		runtime.EventsEmit(a.ctx, "ondapixel:updated", nil)
	}
	return changed, err
}

// OndaBrowseFolders lists subdirectories for the gamepad-navigable folder browser.
func (a *App) OndaBrowseFolders(dirPath string) (ondapixel.FolderListing, error) {
	return ondapixel.BrowseFolders(dirPath)
}

// OndaPickMediaFolder opens the native OS directory picker and registers the folder.
func (a *App) OndaPickMediaFolder(mediaType string) (string, error) {
	if a.ondapixel == nil {
		return "", errors.New("OndaPixel Media indisponível")
	}
	title := "Selecione a pasta de filmes"
	if strings.EqualFold(mediaType, "series") {
		title = "Selecione a pasta de séries"
	}
	folderPath, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: title,
	})
	if err != nil || strings.TrimSpace(folderPath) == "" {
		return "", err
	}
	if err := a.ondapixel.AddFolder(mediaType, folderPath); err != nil {
		return "", err
	}
	return folderPath, nil
}

// OndaAddMediaFolderPath registers a folder selected via the gamepad folder browser.
func (a *App) OndaAddMediaFolderPath(mediaType, folderPath string) error {
	if a.ondapixel == nil {
		return errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.AddFolder(mediaType, folderPath)
}

// OndaRemoveMediaFolder removes a registered movie or series folder.
func (a *App) OndaRemoveMediaFolder(mediaType, folderPath string) error {
	if a.ondapixel == nil {
		return errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.RemoveFolder(mediaType, folderPath)
}

// OndaSetTMDBApiKey saves or clears the optional TMDB API key in ondapixel-media.json.
func (a *App) OndaSetTMDBApiKey(apiKey string) error {
	if a.ondapixel == nil {
		return errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.SetTMDBApiKey(apiKey)
}

// OndaSaveMovieProgress persists playback position for a local movie.
func (a *App) OndaSaveMovieProgress(id int, currentTime, duration float64) error {
	if a.ondapixel == nil {
		return errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.SaveMovieProgress(id, int64(currentTime), int64(duration))
}

// OndaSaveEpisodeProgress persists playback position for a local series episode.
func (a *App) OndaSaveEpisodeProgress(id int, currentTime, duration float64) error {
	if a.ondapixel == nil {
		return errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.SaveEpisodeProgress(id, int64(currentTime), int64(duration))
}

// OndaSaveEpisodeThumbnail saves a captured JPEG/PNG video frame for an episode.
func (a *App) OndaSaveEpisodeThumbnail(episodeID int, dataURL string) (string, error) {
	if a.ondapixel == nil {
		return "", errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.SaveEpisodeThumbnail(episodeID, dataURL)
}

// OndaListSubtitles discovers external .srt/.vtt subtitles paired with a registered video file.
func (a *App) OndaListSubtitles(videoPath string) ([]ondapixel.SubtitleTrack, error) {
	if a.ondapixel == nil {
		return nil, errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.ListSubtitles(videoPath)
}

// OndaProbeMediaTracks inspects external subtitles plus embedded MKV audio, subtitles, and video resolution/codec.
func (a *App) OndaProbeMediaTracks(videoPath string) (ondapixel.MediaTracksInfo, error) {
	if a.ondapixel == nil {
		return ondapixel.MediaTracksInfo{}, errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.ProbeMediaTracks(videoPath)
}

// OndaSearchTMDBMovies searches TMDB movie candidates for manual metadata correction.
func (a *App) OndaSearchTMDBMovies(query, year string) ([]ondapixel.TMDBSearchResult, error) {
	if a.ondapixel == nil {
		return nil, errors.New("OndaPixel Media indisponível")
	}
	return a.ondapixel.SearchTMDBMovieCandidates(query, year)
}

// OndaUpdateMovieMetadata binds a movie to a specific TMDB movie ID while preserving progress.
func (a *App) OndaUpdateMovieMetadata(movieID, tmdbID int) error {
	if a.ondapixel == nil {
		return errors.New("OndaPixel Media indisponível")
	}
	err := a.ondapixel.UpdateMovieMetadataByTMDBID(movieID, tmdbID)
	if err == nil && a.ctx != nil {
		runtime.EventsEmit(a.ctx, "ondapixel:updated", nil)
	}
	return err
}

// OndaRescanMovieMetadata re-identifies a movie from its filename and parent folder via TMDB.
func (a *App) OndaRescanMovieMetadata(movieID int) error {
	if a.ondapixel == nil {
		return errors.New("OndaPixel Media indisponível")
	}
	err := a.ondapixel.RescanMovieMetadata(movieID)
	if err == nil && a.ctx != nil {
		runtime.EventsEmit(a.ctx, "ondapixel:updated", nil)
	}
	return err
}
