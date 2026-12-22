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
	ctx      context.Context
	store    *library.Store
	settings *settings.Store
	bridge   *inputbridge.Manager
	launcher *launcher.Manager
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

	app := &App{store: store, settings: settingsStore}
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
}

func (a *App) shutdown(ctx context.Context) {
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
		if g.SteamAppID > 0 {
			continue
		}
		meta, err := metadata.AutoFetchPTBR(g.Title)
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
