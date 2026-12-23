//go:build windows

package captures

import (
	"errors"
	"image"
	"os/exec"
	"runtime"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32                  = windows.NewLazySystemDLL("user32.dll")
	gdi32                   = windows.NewLazySystemDLL("gdi32.dll")
	procGetSystemMetrics    = user32.NewProc("GetSystemMetrics")
	procGetDC               = user32.NewProc("GetDC")
	procReleaseDC           = user32.NewProc("ReleaseDC")
	procRegisterHotKey      = user32.NewProc("RegisterHotKey")
	procUnregisterHotKey    = user32.NewProc("UnregisterHotKey")
	procPeekMessageW        = user32.NewProc("PeekMessageW")
	procCreateCompatibleDC  = gdi32.NewProc("CreateCompatibleDC")
	procCreateCompatibleBmp = gdi32.NewProc("CreateCompatibleBitmap")
	procSelectObject        = gdi32.NewProc("SelectObject")
	procBitBlt              = gdi32.NewProc("BitBlt")
	procGetDIBits           = gdi32.NewProc("GetDIBits")
	procDeleteObject        = gdi32.NewProc("DeleteObject")
	procDeleteDC            = gdi32.NewProc("DeleteDC")
)

const (
	smCxScreen   = 0
	smCyScreen   = 1
	srcCopy      = 0x00CC0020
	captureBlt   = 0x40000000
	dibRGBColors = 0
	biRGB        = 0
	wmHotkey     = 0x0312
	pmRemove     = 0x0001
	vkF12        = 0x7B
	hotkeyID     = 1
)

type bitmapInfoHeader struct {
	biSize          uint32
	biWidth         int32
	biHeight        int32
	biPlanes        uint16
	biBitCount      uint16
	biCompression   uint32
	biSizeImage     uint32
	biXPelsPerMeter int32
	biYPelsPerMeter int32
	biClrUsed       uint32
	biClrImportant  uint32
}

type bitmapInfo struct {
	bmiHeader bitmapInfoHeader
	bmiColors [1]uint32
}

type winPoint struct {
	x int32
	y int32
}

type winMsg struct {
	hwnd    uintptr
	message uint32
	wParam  uintptr
	lParam  uintptr
	time    uint32
	pt      winPoint
}

// CapturePrimaryScreen captures the primary monitor as an RGBA image.
func CapturePrimaryScreen() (*image.RGBA, error) {
	w, _, _ := procGetSystemMetrics.Call(smCxScreen)
	h, _, _ := procGetSystemMetrics.Call(smCyScreen)
	width := int(w)
	height := int(h)
	if width <= 0 || height <= 0 {
		return nil, errors.New("resolução de tela inválida")
	}

	screenDC, _, _ := procGetDC.Call(0)
	if screenDC == 0 {
		return nil, errors.New("falha ao obter DC da tela")
	}
	defer procReleaseDC.Call(0, screenDC)

	memDC, _, _ := procCreateCompatibleDC.Call(screenDC)
	if memDC == 0 {
		return nil, errors.New("falha ao criar DC compatível")
	}
	defer procDeleteDC.Call(memDC)

	bmp, _, _ := procCreateCompatibleBmp.Call(screenDC, uintptr(width), uintptr(height))
	if bmp == 0 {
		return nil, errors.New("falha ao criar bitmap compatível")
	}
	defer procDeleteObject.Call(bmp)

	oldObj, _, _ := procSelectObject.Call(memDC, bmp)
	defer procSelectObject.Call(memDC, oldObj)

	ok, _, _ := procBitBlt.Call(
		memDC,
		0,
		0,
		uintptr(width),
		uintptr(height),
		screenDC,
		0,
		0,
		uintptr(srcCopy|captureBlt),
	)
	if ok == 0 {
		return nil, errors.New("falha ao copiar pixels da tela (BitBlt)")
	}

	bi := bitmapInfo{
		bmiHeader: bitmapInfoHeader{
			biSize:        uint32(unsafe.Sizeof(bitmapInfoHeader{})),
			biWidth:       int32(width),
			biHeight:      -int32(height), // top-down DIB
			biPlanes:      1,
			biBitCount:    32,
			biCompression: biRGB,
		},
	}

	buf := make([]byte, width*height*4)
	lines, _, _ := procGetDIBits.Call(
		memDC,
		bmp,
		0,
		uintptr(height),
		uintptr(unsafe.Pointer(&buf[0])),
		uintptr(unsafe.Pointer(&bi)),
		dibRGBColors,
	)
	if lines == 0 {
		return nil, errors.New("falha ao extrair pixels da tela (GetDIBits)")
	}

	// Convert BGRA -> RGBA in place and force opaque alpha.
	for i := 0; i < len(buf); i += 4 {
		buf[i], buf[i+2] = buf[i+2], buf[i]
		buf[i+3] = 255
	}

	return &image.RGBA{
		Pix:    buf,
		Stride: width * 4,
		Rect:   image.Rect(0, 0, width, height),
	}, nil
}

// StartGlobalHotkey registers global F12 and invokes onTrigger whenever pressed.
func StartGlobalHotkey(onTrigger func()) func() {
	done := make(chan struct{})
	var once sync.Once

	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()

		ok, _, _ := procRegisterHotKey.Call(0, hotkeyID, 0, vkF12)
		if ok == 0 {
			return
		}
		defer procUnregisterHotKey.Call(0, hotkeyID)

		var msg winMsg
		var lastFire time.Time
		ticker := time.NewTicker(40 * time.Millisecond)
		defer ticker.Stop()

		for {
			select {
			case <-done:
				return
			case <-ticker.C:
				for {
					res, _, _ := procPeekMessageW.Call(
						uintptr(unsafe.Pointer(&msg)),
						0,
						0,
						0,
						pmRemove,
					)
					if res == 0 {
						break
					}
					if msg.message == wmHotkey && msg.wParam == hotkeyID {
						now := time.Now()
						if now.Sub(lastFire) >= 400*time.Millisecond {
							lastFire = now
							if onTrigger != nil {
								go onTrigger()
							}
						}
					}
				}
			}
		}
	}()

	return func() {
		once.Do(func() {
			close(done)
		})
	}
}

// OpenFolderInExplorer opens the specified directory in Windows Explorer.
func OpenFolderInExplorer(dir string) error {
	return exec.Command("explorer", dir).Start()
}
