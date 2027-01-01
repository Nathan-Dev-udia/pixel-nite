//go:build windows

package uninstaller

import (
	"fmt"
	"os"
	"os/exec"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows/registry"

	"pixelnite/internal/library"
)

var (
	shell32DLL    = syscall.NewLazyDLL("shell32.dll")
	shellExecuteW = shell32DLL.NewProc("ShellExecuteW")
)

const swShowNormal = 1

// ReadWindowsUninstallEntries reads Uninstall entries from HKCU, HKLM, and WOW6432Node.
func ReadWindowsUninstallEntries() []RegistryEntry {
	type rootKey struct {
		root registry.Key
		path string
	}
	roots := []rootKey{
		{registry.CURRENT_USER, `SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall`},
		{registry.LOCAL_MACHINE, `SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall`},
		{registry.LOCAL_MACHINE, `SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall`},
	}

	var entries []RegistryEntry
	for _, rk := range roots {
		parent, err := registry.OpenKey(rk.root, rk.path, registry.ENUMERATE_SUB_KEYS|registry.QUERY_VALUE)
		if err != nil {
			continue
		}
		subNames, err := parent.ReadSubKeyNames(-1)
		_ = parent.Close()
		if err != nil {
			continue
		}
		for _, subName := range subNames {
			k, err := registry.OpenKey(rk.root, rk.path+`\`+subName, registry.QUERY_VALUE)
			if err != nil {
				continue
			}
			uninst, _, _ := k.GetStringValue("UninstallString")
			uninst = strings.TrimSpace(uninst)
			if uninst == "" {
				_ = k.Close()
				continue
			}
			displayName, _, _ := k.GetStringValue("DisplayName")
			installLoc, _, _ := k.GetStringValue("InstallLocation")
			_ = k.Close()

			entries = append(entries, RegistryEntry{
				DisplayName:     strings.TrimSpace(displayName),
				InstallLocation: strings.TrimSpace(installLoc),
				UninstallString: uninst,
			})
		}
	}
	return entries
}

func quoteShellArg(arg string) string {
	if arg == "" {
		return `""`
	}
	if strings.ContainsAny(arg, " \t\"") {
		return `"` + strings.ReplaceAll(arg, `"`, `\"`) + `"`
	}
	return arg
}

func shellExecute(exe string, args []string, workingDir string) error {
	verbPtr, err := syscall.UTF16PtrFromString("open")
	if err != nil {
		return err
	}
	filePtr, err := syscall.UTF16PtrFromString(exe)
	if err != nil {
		return err
	}

	var paramsPtr *uint16
	if len(args) > 0 {
		quoted := make([]string, len(args))
		for i, a := range args {
			quoted[i] = quoteShellArg(a)
		}
		paramsPtr, err = syscall.UTF16PtrFromString(strings.Join(quoted, " "))
		if err != nil {
			return err
		}
	}

	var dirPtr *uint16
	if strings.TrimSpace(workingDir) != "" {
		dirPtr, _ = syscall.UTF16PtrFromString(workingDir)
	}

	ret, _, callErr := shellExecuteW.Call(
		0,
		uintptr(unsafe.Pointer(verbPtr)),
		uintptr(unsafe.Pointer(filePtr)),
		uintptr(unsafe.Pointer(paramsPtr)),
		uintptr(unsafe.Pointer(dirPtr)),
		swShowNormal,
	)
	if ret <= 32 {
		if callErr != nil && callErr != syscall.Errno(0) {
			return fmt.Errorf("falha ao iniciar desinstalador (%d): %w", ret, callErr)
		}
		return fmt.Errorf("falha ao iniciar desinstalador (código %d)", ret)
	}
	return nil
}

func moveFileToRecycleBin(path string) error {
	psScript := `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($env:PIXELNITE_RECYCLE_PATH, 'OnlyErrorDialogs', 'SendToRecycleBin')`
	cmd := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", psScript)
	cmd.Env = append(os.Environ(), "PIXELNITE_RECYCLE_PATH="+path)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Run()
}

// Uninstall resolves and launches the safest native uninstall mechanism for g.
// Only scans the Windows Uninstall registry when Steam, ROM, and local uninstaller checks don't match.
func Uninstall(g library.Game) (string, error) {
	var regEntries []RegistryEntry
	if ExtractSteamAppID(g) == 0 && strings.TrimSpace(g.RomPath) == "" {
		if strings.TrimSpace(g.ExecutablePath) == "" || isURI(g.ExecutablePath) || FindLocalUninstaller(g.ExecutablePath, g.WorkingDir) == "" {
			regEntries = ReadWindowsUninstallEntries()
		}
	}

	act := Resolve(g, regEntries)
	switch act.Kind {
	case KindSteam, KindWindowsApps:
		cmd := exec.Command("rundll32", "url.dll,FileProtocolHandler", act.Command)
		cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
		if err := cmd.Start(); err != nil {
			return "", fmt.Errorf("falha ao abrir %s: %w", act.Command, err)
		}
		return act.Message, nil

	case KindUninstallerExe:
		if err := shellExecute(act.Command, nil, act.WorkingDir); err != nil {
			return "", err
		}
		return act.Message, nil

	case KindRegistry:
		if act.Command == "" {
			return "", fmt.Errorf("comando de desinstalação vazio para \"%s\"", g.Title)
		}
		if err := shellExecute(act.Command, act.Args, act.WorkingDir); err != nil {
			// Fallback to cmd.exe for complex UninstallString commands.
			cmd := exec.Command("cmd.exe", "/C", "start", "", act.RawCmdLine)
			cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
			if fbErr := cmd.Start(); fbErr != nil {
				return "", err
			}
		}
		return act.Message, nil

	case KindRomRecycle:
		if act.TargetPath != "" {
			if err := moveFileToRecycleBin(act.TargetPath); err != nil {
				return "", fmt.Errorf("falha ao enviar ROM para a Lixeira: %w", err)
			}
		}
		return act.Message, nil

	case KindExplorerFallback:
		if act.TargetPath != "" {
			info, err := os.Stat(act.TargetPath)
			if err == nil {
				var cmd *exec.Cmd
				if info.IsDir() {
					cmd = exec.Command("explorer.exe", act.TargetPath)
				} else {
					cmd = exec.Command("explorer.exe", "/select,"+act.TargetPath)
				}
				_ = cmd.Start()
			}
		}
		return act.Message, nil

	default:
		return act.Message, nil
	}
}
