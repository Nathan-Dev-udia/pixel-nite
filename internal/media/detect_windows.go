//go:build windows

package media

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"pixelnite/internal/launcher"
	"pixelnite/internal/winproc"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

var (
	user32               = windows.NewLazySystemDLL("user32.dll")
	procEnumWindows      = user32.NewProc("EnumWindows")
	procGetWindow        = user32.NewProc("GetWindow")
	procGetWindowRect    = user32.NewProc("GetWindowRect")
	procIsWindowVisible  = user32.NewProc("IsWindowVisible")
	procIsIconic         = user32.NewProc("IsIconic")
	procPostMessageW     = user32.NewProc("PostMessageW")
	procKeybdEvent       = user32.NewProc("keybd_event")
)

const (
	gwOwner       = 4
	wmClose       = 0x0010
	vkF11         = 0x7A
	vkLWin        = 0x5B
	vkShift       = 0x10
	vkReturn      = 0x0D
	keyEventKeyUp = 0x0002
)

type rect struct {
	left   int32
	top    int32
	right  int32
	bottom int32
}

func detectCatalogApps(base []AppInfo) []AppInfo {
	out := make([]AppInfo, len(base))
	copy(out, base)

	edgePath := detectEdgeExecutable()

	for i := range out {
		switch out[i].ID {
		case "ondapixel":
			out[i].Installed = true
			out[i].InstallSource = "builtin"
			out[i].CanLaunch = true
			out[i].InstallDetail = "Integrado nativamente ao Pixelnite — 100% navegável pelo controle"
		case "netflix":
			if aumid := detectNetflixStoreAUMID(); aumid != "" {
				out[i].Installed = true
				out[i].InstallSource = "msstore"
				out[i].AUMID = aumid
				out[i].CanLaunch = true
				out[i].InstallDetail = "App da Microsoft Store detectado — abre em tela cheia"
			} else if edgePath != "" {
				out[i].Installed = false
				out[i].InstallSource = "edge_app"
				out[i].CanLaunch = true
				out[i].InstallDetail = "App não instalado — abre em tela cheia via Microsoft Edge (PlayReady 1080p/4K)"
			} else {
				out[i].Installed = false
				out[i].InstallSource = "browser"
				out[i].CanLaunch = true
				out[i].InstallDetail = "App e Edge não encontrados — abre no navegador padrão"
			}
		}
	}

	return out
}

func detectNetflixStoreAUMID() string {
	const pkgsKeyPath = `Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages`
	k, err := registry.OpenKey(registry.CURRENT_USER, pkgsKeyPath, registry.ENUMERATE_SUB_KEYS)
	if err != nil {
		return ""
	}
	defer k.Close()

	names, err := k.ReadSubKeyNames(-1)
	if err != nil {
		return ""
	}

	for _, fullName := range names {
		if !strings.HasPrefix(strings.ToLower(fullName), "4df9e0f8.netflix_") {
			continue
		}
		family := buildPackageFamilyName(fullName)
		if family == "" {
			continue
		}

		appID := "Netflix.App"
		subKey, sErr := registry.OpenKey(registry.CURRENT_USER, pkgsKeyPath+`\`+fullName, registry.QUERY_VALUE)
		if sErr == nil {
			rootFolder, _, vErr := subKey.GetStringValue("PackageRootFolder")
			subKey.Close()
			if vErr == nil && strings.TrimSpace(rootFolder) != "" {
				manifestPath := filepath.Join(strings.TrimSpace(rootFolder), "AppxManifest.xml")
				if raw, rErr := os.ReadFile(manifestPath); rErr == nil {
					if parsed := parseAppxAppID(raw); parsed != "" {
						appID = parsed
					}
				}
			}
		}

		return family + "!" + appID
	}

	return ""
}

func detectEdgeExecutable() string {
	candidates := []string{
		`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`,
		`C:\Program Files\Microsoft\Edge\Application\msedge.exe`,
	}
	if localAppData := os.Getenv("LOCALAPPDATA"); localAppData != "" {
		candidates = append(candidates, filepath.Join(localAppData, "Microsoft", "Edge", "Application", "msedge.exe"))
	}
	for _, p := range candidates {
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			return p
		}
	}

	k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe`, registry.QUERY_VALUE)
	if err == nil {
		defer k.Close()
		val, _, vErr := k.GetStringValue("")
		if vErr == nil {
			val = strings.Trim(strings.TrimSpace(val), `"`)
			if val != "" {
				if info, sErr := os.Stat(val); sErr == nil && !info.IsDir() {
					return val
				}
			}
		}
	}
	return ""
}

func launchMediaApp(app AppInfo) (string, error) {
	if app.Installed && strings.TrimSpace(app.AUMID) != "" {
		target := `shell:AppsFolder\` + strings.TrimSpace(app.AUMID)
		cmd := exec.Command("explorer.exe", target)
		winproc.HideWindow(cmd)
		if err := cmd.Start(); err != nil {
			return "", fmt.Errorf("falha ao iniciar %s: %w", app.Name, err)
		}
		return "msstore", nil
	}

	webURL := strings.TrimSpace(app.WebURL)
	if webURL == "" {
		return "", errors.New("URL do app de mídia não configurada")
	}

	if edge := detectEdgeExecutable(); edge != "" {
		cmd := exec.Command(edge, "--app="+webURL, "--start-fullscreen")
		winproc.HideWindow(cmd)
		if err := cmd.Start(); err != nil {
			return "", fmt.Errorf("falha ao iniciar Microsoft Edge: %w", err)
		}
		return "edge_fullscreen", nil
	}

	cmd := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", webURL)
	winproc.HideWindow(cmd)
	if err := cmd.Start(); err != nil {
		return "", fmt.Errorf("falha ao abrir navegador padrão: %w", err)
	}
	return "browser", nil
}

func openStoreURI(uri string) error {
	clean := strings.TrimSpace(uri)
	lower := strings.ToLower(clean)
	if !strings.HasPrefix(lower, "ms-windows-store://") && !strings.HasPrefix(lower, "https://") {
		return fmt.Errorf("URI de loja inválido: %s", clean)
	}
	cmd := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", clean)
	winproc.HideWindow(cmd)
	return cmd.Start()
}

func isMediaWindowAlive(hwnd uintptr) bool {
	return launcher.IsReturnableWindowAlive(hwnd)
}

func isCandidateMediaWindow(hwnd uintptr, lowerHint string, selfPID uint32) bool {
	if hwnd == 0 || launcher.IsShellOrSystemWindow(hwnd) {
		return false
	}
	pid := launcher.GetWindowPID(hwnd)
	if pid == 0 || pid == selfPID {
		return false
	}
	owner, _, _ := procGetWindow.Call(hwnd, gwOwner)
	if owner != 0 {
		return false
	}
	iconic, _, _ := procIsIconic.Call(hwnd)
	vis, _, _ := procIsWindowVisible.Call(hwnd)
	if iconic == 0 && vis == 0 {
		return false
	}
	if vis != 0 && iconic == 0 {
		var r rect
		ok, _, _ := procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
		if ok == 0 || (r.right-r.left) < 200 || (r.bottom-r.top) < 150 {
			return false
		}
	}
	title := strings.ToLower(strings.TrimSpace(launcher.GetWindowTitle(hwnd)))
	if title == "" {
		return false
	}
	return strings.Contains(title, lowerHint)
}

func snapshotMediaWindows(titleHint string) map[uintptr]bool {
	out := make(map[uintptr]bool)
	lowerHint := strings.ToLower(strings.TrimSpace(titleHint))
	if lowerHint == "" {
		return out
	}
	selfPID := uint32(os.Getpid())
	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		if isCandidateMediaWindow(hwnd, lowerHint, selfPID) {
			out[hwnd] = true
		}
		return 1
	})
	procEnumWindows.Call(cb, 0)
	return out
}

func findMediaWindow(titleHint string, preExisting map[uintptr]bool) uintptr {
	lowerHint := strings.ToLower(strings.TrimSpace(titleHint))
	if lowerHint == "" {
		return 0
	}
	selfPID := uint32(os.Getpid())
	var fresh uintptr
	var existing uintptr
	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		if !isCandidateMediaWindow(hwnd, lowerHint, selfPID) {
			return 1
		}
		if !preExisting[hwnd] {
			fresh = hwnd
			return 0
		}
		if existing == 0 {
			existing = hwnd
		}
		return 1
	})
	procEnumWindows.Call(cb, 0)
	if fresh != 0 {
		return fresh
	}
	return existing
}

func ensureMediaWindowFullscreen(hwnd uintptr) {
	time.Sleep(600 * time.Millisecond)
	if hwnd == 0 || !isMediaWindowAlive(hwnd) {
		return
	}
	if launcher.IsWindowFullscreenLike(hwnd) {
		return
	}
	launcher.BringWindowToForeground(hwnd)
	time.Sleep(80 * time.Millisecond)

	className := launcher.GetWindowClassName(hwnd)
	if className == "ApplicationFrameWindow" {
		// UWP fullscreen toggle: Win + Shift + Enter
		procKeybdEvent.Call(vkLWin, 0, 0, 0)
		procKeybdEvent.Call(vkShift, 0, 0, 0)
		procKeybdEvent.Call(vkReturn, 0, 0, 0)
		procKeybdEvent.Call(vkReturn, 0, keyEventKeyUp, 0)
		procKeybdEvent.Call(vkShift, 0, keyEventKeyUp, 0)
		procKeybdEvent.Call(vkLWin, 0, keyEventKeyUp, 0)
		return
	}

	// Edge / Edge app window fullscreen toggle: F11
	procKeybdEvent.Call(vkF11, 0, 0, 0)
	procKeybdEvent.Call(vkF11, 0, keyEventKeyUp, 0)
}

// closeMediaWindow sends WM_CLOSE gracefully. It never terminates shared host processes
// such as msedge.exe, applicationframehost.exe, or explorer.exe.
func closeMediaWindow(hwnd uintptr) error {
	if hwnd == 0 || !isMediaWindowAlive(hwnd) {
		return nil
	}
	r, _, err := procPostMessageW.Call(hwnd, wmClose, 0, 0)
	if r == 0 && err != nil && err != syscall.Errno(0) {
		return err
	}
	return nil
}
