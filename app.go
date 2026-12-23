package main

import (
	"context"
	"encoding/base64"
	"fmt"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"pixelnite/internal/captures"
	"pixelnite/internal/inputbridge"
	"pixelnite/internal/launcher"
	"pixelnite/internal/library"
	"pixelnite/internal/metadata"
	"pixelnite/internal/scanner"
	"pixelnite/internal/settings"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// App struct exposes backend methods to the React frontend via Wails bindings.
type App struct {
	ctx        context.Context
	store      *library.Store
	settings   *settings.Store
	captures   *captures.Store
	bridge     *inputbridge.Manager
	launcher   *launcher.Manager
	stopHotkey func()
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

	app := &App{store: store, settings: settingsStore, captures: capturesStore}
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
		func(source string) {
			if app.ctx != nil {
				runtime.EventsEmit(app.ctx, "controller:home", source)
			}
		},
		func(navEvt inputbridge.NavEvent) {
			if app.ctx != nil {
				runtime.EventsEmit(app.ctx, "controller:nav", navEvt)
			}
		},
	)
	app.launcher = launcher.NewManager(store, app.bridge, func(evt launcher.StateEvent) {
		if app.ctx != nil {
			runtime.EventsEmit(app.ctx, "game:state", evt)
		}
	})
	app.bridge.ApplyControllerConfig(toBridgeControllerConfig(settingsStore.Get().Controller))
	app.bridge.StartBackgroundMonitor()
	return app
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

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	if a.bridge != nil {
		a.bridge.StartBackgroundMonitor()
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

func (a *App) shutdown(ctx context.Context) {
	if a.stopHotkey != nil {
		a.stopHotkey()
		a.stopHotkey = nil
	}
	if a.bridge != nil {
		a.bridge.Shutdown()
	}
}

func (a *App) GetGames() []library.Game {
	return a.store.List()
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

func (a *App) LaunchGame(id string) error {
	return a.launcher.Launch(id)
}

func (a *App) StopGame(id string) error {
	return a.launcher.Stop(id)
}

func (a *App) GetRunningGameIDs() []string {
	return a.launcher.RunningIDs()
}

func (a *App) GetRunningSessions() map[string]int64 {
	return a.launcher.RunningSessions()
}

func (a *App) SearchMetadata(query string) ([]metadata.SearchResult, error) {
	return metadata.SearchSteamPTBR(query)
}

func (a *App) AutoFetchMetadata(gameID string) (library.Game, error) {
	g, err := a.store.Get(gameID)
	if err != nil {
		return library.Game{}, err
	}
	if g.SteamAppID > 0 {
		meta, err := metadata.FetchSteamDetailsPTBR(g.SteamAppID)
		if err == nil {
			return a.store.ApplyMetadata(gameID, meta)
		}
	}
	meta, err := metadata.AutoFetchPTBR(g.Title)
	if err != nil {
		return library.Game{}, err
	}
	return a.store.ApplyMetadata(gameID, meta)
}

func (a *App) ApplyMetadataByAppID(gameID string, appID int) (library.Game, error) {
	meta, err := metadata.FetchSteamDetailsPTBR(appID)
	if err != nil {
		return library.Game{}, err
	}
	return a.store.ApplyMetadata(gameID, meta)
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
