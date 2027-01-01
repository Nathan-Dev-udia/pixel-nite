//go:build windows

package launcher

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const stillActiveExitCode = 259

// isSteamAppActive checks HKCU\Software\Valve\Steam\Apps\<appID> for Running and Updating DWORD flags.
func isSteamAppActive(appID int) (running bool, updating bool) {
	if appID <= 0 {
		return false, false
	}
	keyPath := fmt.Sprintf(`Software\Valve\Steam\Apps\%d`, appID)
	k, err := registry.OpenKey(registry.CURRENT_USER, keyPath, registry.QUERY_VALUE)
	if err != nil {
		return false, false
	}
	defer k.Close()

	if v, _, err := k.GetIntegerValue("Running"); err == nil && v == 1 {
		running = true
	}
	if v, _, err := k.GetIntegerValue("Updating"); err == nil && v == 1 {
		updating = true
	}
	return running, updating
}

func isIgnoredHelperProcess(imgPath string) bool {
	switch strings.ToLower(filepath.Base(imgPath)) {
	case "crs-handler.exe",
		"crs-uploader.exe",
		"crs-video.exe",
		"crashreportclient.exe",
		"crashpad_handler.exe",
		"ue4prereqsetup_x64.exe",
		"ueprereqsetup_x64.exe",
		"unitycrashhandler64.exe",
		"unitycrashhandler32.exe",
		"bsenginecrashreporter.exe":
		return true
	default:
		return false
	}
}

// findProcessInDir returns the PID of a running process whose image path resides under dir.
// It prefers a process that owns a visible or minimized main window.
func findProcessInDir(dir string) uint32 {
	dir = strings.TrimSpace(dir)
	if dir == "" {
		return 0
	}
	prefix := strings.ToLower(filepath.Clean(dir))
	if !strings.HasSuffix(prefix, string(filepath.Separator)) {
		prefix += string(filepath.Separator)
	}

	snap, _, _ := procCreateToolhelp32Snapshot.Call(th32csSnapProcess, 0)
	if snap == 0 || snap == ^uintptr(0) {
		return 0
	}
	defer windows.CloseHandle(windows.Handle(snap))

	selfPID := uint32(os.Getpid())
	var entry processEntry32W
	entry.Size = uint32(unsafe.Sizeof(entry))
	var firstPID uint32

	ok, _, _ := procProcess32FirstW.Call(snap, uintptr(unsafe.Pointer(&entry)))
	for ok != 0 {
		pid := entry.ProcessID
		if pid != 0 && pid != selfPID {
			imgPath := GetProcessImagePath(pid)
			if imgPath != "" && !isIgnoredHelperProcess(imgPath) {
				cleanImg := strings.ToLower(filepath.Clean(imgPath))
				if strings.HasPrefix(cleanImg, prefix) {
					if FindMainWindowByPID(pid) != 0 {
						return pid
					}
					if firstPID == 0 {
						firstPID = pid
					}
				}
			}
		}
		entry.Size = uint32(unsafe.Sizeof(entry))
		ok, _, _ = procProcess32NextW.Call(snap, uintptr(unsafe.Pointer(&entry)))
	}

	return firstPID
}

// isProcessAlive reports whether pid refers to a currently running process.
func isProcessAlive(pid uint32) bool {
	if pid == 0 {
		return false
	}
	h, err := windows.OpenProcess(processQueryLimitedInfo, false, pid)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(h)

	var exitCode uint32
	if err := windows.GetExitCodeProcess(h, &exitCode); err != nil {
		return false
	}
	return exitCode == stillActiveExitCode
}

// terminateProcessByPID terminates the process with the given PID.
func terminateProcessByPID(pid uint32) error {
	if pid == 0 {
		return nil
	}
	h, err := windows.OpenProcess(processTerminate, false, pid)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(h)
	return windows.TerminateProcess(h, 0)
}
