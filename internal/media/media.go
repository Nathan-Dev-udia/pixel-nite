package media

import (
	"encoding/xml"
	"fmt"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/launcher"
)

// AppInfo describes a media app entry exposed to the frontend Mídia hub.
type AppInfo struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	Subtitle        string `json:"subtitle"`
	Category        string `json:"category"` // "streaming" | "music" | "custom"
	AccentColor     string `json:"accentColor"`
	Installed       bool   `json:"installed"`
	InstallSource   string `json:"installSource"` // "msstore" | "edge_app" | "browser" | "exe" | "none"
	InstallDetail   string `json:"installDetail"`
	CanLaunch       bool   `json:"canLaunch"`
	SupportsGamepad bool   `json:"supportsGamepad"`
	AUMID           string `json:"aumid"`
	WebURL          string `json:"webUrl"`
	StoreURL        string `json:"storeUrl"`
	WindowTitleHint string `json:"windowTitleHint"`
}

// SessionState reports the currently active media app session.
type SessionState struct {
	Active         bool   `json:"active"`
	AppID          string `json:"appId"`
	AppName        string `json:"appName"`
	LaunchMode     string `json:"launchMode"` // "msstore" | "edge_fullscreen" | "browser"
	ControllerMode bool   `json:"controllerMode"`
	WindowAlive    bool   `json:"windowAlive"`
}

// LaunchResult summarizes how a media app was started.
type LaunchResult struct {
	AppID      string `json:"appId"`
	AppName    string `json:"appName"`
	LaunchMode string `json:"launchMode"`
	Message    string `json:"message"`
}

// defaultCatalog defines built-in media entries. Add Spotify, etc. here.
func defaultCatalog() []AppInfo {
	return []AppInfo{
		{
			ID:              "ondapixel",
			Name:            "Media Pixel",
			Subtitle:        "Seus filmes e séries locais com capas e player nativo",
			Category:        "streaming",
			AccentColor:     "#0EA5E9",
			Installed:       true,
			InstallSource:   "builtin",
			InstallDetail:   "Integrado nativamente ao Pixelnite — 100% navegável pelo controle",
			CanLaunch:       true,
			SupportsGamepad: true,
		},
		{
			ID:              "netflix",
			Name:            "Netflix",
			Subtitle:        "Filmes, séries e originais",
			Category:        "streaming",
			AccentColor:     "#E50914",
			SupportsGamepad: true,
			WebURL:          "https://www.netflix.com",
			StoreURL:        "ms-windows-store://pdp/?productid=9WZDNCRFJ3TJ",
			WindowTitleHint: "Netflix",
		},
	}
}

// Manager handles lazy detection, launch, window tracking, and lifecycle of media apps.
type Manager struct {
	mu               sync.Mutex
	cachedApps       []AppInfo
	hasCache         bool
	activeAppID      string
	activeAppName    string
	activeLaunchMode string
	activeHwnd       uintptr
	launchedAt       time.Time
	controllerMode   bool
	onState          func(SessionState)
	detectFunc       func(entries []AppInfo) []AppInfo
}

// NewManager creates a new media manager without performing any upfront OS detection.
func NewManager(onState func(SessionState)) *Manager {
	return &Manager{
		onState:    onState,
		detectFunc: detectCatalogApps,
	}
}

// ListApps returns the available media apps, detecting lazily on first call or when forceRefresh is true.
func (m *Manager) ListApps(forceRefresh bool) []AppInfo {
	m.mu.Lock()
	if m.hasCache && !forceRefresh {
		out := make([]AppInfo, len(m.cachedApps))
		copy(out, m.cachedApps)
		m.mu.Unlock()
		return out
	}
	detect := m.detectFunc
	m.mu.Unlock()

	base := defaultCatalog()
	detected := detect(base)

	m.mu.Lock()
	m.cachedApps = detected
	m.hasCache = true
	out := make([]AppInfo, len(detected))
	copy(out, detected)
	m.mu.Unlock()
	return out
}

// ActiveSession returns a snapshot of the active media session state.
func (m *Manager) ActiveSession() SessionState {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.sessionLocked()
}

func (m *Manager) sessionLocked() SessionState {
	alive := false
	if m.activeHwnd != 0 {
		alive = isMediaWindowAlive(m.activeHwnd)
	}
	return SessionState{
		Active:         m.activeAppID != "",
		AppID:          m.activeAppID,
		AppName:        m.activeAppName,
		LaunchMode:     m.activeLaunchMode,
		ControllerMode: m.controllerMode,
		WindowAlive:    alive,
	}
}

// ActiveHwnd returns the tracked window handle of the active media app, if known.
func (m *Manager) ActiveHwnd() uintptr {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.activeHwnd
}

// HasActiveWindow reports whether a media app window is currently alive or within its 10s boot grace window.
func (m *Manager) HasActiveWindow() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.activeAppID == "" {
		return false
	}
	if m.activeHwnd != 0 && isMediaWindowAlive(m.activeHwnd) {
		return true
	}
	return !m.launchedAt.IsZero() && time.Since(m.launchedAt) < 10*time.Second
}

// SetControllerMode updates the controller mode flag and emits state only if it changed.
func (m *Manager) SetControllerMode(enabled bool) {
	m.mu.Lock()
	if m.controllerMode == enabled {
		m.mu.Unlock()
		return
	}
	m.controllerMode = enabled
	st := m.sessionLocked()
	cb := m.onState
	m.mu.Unlock()

	if cb != nil {
		cb(st)
	}
}

// Launch starts the requested media app in fullscreen mode and tracks its window asynchronously.
func (m *Manager) Launch(appID string) (LaunchResult, error) {
	apps := m.ListApps(false)
	var target *AppInfo
	for i := range apps {
		if strings.EqualFold(apps[i].ID, strings.TrimSpace(appID)) {
			target = &apps[i]
			break
		}
	}
	if target == nil {
		return LaunchResult{}, fmt.Errorf("app de mídia não encontrado: %s", appID)
	}
	if !target.CanLaunch {
		return LaunchResult{}, fmt.Errorf("%s não está disponível para abrir neste PC", target.Name)
	}

	preExisting := snapshotMediaWindows(target.WindowTitleHint)
	mode, err := launchMediaApp(*target)
	if err != nil {
		return LaunchResult{}, err
	}

	m.mu.Lock()
	m.activeAppID = target.ID
	m.activeAppName = target.Name
	m.activeLaunchMode = mode
	m.activeHwnd = 0
	m.launchedAt = time.Now()
	m.controllerMode = true
	st := m.sessionLocked()
	cb := m.onState
	m.mu.Unlock()

	if cb != nil {
		cb(st)
	}

	msg := fmt.Sprintf("Abrindo %s em tela cheia", target.Name)
	switch mode {
	case "msstore":
		msg = fmt.Sprintf("Abrindo app %s em tela cheia", target.Name)
	case "edge_fullscreen":
		msg = fmt.Sprintf("Abrindo %s via Microsoft Edge em tela cheia (1080p/4K)", target.Name)
	case "browser":
		msg = fmt.Sprintf("Abrindo %s no navegador padrão", target.Name)
	}

	appCopy := *target
	go m.watchLaunchedWindow(appCopy, preExisting)

	return LaunchResult{
		AppID:      target.ID,
		AppName:    target.Name,
		LaunchMode: mode,
		Message:    msg,
	}, nil
}

func (m *Manager) watchLaunchedWindow(app AppInfo, preExisting map[uintptr]bool) {
	deadline := time.Now().Add(8 * time.Second)
	for time.Now().Before(deadline) {
		m.mu.Lock()
		stillSame := m.activeAppID == app.ID
		m.mu.Unlock()
		if !stillSame {
			return
		}

		hwnd := findMediaWindow(app.WindowTitleHint, preExisting)
		if hwnd != 0 {
			m.mu.Lock()
			if m.activeAppID != app.ID {
				m.mu.Unlock()
				return
			}
			m.activeHwnd = hwnd
			st := m.sessionLocked()
			cb := m.onState
			m.mu.Unlock()

			if cb != nil {
				cb(st)
			}

			launcher.BringWindowToForeground(hwnd)
			ensureMediaWindowFullscreen(hwnd)
			return
		}
		time.Sleep(250 * time.Millisecond)
	}
}

// OpenStorePage opens the app's Microsoft Store product page.
func (m *Manager) OpenStorePage(appID string) error {
	apps := m.ListApps(false)
	for _, app := range apps {
		if strings.EqualFold(app.ID, strings.TrimSpace(appID)) {
			if strings.TrimSpace(app.StoreURL) == "" {
				return fmt.Errorf("%s não possui página da loja configurada", app.Name)
			}
			return openStoreURI(app.StoreURL)
		}
	}
	return fmt.Errorf("app de mídia não encontrado: %s", appID)
}

// CloseActive sends a graceful close request to the active media window and clears session state.
func (m *Manager) CloseActive() error {
	m.mu.Lock()
	hwnd := m.activeHwnd
	m.activeAppID = ""
	m.activeAppName = ""
	m.activeLaunchMode = ""
	m.activeHwnd = 0
	m.launchedAt = time.Time{}
	m.controllerMode = false
	st := m.sessionLocked()
	cb := m.onState
	m.mu.Unlock()

	var err error
	if hwnd != 0 {
		err = closeMediaWindow(hwnd)
	}
	if cb != nil {
		cb(st)
	}
	return err
}

// ClearActive clears the active session state without closing any OS window.
func (m *Manager) ClearActive() {
	m.mu.Lock()
	if m.activeAppID == "" && m.activeHwnd == 0 && !m.controllerMode {
		m.mu.Unlock()
		return
	}
	m.activeAppID = ""
	m.activeAppName = ""
	m.activeLaunchMode = ""
	m.activeHwnd = 0
	m.launchedAt = time.Time{}
	m.controllerMode = false
	st := m.sessionLocked()
	cb := m.onState
	m.mu.Unlock()

	if cb != nil {
		cb(st)
	}
}

// buildPackageFamilyName converts a full Appx package name (e.g. Name_1.0.0.0_x64__PublisherId)
// into its PackageFamilyName (Name_PublisherId).
func buildPackageFamilyName(fullPkgName string) string {
	s := strings.TrimSpace(fullPkgName)
	first := strings.IndexByte(s, '_')
	last := strings.LastIndexByte(s, '_')
	if first <= 0 || last <= first || last >= len(s)-1 {
		return ""
	}
	return s[:first] + "_" + s[last+1:]
}

// parseAppxAppID extracts the first <Application Id="..."> attribute from an AppxManifest.xml payload.
func parseAppxAppID(raw []byte) string {
	var doc struct {
		Applications struct {
			Application []struct {
				ID string `xml:"Id,attr"`
			} `xml:"Application"`
		} `xml:"Applications"`
	}
	if err := xml.Unmarshal(raw, &doc); err != nil {
		return ""
	}
	for _, app := range doc.Applications.Application {
		id := strings.TrimSpace(app.ID)
		if id != "" {
			return id
		}
	}
	return ""
}
