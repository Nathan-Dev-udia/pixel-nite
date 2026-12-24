//go:build windows

package launcher

import (
	"os"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32                  = windows.NewLazySystemDLL("user32.dll")
	kernel32                = windows.NewLazySystemDLL("kernel32.dll")
	procGetForegroundWindow = user32.NewProc("GetForegroundWindow")
	procGetWindowThreadPID  = user32.NewProc("GetWindowThreadProcessId")
	procIsWindow            = user32.NewProc("IsWindow")
	procIsWindowVisible     = user32.NewProc("IsWindowVisible")
	procIsIconic            = user32.NewProc("IsIconic")
	procShowWindow          = user32.NewProc("ShowWindow")
	procBringWindowToTop    = user32.NewProc("BringWindowToTop")
	procSetForegroundWindow = user32.NewProc("SetForegroundWindow")
	procAttachThreadInput   = user32.NewProc("AttachThreadInput")
	procEnumWindows         = user32.NewProc("EnumWindows")
	procGetWindowRect       = user32.NewProc("GetWindowRect")
	procGetWindow           = user32.NewProc("GetWindow")
	procGetCurrentThreadId  = kernel32.NewProc("GetCurrentThreadId")
)

const (
	swRestore = 9
	gwOwner   = 4
)

type rect struct {
	left   int32
	top    int32
	right  int32
	bottom int32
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

// IsSelfForeground reports whether Pixelnite currently holds foreground focus.
func IsSelfForeground() bool {
	fg := GetForegroundWindowHandle()
	if fg == 0 {
		return false
	}
	return GetWindowPID(fg) == uint32(os.Getpid())
}

// FindMainWindowByPID locates the main visible top-level window for pid.
func FindMainWindowByPID(pid uint32) uintptr {
	if pid == 0 {
		return 0
	}
	var found uintptr
	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		if GetWindowPID(hwnd) != pid {
			return 1
		}
		vis, _, _ := procIsWindowVisible.Call(hwnd)
		if vis == 0 {
			return 1
		}
		owner, _, _ := procGetWindow.Call(hwnd, gwOwner)
		if owner != 0 {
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

// BringWindowToForeground restores and focuses hwnd reliably on Windows.
func BringWindowToForeground(hwnd uintptr) bool {
	if hwnd == 0 {
		return false
	}
	valid, _, _ := procIsWindow.Call(hwnd)
	if valid == 0 {
		return false
	}

	iconic, _, _ := procIsIconic.Call(hwnd)
	if iconic != 0 {
		procShowWindow.Call(hwnd, swRestore)
	}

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

// BringSelfToForeground restores and focuses Pixelnite's own main window.
func BringSelfToForeground() bool {
	hwnd := FindMainWindowByPID(uint32(os.Getpid()))
	if hwnd == 0 {
		return false
	}
	return BringWindowToForeground(hwnd)
}
