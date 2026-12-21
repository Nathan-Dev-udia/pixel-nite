package inputbridge

import (
	"bufio"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
)

// ControllerTelemetry holds battery and connection details reported by the sidecar.
type ControllerTelemetry struct {
	Name           string `json:"name"`
	Kind           string `json:"kind"` // "ds4" | "xinput"
	BatteryPercent int    `json:"batteryPercent"`
	BatteryLabel   string `json:"batteryLabel"`
	IsCharging     bool   `json:"isCharging"`
	IsWired        bool   `json:"isWired"`
}

type sidecarEvent struct {
	Type        string                `json:"type"`
	Action      string                `json:"action"`
	GameID      string                `json:"gameId"`
	Controller  string                `json:"controller"`
	Source      string                `json:"source"`
	Message     string                `json:"message"`
	Controllers []ControllerTelemetry `json:"controllers"`
}

// Status describes the controller emulation environment and active session.
type Status struct {
	ViGEmInstalled   bool   `json:"vigemInstalled"`
	HidHideInstalled bool   `json:"hidHideInstalled"`
	SidecarAvailable bool   `json:"sidecarAvailable"`
	SidecarPath      string `json:"sidecarPath"`
	ActiveGameID     string `json:"activeGameId"`
	Mode             string `json:"mode"` // "idle" | "emulating" | "unavailable"
	Message          string `json:"message"`
}

type command struct {
	Action string `json:"action"` // "start" | "stop"
	GameID string `json:"gameId"`
	Target string `json:"target"` // "xbox360"
}

// Manager supervises the optional input-bridge sidecar process (DS4 HID -> ViGEmBus + telemetry).
type Manager struct {
	mu              sync.Mutex
	cmd             *exec.Cmd
	stdin           io.WriteCloser
	status          Status
	controllers     []ControllerTelemetry
	onStatusFunc    func(Status)
	onTelemetryFunc func([]ControllerTelemetry)
	onHomeFunc      func(string)
	onNavFunc       func(string)
}

// NewManager creates a bridge manager and probes the local system.
func NewManager(onStatus func(Status), onTelemetry func([]ControllerTelemetry), onHome func(string), onNav func(string)) *Manager {
	m := &Manager{
		controllers:     []ControllerTelemetry{},
		onStatusFunc:    onStatus,
		onTelemetryFunc: onTelemetry,
		onHomeFunc:      onHome,
		onNavFunc:       onNav,
	}
	m.Refresh()
	return m
}

// Status returns a snapshot of the current bridge state.
func (m *Manager) Status() Status {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.status
}

// Controllers returns the latest controller battery/connection telemetry snapshot.
func (m *Manager) Controllers() []ControllerTelemetry {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]ControllerTelemetry, len(m.controllers))
	copy(out, m.controllers)
	return out
}

// StartBackgroundMonitor starts the sidecar so battery telemetry and Home/Guide button work even without an active game.
func (m *Manager) StartBackgroundMonitor() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.status.SidecarAvailable {
		return
	}
	_ = m.ensureSidecarLocked()
}

// Refresh re-checks Windows driver services and sidecar availability.
func (m *Manager) Refresh() Status {
	vigem := isWindowsServicePresent("ViGEmBus")
	hidhide := isWindowsServicePresent("HidHide")
	sidecarPath := findSidecarPath()

	m.mu.Lock()
	activeID := m.status.ActiveGameID
	mode := "idle"
	msg := "Pronto para emular controle Xbox 360"

	switch {
	case !vigem && sidecarPath == "":
		mode = "unavailable"
		msg = "ViGEmBus não detectado e sidecar ainda não compilado"
	case !vigem:
		mode = "unavailable"
		msg = "Instale o driver ViGEmBus para habilitar controle virtual Xbox 360"
	case sidecarPath == "":
		mode = "unavailable"
		msg = "ViGEmBus detectado! Falta o sidecar input-bridge"
	case activeID != "":
		mode = "emulating"
		msg = "Emulando controle Xbox 360 para o jogo ativo"
	}

	m.status = Status{
		ViGEmInstalled:   vigem,
		HidHideInstalled: hidhide,
		SidecarAvailable: sidecarPath != "",
		SidecarPath:      sidecarPath,
		ActiveGameID:     activeID,
		Mode:             mode,
		Message:          msg,
	}
	snapshot := m.status
	m.mu.Unlock()

	if m.onStatusFunc != nil {
		m.onStatusFunc(snapshot)
	}
	return snapshot
}

// StartForGame enables virtual Xbox 360 emulation for a launched game.
// If the driver or sidecar is missing, it updates status cleanly without blocking game launch.
func (m *Manager) StartForGame(gameID string) {
	m.mu.Lock()
	if !m.status.SidecarAvailable || !m.status.ViGEmInstalled {
		m.status.ActiveGameID = ""
		m.mu.Unlock()
		return
	}

	if err := m.ensureSidecarLocked(); err != nil {
		m.status.Mode = "unavailable"
		m.status.Message = "Falha ao iniciar sidecar: " + err.Error()
		snapshot := m.status
		m.mu.Unlock()
		if m.onStatusFunc != nil {
			m.onStatusFunc(snapshot)
		}
		return
	}

	_ = m.sendLocked(command{
		Action: "start",
		GameID: gameID,
		Target: "xbox360",
	})

	m.status.ActiveGameID = gameID
	m.status.Mode = "emulating"
	m.status.Message = "Emulando controle Xbox 360"
	snapshot := m.status
	m.mu.Unlock()

	if m.onStatusFunc != nil {
		m.onStatusFunc(snapshot)
	}
}

// Stop disables virtual controller emulation for the given game.
func (m *Manager) Stop(gameID string) {
	m.mu.Lock()
	if m.status.ActiveGameID != "" && m.status.ActiveGameID != gameID {
		m.mu.Unlock()
		return
	}
	if m.stdin != nil {
		_ = m.sendLocked(command{
			Action: "stop",
			GameID: gameID,
		})
	}
	m.status.ActiveGameID = ""
	if m.status.ViGEmInstalled && m.status.SidecarAvailable {
		m.status.Mode = "idle"
		m.status.Message = "Pronto para emular controle Xbox 360"
	}
	snapshot := m.status
	m.mu.Unlock()

	if m.onStatusFunc != nil {
		m.onStatusFunc(snapshot)
	}
}

// Shutdown terminates the sidecar process on app exit.
func (m *Manager) Shutdown() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.stdin != nil {
		_ = m.stdin.Close()
		m.stdin = nil
	}
	if m.cmd != nil && m.cmd.Process != nil {
		_ = m.cmd.Process.Kill()
		m.cmd = nil
	}
}

func (m *Manager) ensureSidecarLocked() error {
	if m.cmd != nil && m.cmd.Process != nil && m.stdin != nil {
		return nil
	}
	cmd := exec.Command(m.status.SidecarPath)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return err
	}
	if err := cmd.Start(); err != nil {
		_ = stdin.Close()
		_ = stdout.Close()
		return err
	}
	m.cmd = cmd
	m.stdin = stdin

	go m.readSidecarOutput(stdout)
	go func() {
		_ = cmd.Wait()
		m.mu.Lock()
		if m.cmd == cmd {
			m.cmd = nil
			m.stdin = nil
			m.status.ActiveGameID = ""
		}
		m.mu.Unlock()
	}()
	return nil
}

func (m *Manager) readSidecarOutput(stdout io.ReadCloser) {
	scanner := bufio.NewScanner(stdout)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var evt sidecarEvent
		if err := json.Unmarshal([]byte(line), &evt); err != nil {
			continue
		}

		if evt.Type == "telemetry" {
			controllers := evt.Controllers
			if controllers == nil {
				controllers = []ControllerTelemetry{}
			}
			m.mu.Lock()
			m.controllers = make([]ControllerTelemetry, len(controllers))
			copy(m.controllers, controllers)
			cb := m.onTelemetryFunc
			m.mu.Unlock()
			if cb != nil {
				cb(controllers)
			}
			continue
		}

		if evt.Type == "home_pressed" {
			m.mu.Lock()
			cb := m.onHomeFunc
			m.mu.Unlock()
			if cb != nil {
				cb(evt.Source)
			}
			continue
		}

		if evt.Type == "nav" && evt.Action != "" {
			m.mu.Lock()
			cb := m.onNavFunc
			m.mu.Unlock()
			if cb != nil {
				cb(evt.Action)
			}
			continue
		}

		m.mu.Lock()
		switch evt.Type {
		case "started":
			m.status.Mode = "emulating"
			m.status.ActiveGameID = evt.GameID
			if evt.Message != "" {
				m.status.Message = evt.Message
			}
		case "stopped":
			m.status.ActiveGameID = ""
			m.status.Mode = "idle"
			m.status.Message = "Pronto para emular controle Xbox 360"
		case "warning", "error":
			if evt.Message != "" {
				m.status.Message = evt.Message
			}
			if evt.Type == "warning" {
				m.status.Mode = "idle"
				m.status.ActiveGameID = ""
			}
		}
		snapshot := m.status
		m.mu.Unlock()

		if m.onStatusFunc != nil {
			m.onStatusFunc(snapshot)
		}
	}
}

func (m *Manager) sendLocked(c command) error {
	if m.stdin == nil {
		return nil
	}
	payload, err := json.Marshal(c)
	if err != nil {
		return err
	}
	_, err = m.stdin.Write(append(payload, '\n'))
	return err
}

func isWindowsServicePresent(serviceName string) bool {
	cmd := exec.Command("sc.exe", "query", serviceName)
	out, err := cmd.Output()
	if err != nil {
		return false
	}
	text := strings.ToUpper(string(out))
	return strings.Contains(text, "SERVICE_NAME")
}

func findSidecarPath() string {
	candidates := []string{
		filepath.Join("sidecar", "bin", "Pixelnite.InputBridge.exe"),
		filepath.Join("sidecar", "Pixelnite.InputBridge.exe"),
		filepath.Join("sidecar", "input-bridge.exe"),
		"Pixelnite.InputBridge.exe",
		"input-bridge.exe",
	}
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		candidates = append([]string{
			filepath.Join(dir, "sidecar", "bin", "Pixelnite.InputBridge.exe"),
			filepath.Join(dir, "sidecar", "Pixelnite.InputBridge.exe"),
			filepath.Join(dir, "sidecar", "input-bridge.exe"),
			filepath.Join(dir, "Pixelnite.InputBridge.exe"),
			filepath.Join(dir, "input-bridge.exe"),
		}, candidates...)
	}
	for _, p := range candidates {
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			return p
		}
	}
	return ""
}
