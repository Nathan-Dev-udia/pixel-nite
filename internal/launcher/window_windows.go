//go:build windows

package launcher

import (
	"os"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32                       = windows.NewLazySystemDLL("user32.dll")
	kernel32                     = windows.NewLazySystemDLL("kernel32.dll")
	procGetForegroundWindow      = user32.NewProc("GetForegroundWindow")
	procGetWindowThreadPID       = user32.NewProc("GetWindowThreadProcessId")
	procIsWindow                 = user32.NewProc("IsWindow")
	procIsWindowVisible          = user32.NewProc("IsWindowVisible")
	procIsIconic                 = user32.NewProc("IsIconic")
	procShowWindow               = user32.NewProc("ShowWindow")
	procBringWindowToTop         = user32.NewProc("BringWindowToTop")
	procSetForegroundWindow      = user32.NewProc("SetForegroundWindow")
	procAllowSetForegroundWindow = user32.NewProc("AllowSetForegroundWindow")
	procSwitchToThisWindow       = user32.NewProc("SwitchToThisWindow")
	procAttachThreadInput        = user32.NewProc("AttachThreadInput")
	procEnumWindows              = user32.NewProc("EnumWindows")
	procGetWindowRect            = user32.NewProc("GetWindowRect")
	procGetWindow                = user32.NewProc("GetWindow")
	procGetClassNameW            = user32.NewProc("GetClassNameW")
	procGetSystemMetrics         = user32.NewProc("GetSystemMetrics")
	procGetCurrentThreadId       = kernel32.NewProc("GetCurrentThreadId")
	procCreateToolhelp32Snapshot = kernel32.NewProc("CreateToolhelp32Snapshot")
	procProcess32FirstW          = kernel32.NewProc("Process32FirstW")
	procProcess32NextW           = kernel32.NewProc("Process32NextW")
)

const (
	swMinimize        = 6
	swShowMinNoActive = 7
	swRestore         = 9
	gwOwner           = 4
	asfwAny           = ^uintptr(0)
	th32csSnapProcess = 0x00000002
	smCxScreen        = 0
	smCyScreen        = 1
)

type rect struct {
	left   int32
	top    int32
	right  int32
	bottom int32
}

type processEntry32W struct {
	Size              uint32
	CntUsage          uint32
	ProcessID         uint32
	DefaultHeapID     uintptr
	ModuleID          uint32
	CntThreads        uint32
	ParentProcessID   uint32
	PriClassBase      int32
	Flags             uint32
	ExeFile           [260]uint16
}

// GetForegroundWindowHandle returns the HWND of the current foreground window.
func GetForegroundWindowHandle() uintptr {
	hwnd, _, _ := procGetForegroundWindow.Call()
	return hwnd
}

// GetWindowPID returns the owning process ID for the given window handle.
func GetWindowPID(hwnd uintptr) uint32 {
	if hwnd == 0 {
		return 0
	}
	var pid uint32
	procGetWindowThreadPID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	return pid
}

// GetWindowClassName returns the Win32 class name for hwnd.
func GetWindowClassName(hwnd uintptr) string {
	if hwnd == 0 {
		return ""
	}
	var buf [128]uint16
	n, _, _ := procGetClassNameW.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if n == 0 {
		return ""
	}
	return syscall.UTF16ToString(buf[:n])
}

// IsShellOrSystemWindow reports whether hwnd belongs to Windows shell chrome (taskbar, desktop, switcher, etc.).
func IsShellOrSystemWindow(hwnd uintptr) bool {
	if hwnd == 0 {
		return true
	}
	switch GetWindowClassName(hwnd) {
	case "Shell_TrayWnd",
		"Shell_SecondaryTrayWnd",
		"Progman",
		"WorkerW",
		"Windows.UI.Core.CoreWindow",
		"NotifyIconOverflowWindow",
		"TaskListThumbnailWnd",
		"MultitaskingViewFrame",
		"XamlExplorerHostIslandWindow",
		"ForegroundStaging":
		return true
	default:
		return false
	}
}

// IsValidVisibleWindow reports whether hwnd refers to an existing visible window.
func IsValidVisibleWindow(hwnd uintptr) bool {
	if hwnd == 0 {
		return false
	}
	valid, _, _ := procIsWindow.Call(hwnd)
	if valid == 0 {
		return false
	}
	vis, _, _ := procIsWindowVisible.Call(hwnd)
	return vis != 0
}

// IsReturnableWindowAlive reports whether hwnd still exists and is a visible or minimized non-shell window.
func IsReturnableWindowAlive(hwnd uintptr) bool {
	if hwnd == 0 || IsShellOrSystemWindow(hwnd) {
		return false
	}
	valid, _, _ := procIsWindow.Call(hwnd)
	if valid == 0 {
		return false
	}
	if GetWindowPID(hwnd) == uint32(os.Getpid()) {
		return false
	}
	iconic, _, _ := procIsIconic.Call(hwnd)
	if iconic != 0 {
		return true
	}
	vis, _, _ := procIsWindowVisible.Call(hwnd)
	return vis != 0
}

// IsReturnableExternalWindow reports whether hwnd is a top-level external app/game window eligible for return.
func IsReturnableExternalWindow(hwnd uintptr) bool {
	if hwnd == 0 || IsShellOrSystemWindow(hwnd) {
		return false
	}
	valid, _, _ := procIsWindow.Call(hwnd)
	if valid == 0 {
		return false
	}
	if GetWindowPID(hwnd) == uint32(os.Getpid()) {
		return false
	}
	owner, _, _ := procGetWindow.Call(hwnd, gwOwner)
	if owner != 0 {
		return false
	}
	iconic, _, _ := procIsIconic.Call(hwnd)
	if iconic != 0 {
		return true
	}
	vis, _, _ := procIsWindowVisible.Call(hwnd)
	if vis == 0 {
		return false
	}
	var r rect
	ok, _, _ := procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
	if ok == 0 {
		return false
	}
	return (r.right-r.left) >= 200 && (r.bottom-r.top) >= 150
}

// IsWindowFullscreenLike reports whether hwnd covers at least 90% of the primary display.
func IsWindowFullscreenLike(hwnd uintptr) bool {
	if hwnd == 0 {
		return false
	}
	iconic, _, _ := procIsIconic.Call(hwnd)
	if iconic != 0 {
		return false
	}
	screenW, _, _ := procGetSystemMetrics.Call(smCxScreen)
	screenH, _, _ := procGetSystemMetrics.Call(smCyScreen)
	if screenW == 0 || screenH == 0 {
		return false
	}
	var r rect
	ok, _, _ := procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
	if ok == 0 {
		return false
	}
	w := r.right - r.left
	h := r.bottom - r.top
	return float64(w) >= float64(screenW)*0.9 && float64(h) >= float64(screenH)*0.9
}

// IsSelfForeground reports whether Pixelnite currently holds foreground focus.
func IsSelfForeground() bool {
	fg := GetForegroundWindowHandle()
	if fg == 0 {
		return false
	}
	return GetWindowPID(fg) == uint32(os.Getpid())
}

// FindMainWindowByPID locates the main visible or minimized top-level window for pid.
func FindMainWindowByPID(pid uint32) uintptr {
	if pid == 0 {
		return 0
	}
	var found uintptr
	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		if GetWindowPID(hwnd) != pid {
			return 1
		}
		if IsShellOrSystemWindow(hwnd) {
			return 1
		}
		owner, _, _ := procGetWindow.Call(hwnd, gwOwner)
		if owner != 0 {
			return 1
		}
		iconic, _, _ := procIsIconic.Call(hwnd)
		if iconic != 0 {
			found = hwnd
			return 0
		}
		vis, _, _ := procIsWindowVisible.Call(hwnd)
		if vis == 0 {
			return 1
		}
		var r rect
		ok, _, _ := procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
		if ok == 0 || (r.right-r.left) < 100 || (r.bottom-r.top) < 100 {
			return 1
		}
		found = hwnd
		return 0
	})
	procEnumWindows.Call(cb, 0)
	return found
}

// collectDescendantPIDs returns all descendant PIDs of rootPID (excluding rootPID itself).
func collectDescendantPIDs(rootPID uint32) []uint32 {
	if rootPID == 0 {
		return nil
	}
	snap, _, _ := procCreateToolhelp32Snapshot.Call(th32csSnapProcess, 0)
	if snap == 0 || snap == ^uintptr(0) {
		return nil
	}
	defer windows.CloseHandle(windows.Handle(snap))

	children := make(map[uint32][]uint32)
	var entry processEntry32W
	entry.Size = uint32(unsafe.Sizeof(entry))
	ok, _, _ := procProcess32FirstW.Call(snap, uintptr(unsafe.Pointer(&entry)))
	for ok != 0 {
		children[entry.ParentProcessID] = append(children[entry.ParentProcessID], entry.ProcessID)
		entry.Size = uint32(unsafe.Sizeof(entry))
		ok, _, _ = procProcess32NextW.Call(snap, uintptr(unsafe.Pointer(&entry)))
	}

	var result []uint32
	visited := map[uint32]bool{rootPID: true}
	queue := append([]uint32(nil), children[rootPID]...)
	for len(queue) > 0 {
		pid := queue[0]
		queue = queue[1:]
		if visited[pid] {
			continue
		}
		visited[pid] = true
		result = append(result, pid)
		queue = append(queue, children[pid]...)
	}
	return result
}

// IsPIDInTree reports whether targetPID equals rootPID or is a descendant of rootPID.
func IsPIDInTree(rootPID, targetPID uint32) bool {
	if rootPID == 0 || targetPID == 0 {
		return false
	}
	if rootPID == targetPID {
		return true
	}
	for _, pid := range collectDescendantPIDs(rootPID) {
		if pid == targetPID {
			return true
		}
	}
	return false
}

// FindMainWindowByPIDTree locates the main window for rootPID or any of its descendant processes.
func FindMainWindowByPIDTree(rootPID uint32) uintptr {
	if rootPID == 0 {
		return 0
	}
	if hwnd := FindMainWindowByPID(rootPID); hwnd != 0 {
		return hwnd
	}
	for _, pid := range collectDescendantPIDs(rootPID) {
		if hwnd := FindMainWindowByPID(pid); hwnd != 0 {
			return hwnd
		}
	}
	return 0
}

// BringWindowToForeground restores and focuses hwnd reliably on Windows.
func BringWindowToForeground(hwnd uintptr) bool {
	if hwnd == 0 {
		return false
	}
	valid, _, _ := procIsWindow.Call(hwnd)
	if valid == 0 {
		return false
	}

	if targetPID := GetWindowPID(hwnd); targetPID != 0 {
		procAllowSetForegroundWindow.Call(uintptr(targetPID))
	}
	procAllowSetForegroundWindow.Call(asfwAny)

	iconic, _, _ := procIsIconic.Call(hwnd)
	if iconic != 0 {
		procShowWindow.Call(hwnd, swRestore)
	}

	procSwitchToThisWindow.Call(hwnd, 1)

	fg := GetForegroundWindowHandle()
	fgThread, _, _ := procGetWindowThreadPID.Call(fg, 0)
	curThread, _, _ := procGetCurrentThreadId.Call()
	targetThread, _, _ := procGetWindowThreadPID.Call(hwnd, 0)

	attachedFg := false
	attachedTarget := false
	if fgThread != 0 && fgThread != curThread {
		if r, _, _ := procAttachThreadInput.Call(curThread, fgThread, 1); r != 0 {
			attachedFg = true
		}
	}
	if targetThread != 0 && targetThread != curThread && targetThread != fgThread {
		if r, _, _ := procAttachThreadInput.Call(curThread, targetThread, 1); r != 0 {
			attachedTarget = true
		}
	}

	procBringWindowToTop.Call(hwnd)
	ok, _, _ := procSetForegroundWindow.Call(hwnd)

	if attachedTarget {
		procAttachThreadInput.Call(curThread, targetThread, 0)
	}
	if attachedFg {
		procAttachThreadInput.Call(curThread, fgThread, 0)
	}

	return ok != 0 || GetForegroundWindowHandle() == hwnd
}

// FocusExternalWindowAndYieldSelf brings targetHwnd to the foreground and minimizes Pixelnite
// so its fullscreen WebView2 window never stays on top or steals focus back.
func FocusExternalWindowAndYieldSelf(targetHwnd uintptr) bool {
	if targetHwnd == 0 {
		return false
	}
	valid, _, _ := procIsWindow.Call(targetHwnd)
	if valid == 0 {
		return false
	}

	BringWindowToForeground(targetHwnd)

	if selfHwnd := FindMainWindowByPID(uint32(os.Getpid())); selfHwnd != 0 && selfHwnd != targetHwnd {
		procShowWindow.Call(selfHwnd, swShowMinNoActive)
	}

	if GetForegroundWindowHandle() != targetHwnd {
		procSwitchToThisWindow.Call(targetHwnd, 1)
		BringWindowToForeground(targetHwnd)
	}

	valid, _, _ = procIsWindow.Call(targetHwnd)
	if valid == 0 {
		return false
	}
	return GetForegroundWindowHandle() == targetHwnd || !IsSelfForeground()
}

// BringSelfToForeground restores and focuses Pixelnite's own main window.
func BringSelfToForeground() bool {
	hwnd := FindMainWindowByPID(uint32(os.Getpid()))
	if hwnd == 0 {
		return false
	}
	iconic, _, _ := procIsIconic.Call(hwnd)
	if iconic != 0 {
		procShowWindow.Call(hwnd, swRestore)
	}
	procSwitchToThisWindow.Call(hwnd, 1)
	return BringWindowToForeground(hwnd)
}
