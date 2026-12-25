package plugins

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/winproc"
)

// PluginHooks lists relative script paths triggered on game lifecycle events.
type PluginHooks struct {
	OnBeforeLaunch string `json:"onBeforeLaunch,omitempty"`
	OnAfterExit    string `json:"onAfterExit,omitempty"`
}

// PluginManifest defines a community plugin manifest stored in manifest.json.
type PluginManifest struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Version     string      `json:"version"`
	Author      string      `json:"author"`
	Description string      `json:"description"`
	Enabled     bool        `json:"enabled"`
	Hooks       PluginHooks `json:"hooks"`
}

// PluginInfo pairs a parsed manifest with its on-disk folder.
type PluginInfo struct {
	PluginManifest
	Dir string `json:"dir"`
}

// GlobalScripts stores user PowerShell scripts run before/after every game.
type GlobalScripts struct {
	PreLaunchScript string `json:"preLaunchScript"`
	PostExitScript  string `json:"postExitScript"`
}

// HookContext carries runtime game metadata exposed to scripts via PIXELNITE_* env vars.
type HookContext struct {
	GameID          string
	GameTitle       string
	ExecutablePath  string
	WorkingDir      string
	Platform        string
	DurationSeconds int64
}

// ScriptLogEntry records the result of a hook or plugin script execution.
type ScriptLogEntry struct {
	Timestamp  string `json:"timestamp"`
	Event      string `json:"event"`
	Source     string `json:"source"`
	GameTitle  string `json:"gameTitle"`
	Success    bool   `json:"success"`
	DurationMs int64  `json:"durationMs"`
	Output     string `json:"output"`
	Error      string `json:"error,omitempty"`
}

const (
	maxLogEntries = 50
	hookTimeout   = 25 * time.Second
)

// Manager discovers community plugins, stores global scripts, and runs PowerShell hooks safely.
type Manager struct {
	mu                sync.RWMutex
	pluginsDir        string
	globalScriptsPath string
	global            GlobalScripts
	logs              []ScriptLogEntry
}

// NewManager opens or initializes the default plugins manager under %AppData%/pixelnite/.
func NewManager() (*Manager, error) {
	cfgDir, err := os.UserConfigDir()
	if err != nil {
		cfgDir = "."
	}
	base := filepath.Join(cfgDir, "pixelnite")
	return NewManagerAt(filepath.Join(base, "plugins"), filepath.Join(base, "global-scripts.json"))
}

// NewManagerAt initializes a manager at custom paths (useful for tests).
func NewManagerAt(pluginsDir, globalScriptsPath string) (*Manager, error) {
	if err := os.MkdirAll(pluginsDir, 0o755); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(globalScriptsPath), 0o755); err != nil {
		return nil, err
	}
	m := &Manager{
		pluginsDir:        pluginsDir,
		globalScriptsPath: globalScriptsPath,
		logs:              []ScriptLogEntry{},
	}
	_ = m.loadGlobal()
	return m, nil
}

// Dir returns the plugins directory on disk.
func (m *Manager) Dir() string {
	return m.pluginsDir
}

func (m *Manager) loadGlobal() error {
	raw, err := os.ReadFile(m.globalScriptsPath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		return nil
	}
	return json.Unmarshal(raw, &m.global)
}

func (m *Manager) saveGlobalLocked() error {
	raw, err := json.MarshalIndent(m.global, "", "  ")
	if err != nil {
		return err
	}
	tmp := m.globalScriptsPath + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, m.globalScriptsPath)
}

// GetGlobalScripts returns saved global pre/post-launch PowerShell scripts.
func (m *Manager) GetGlobalScripts() GlobalScripts {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.global
}

// SaveGlobalScripts persists global pre/post-launch PowerShell scripts.
func (m *Manager) SaveGlobalScripts(s GlobalScripts) (GlobalScripts, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.global = GlobalScripts{
		PreLaunchScript: strings.TrimSpace(s.PreLaunchScript),
		PostExitScript:  strings.TrimSpace(s.PostExitScript),
	}
	if err := m.saveGlobalLocked(); err != nil {
		return GlobalScripts{}, err
	}
	return m.global, nil
}

// ListPlugins scans pluginsDir for subdirectories containing manifest.json.
func (m *Manager) ListPlugins() []PluginInfo {
	entries, err := os.ReadDir(m.pluginsDir)
	if err != nil {
		return []PluginInfo{}
	}
	out := make([]PluginInfo, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		dir := filepath.Join(m.pluginsDir, entry.Name())
		manifestPath := filepath.Join(dir, "manifest.json")
		raw, rErr := os.ReadFile(manifestPath)
		if rErr != nil {
			continue
		}
		var man PluginManifest
		if json.Unmarshal(raw, &man) != nil {
			continue
		}
		if strings.TrimSpace(man.ID) == "" {
			man.ID = entry.Name()
		}
		if strings.TrimSpace(man.Name) == "" {
			man.Name = man.ID
		}
		out = append(out, PluginInfo{
			PluginManifest: man,
			Dir:            dir,
		})
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out
}

// SetPluginEnabled toggles enabled state in the plugin's manifest.json.
func (m *Manager) SetPluginEnabled(id string, enabled bool) error {
	for _, p := range m.ListPlugins() {
		if p.ID != id {
			continue
		}
		man := p.PluginManifest
		man.Enabled = enabled
		raw, err := json.MarshalIndent(man, "", "  ")
		if err != nil {
			return err
		}
		return os.WriteFile(filepath.Join(p.Dir, "manifest.json"), raw, 0o644)
	}
	return errors.New("plugin não encontrado")
}

// DeletePlugin deletes the plugin folder from disk.
func (m *Manager) DeletePlugin(id string) error {
	for _, p := range m.ListPlugins() {
		if p.ID == id {
			return os.RemoveAll(p.Dir)
		}
	}
	return errors.New("plugin não encontrado")
}

// InstallTemplate creates a ready-to-use community plugin starter folder.
func (m *Manager) InstallTemplate(templateID string) (PluginInfo, error) {
	var (
		folder string
		man    PluginManifest
		files  map[string]string
	)
	switch strings.ToLower(strings.TrimSpace(templateID)) {
	case "save-backup":
		folder = "save-backup"
		man = PluginManifest{
			ID:          "save-backup",
			Name:        "Backup Automático de Saves",
			Version:     "1.0.0",
			Author:      "Pixelnite",
			Description: "Compacta saves configurados em .zip ao fechar o jogo (edite after.ps1 para apontar suas pastas).",
			Enabled:     true,
			Hooks: PluginHooks{
				OnAfterExit: "after.ps1",
			},
		}
		files = map[string]string{
			"after.ps1": `# Variáveis disponíveis: $env:PIXELNITE_GAME_TITLE, $env:PIXELNITE_GAME_DIR, $env:PIXELNITE_DURATION_SEC
$backupRoot = Join-Path $env:APPDATA "pixelnite\save-backups"
New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$safeTitle = ($env:PIXELNITE_GAME_TITLE -replace '[^a-zA-Z0-9_-]', '_')
Write-Output "[$safeTitle] Hook de backup executado após $($env:PIXELNITE_DURATION_SEC)s (destino: $backupRoot\$safeTitle-$stamp.zip)."
# Exemplo real:
# Compress-Archive -Path "$env:USERPROFILE\Documents\My Games\$env:PIXELNITE_GAME_TITLE\*" -DestinationPath "$backupRoot\$safeTitle-$stamp.zip" -Force
`,
		}
	case "power-plan":
		folder = "power-plan"
		man = PluginManifest{
			ID:          "power-plan",
			Name:        "Plano de Energia / Performance",
			Version:     "1.0.0",
			Author:      "Pixelnite",
			Description: "Ativa o plano Alto Desempenho antes de abrir o jogo e restaura Equilibrado ao sair.",
			Enabled:     true,
			Hooks: PluginHooks{
				OnBeforeLaunch: "before.ps1",
				OnAfterExit:    "after.ps1",
			},
		}
		files = map[string]string{
			"before.ps1": `# Ativa plano de energia Alto Desempenho (GUID padrão do Windows)
powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c 2>$null
Write-Output "Plano Alto Desempenho ativado para $env:PIXELNITE_GAME_TITLE"
`,
			"after.ps1": `# Restaura plano de energia Equilibrado (GUID padrão do Windows)
powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e 2>$null
Write-Output "Plano Equilibrado restaurado após $env:PIXELNITE_GAME_TITLE"
`,
		}
	case "custom-sample":
		folder = "meu-plugin"
		man = PluginManifest{
			ID:          "meu-plugin",
			Name:        "Meu Plugin Personalizado",
			Version:     "1.0.0",
			Author:      "Você",
			Description: "Modelo limpo com scripts before.ps1 e after.ps1 documentando todas as variáveis PIXELNITE_*.",
			Enabled:     true,
			Hooks: PluginHooks{
				OnBeforeLaunch: "before.ps1",
				OnAfterExit:    "after.ps1",
			},
		}
		files = map[string]string{
			"before.ps1": `# Variáveis:
# $env:PIXELNITE_EVENT         ("before_launch" | "after_exit")
# $env:PIXELNITE_GAME_ID
# $env:PIXELNITE_GAME_TITLE
# $env:PIXELNITE_GAME_EXE
# $env:PIXELNITE_GAME_DIR
# $env:PIXELNITE_PLATFORM
Write-Output "Iniciando $env:PIXELNITE_GAME_TITLE ($env:PIXELNITE_PLATFORM)"
`,
			"after.ps1": `# $env:PIXELNITE_DURATION_SEC contém o tempo da sessão em segundos
Write-Output "Encerrado $env:PIXELNITE_GAME_TITLE após $env:PIXELNITE_DURATION_SEC segundos"
`,
		}
	default:
		return PluginInfo{}, errors.New("modelo de plugin desconhecido")
	}

	dir := filepath.Join(m.pluginsDir, folder)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return PluginInfo{}, err
	}
	raw, err := json.MarshalIndent(man, "", "  ")
	if err != nil {
		return PluginInfo{}, err
	}
	if err := os.WriteFile(filepath.Join(dir, "manifest.json"), raw, 0o644); err != nil {
		return PluginInfo{}, err
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			return PluginInfo{}, err
		}
	}
	return PluginInfo{PluginManifest: man, Dir: dir}, nil
}

// GetLogs returns the most recent script/plugin execution logs (newest first).
func (m *Manager) GetLogs() []ScriptLogEntry {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]ScriptLogEntry, len(m.logs))
	copy(out, m.logs)
	return out
}

// ClearLogs empties the in-memory execution log buffer.
func (m *Manager) ClearLogs() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.logs = []ScriptLogEntry{}
}

func (m *Manager) recordLog(entry ScriptLogEntry) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.logs = append([]ScriptLogEntry{entry}, m.logs...)
	if len(m.logs) > maxLogEntries {
		m.logs = m.logs[:maxLogEntries]
	}
}

func (m *Manager) runPowerShell(event, source string, ctx HookContext, script string, filePath string) ScriptLogEntry {
	start := time.Now()
	entry := ScriptLogEntry{
		Timestamp: start.Format(time.RFC3339),
		Event:     event,
		Source:    source,
		GameTitle: ctx.GameTitle,
	}

	execCtx, cancel := context.WithTimeout(context.Background(), hookTimeout)
	defer cancel()

	var args []string
	if filePath != "" {
		args = []string{"-NoProfile", "-ExecutionPolicy", "Bypass", "-File", filePath}
	} else {
		args = []string{"-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script}
	}

	cmd := exec.CommandContext(execCtx, "powershell.exe", args...)
	winproc.HideWindow(cmd)
	cmd.Env = append(
		os.Environ(),
		"PIXELNITE_EVENT="+event,
		"PIXELNITE_GAME_ID="+ctx.GameID,
		"PIXELNITE_GAME_TITLE="+ctx.GameTitle,
		"PIXELNITE_GAME_EXE="+ctx.ExecutablePath,
		"PIXELNITE_GAME_DIR="+ctx.WorkingDir,
		"PIXELNITE_PLATFORM="+ctx.Platform,
		fmt.Sprintf("PIXELNITE_DURATION_SEC=%d", ctx.DurationSeconds),
	)

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	entry.DurationMs = time.Since(start).Milliseconds()
	entry.Output = strings.TrimSpace(stdout.String())
	if err != nil {
		entry.Success = false
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		entry.Error = msg
	} else {
		entry.Success = true
		if s := strings.TrimSpace(stderr.String()); s != "" && entry.Output == "" {
			entry.Output = s
		}
	}
	m.recordLog(entry)
	return entry
}

// RunHook runs enabled plugins, global script, and per-game script for event ("before_launch" | "after_exit").
func (m *Manager) RunHook(event string, ctx HookContext, gameScript string) {
	for _, p := range m.ListPlugins() {
		if !p.Enabled {
			continue
		}
		rel := ""
		if event == "before_launch" {
			rel = strings.TrimSpace(p.Hooks.OnBeforeLaunch)
		} else if event == "after_exit" {
			rel = strings.TrimSpace(p.Hooks.OnAfterExit)
		}
		if rel == "" {
			continue
		}
		target := filepath.Join(p.Dir, rel)
		if _, err := os.Stat(target); err == nil {
			m.runPowerShell(event, "plugin:"+p.Name, ctx, "", target)
		}
	}

	g := m.GetGlobalScripts()
	globalScript := ""
	if event == "before_launch" {
		globalScript = strings.TrimSpace(g.PreLaunchScript)
	} else if event == "after_exit" {
		globalScript = strings.TrimSpace(g.PostExitScript)
	}
	if globalScript != "" {
		m.runPowerShell(event, "global", ctx, globalScript, "")
	}

	if gs := strings.TrimSpace(gameScript); gs != "" {
		m.runPowerShell(event, "game:"+ctx.GameTitle, ctx, gs, "")
	}
}

// TestPlugin executes one hook of a plugin with dummy context for quick verification.
func (m *Manager) TestPlugin(id, hook string) (ScriptLogEntry, error) {
	for _, p := range m.ListPlugins() {
		if p.ID != id {
			continue
		}
		rel := ""
		event := hook
		switch hook {
		case "before_launch", "onBeforeLaunch":
			rel = strings.TrimSpace(p.Hooks.OnBeforeLaunch)
			event = "before_launch"
		case "after_exit", "onAfterExit":
			rel = strings.TrimSpace(p.Hooks.OnAfterExit)
			event = "after_exit"
		default:
			if strings.TrimSpace(p.Hooks.OnBeforeLaunch) != "" {
				rel = strings.TrimSpace(p.Hooks.OnBeforeLaunch)
				event = "before_launch"
			} else {
				rel = strings.TrimSpace(p.Hooks.OnAfterExit)
				event = "after_exit"
			}
		}
		if rel == "" {
			return ScriptLogEntry{}, errors.New("este plugin não possui script configurado para este evento")
		}
		target := filepath.Join(p.Dir, rel)
		if _, err := os.Stat(target); err != nil {
			return ScriptLogEntry{}, errors.New("arquivo de script não encontrado: " + rel)
		}
		entry := m.runPowerShell(event, "plugin:"+p.Name, HookContext{
			GameID:          "test-game",
			GameTitle:       "Jogo Teste",
			ExecutablePath:  `C:\Jogos\teste.exe`,
			WorkingDir:      `C:\Jogos`,
			Platform:        "PC",
			DurationSeconds: 120,
		}, "", target)
		return entry, nil
	}
	return ScriptLogEntry{}, errors.New("plugin não encontrado")
}
