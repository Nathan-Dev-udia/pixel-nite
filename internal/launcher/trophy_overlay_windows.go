//go:build windows

package launcher

import (
	"runtime"
	"sync"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	gdi32                  = windows.NewLazySystemDLL("gdi32.dll")
	procRegisterClassExW   = user32.NewProc("RegisterClassExW")
	procCreateWindowExW    = user32.NewProc("CreateWindowExW")
	procDefWindowProcW     = user32.NewProc("DefWindowProcW")
	procDestroyWindow      = user32.NewProc("DestroyWindow")
	procGetMessageW        = user32.NewProc("GetMessageW")
	procTranslateMessage   = user32.NewProc("TranslateMessage")
	procDispatchMessageW   = user32.NewProc("DispatchMessageW")
	procPostQuitMessage    = user32.NewProc("PostQuitMessage")
	procBeginPaint         = user32.NewProc("BeginPaint")
	procEndPaint           = user32.NewProc("EndPaint")
	procSetTimer           = user32.NewProc("SetTimer")
	procKillTimer          = user32.NewProc("KillTimer")
	procSetLayeredWinAttr  = user32.NewProc("SetLayeredWindowAttributes")
	procDrawTextW          = user32.NewProc("DrawTextW")
	procFillRect           = user32.NewProc("FillRect")
	procMessageBeep        = user32.NewProc("MessageBeep")
	procCreateSolidBrush   = gdi32.NewProc("CreateSolidBrush")
	procCreateRoundRectRgn = gdi32.NewProc("CreateRoundRectRgn")
	procSetWindowRgn       = user32.NewProc("SetWindowRgn")
	procCreateFontW        = gdi32.NewProc("CreateFontW")
	procSelectObject       = gdi32.NewProc("SelectObject")
	procDeleteObject       = gdi32.NewProc("DeleteObject")
	procSetBkMode          = gdi32.NewProc("SetBkMode")
	procSetTextColor       = gdi32.NewProc("SetTextColor")

	overlayRegOnce sync.Once
	overlayMu      sync.Mutex
	overlayState   struct {
		theme     string
		gameTitle string
		name      string
		tier      string
	}
)

const (
	wsPopup          = 0x80000000
	wsExTopmost      = 0x00000008
	wsExToolWindow   = 0x00000080
	wsExNoActivate   = 0x08000000
	wsExTransparent  = 0x00000020
	wsExLayered      = 0x00080000
	lwaAlpha         = 0x00000002
	swShowNoActivate = 4
	wmDestroy        = 0x0002
	wmPaint          = 0x000F
	wmTimer          = 0x0113
	dtLeft           = 0x0000
	dtVCenter        = 0x0004
	dtSingleLine     = 0x0020
	dtEndEllipsis    = 0x8000
	dtNoPrefix       = 0x0800
	bkTransparent    = 1
	fwSemiBold       = 600
	fwBold           = 700
)

type wndClassExW struct {
	Size       uint32
	Style      uint32
	WndProc    uintptr
	ClsExtra   int32
	WndExtra   int32
	Instance   uintptr
	Icon       uintptr
	Cursor     uintptr
	Background uintptr
	MenuName   *uint16
	ClassName  *uint16
	IconSm     uintptr
}

type paintStruct struct {
	HDC         uintptr
	Erase       int32
	RcPaint     rect
	Restore     int32
	IncUpdate   int32
	RgbReserved [32]byte
}

type winMsg struct {
	HWnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	PtX     int32
	PtY     int32
}

func rgb(r, g, b byte) uintptr {
	return uintptr(uint32(r) | uint32(g)<<8 | uint32(b)<<16)
}

func tierColor(tier string) uintptr {
	switch tier {
	case "platinum":
		return rgb(226, 232, 240)
	case "gold":
		return rgb(250, 204, 21)
	case "silver":
		return rgb(203, 213, 225)
	default:
		return rgb(245, 158, 11)
	}
}

func tierLabelPT(tier string) string {
	switch tier {
	case "platinum":
		return "Platina"
	case "gold":
		return "Ouro"
	case "silver":
		return "Prata"
	default:
		return "Bronze"
	}
}

func overlayWndProc(hwnd, msg, wParam, lParam uintptr) uintptr {
	switch msg {
	case wmPaint:
		var ps paintStruct
		hdc, _, _ := procBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		if hdc != 0 {
			overlayMu.Lock()
			st := overlayState
			overlayMu.Unlock()

			bgColor := rgb(14, 19, 32)
			if st.theme == "ps4" {
				bgColor = rgb(8, 28, 68)
			} else if st.theme == "xbox" {
				bgColor = rgb(12, 34, 18)
			}
			accent := tierColor(st.tier)
			if st.theme == "xbox" {
				accent = rgb(34, 197, 94)
			}

			fullRect := rect{0, 0, 380, 88}
			bgBrush, _, _ := procCreateSolidBrush.Call(bgColor)
			procFillRect.Call(hdc, uintptr(unsafe.Pointer(&fullRect)), bgBrush)
			procDeleteObject.Call(bgBrush)

			stripeRect := rect{0, 0, 6, 88}
			stripeBrush, _, _ := procCreateSolidBrush.Call(accent)
			procFillRect.Call(hdc, uintptr(unsafe.Pointer(&stripeRect)), stripeBrush)
			procDeleteObject.Call(stripeBrush)

			procSetBkMode.Call(hdc, bkTransparent)
			fontName, _ := syscall.UTF16PtrFromString("Segoe UI")
			smallFont, _, _ := procCreateFontW.Call(15, 0, 0, 0, fwSemiBold, 0, 0, 0, 0, 0, 0, 0, 0, uintptr(unsafe.Pointer(fontName)))
			titleFont, _, _ := procCreateFontW.Call(19, 0, 0, 0, fwBold, 0, 0, 0, 0, 0, 0, 0, 0, uintptr(unsafe.Pointer(fontName)))

			oldFont, _, _ := procSelectObject.Call(hdc, smallFont)
			procSetTextColor.Call(hdc, accent)
			kickerTxt, _ := syscall.UTF16PtrFromString("TROFÉU CONQUISTADO · " + tierLabelPT(st.tier))
			r1 := rect{20, 12, 364, 32}
			procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(kickerTxt)), ^uintptr(0), uintptr(unsafe.Pointer(&r1)), dtLeft|dtVCenter|dtSingleLine|dtEndEllipsis|dtNoPrefix)

			procSelectObject.Call(hdc, titleFont)
			procSetTextColor.Call(hdc, rgb(248, 250, 252))
			nameTxt, _ := syscall.UTF16PtrFromString(st.name)
			r2 := rect{20, 33, 364, 58}
			procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(nameTxt)), ^uintptr(0), uintptr(unsafe.Pointer(&r2)), dtLeft|dtVCenter|dtSingleLine|dtEndEllipsis|dtNoPrefix)

			procSelectObject.Call(hdc, smallFont)
			procSetTextColor.Call(hdc, rgb(186, 199, 218))
			gameTxt, _ := syscall.UTF16PtrFromString(st.gameTitle)
			r3 := rect{20, 58, 364, 78}
			procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(gameTxt)), ^uintptr(0), uintptr(unsafe.Pointer(&r3)), dtLeft|dtVCenter|dtSingleLine|dtEndEllipsis|dtNoPrefix)

			procSelectObject.Call(hdc, oldFont)
			procDeleteObject.Call(smallFont)
			procDeleteObject.Call(titleFont)
		}
		procEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		return 0

	case wmTimer:
		procKillTimer.Call(hwnd, 1)
		procDestroyWindow.Call(hwnd)
		return 0

	case wmDestroy:
		procPostQuitMessage.Call(0)
		return 0
	}
	ret, _, _ := procDefWindowProcW.Call(hwnd, msg, wParam, lParam)
	return ret
}

// ShowTrophyOverlay displays a topmost click-through non-focus-stealing trophy card over any running game.
func ShowTrophyOverlay(theme, gameTitle, trophyName, tier string) {
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()

		clsName, _ := syscall.UTF16PtrFromString("PixelniteTrophyOverlayClass")
		overlayRegOnce.Do(func() {
			wc := wndClassExW{
				Size:      uint32(unsafe.Sizeof(wndClassExW{})),
				WndProc:   syscall.NewCallback(overlayWndProc),
				ClassName: clsName,
			}
			procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))
		})

		overlayMu.Lock()
		overlayState.theme = theme
		overlayState.gameTitle = gameTitle
		overlayState.name = trophyName
		overlayState.tier = tier
		overlayMu.Unlock()

		const cardW = 380
		const cardH = 88
		screenW, _, _ := procGetSystemMetrics.Call(smCxScreen)
		screenH, _, _ := procGetSystemMetrics.Call(smCyScreen)

		posX := int(screenW) - cardW - 28
		posY := 28
		if theme == "ps4" {
			posX = 28
			posY = 28
		} else if theme == "xbox" {
			posX = (int(screenW) - cardW) / 2
			posY = int(screenH) - cardH - 42
		}
		if posX < 16 {
			posX = 16
		}
		if posY < 16 {
			posY = 16
		}

		hwnd, _, _ := procCreateWindowExW.Call(
			wsExTopmost|wsExToolWindow|wsExNoActivate|wsExTransparent|wsExLayered,
			uintptr(unsafe.Pointer(clsName)),
			uintptr(unsafe.Pointer(clsName)),
			wsPopup,
			uintptr(posX),
			uintptr(posY),
			cardW,
			cardH,
			0, 0, 0, 0,
		)
		if hwnd == 0 {
			return
		}

		procSetLayeredWinAttr.Call(hwnd, 0, 240, lwaAlpha)
		rgn, _, _ := procCreateRoundRectRgn.Call(0, 0, cardW+1, cardH+1, 16, 16)
		if rgn != 0 {
			procSetWindowRgn.Call(hwnd, rgn, 1)
		}

		procMessageBeep.Call(0x40) // MB_ICONASTERISK subtle ping
		procShowWindow.Call(hwnd, swShowNoActivate)
		procSetTimer.Call(hwnd, 1, 4500, 0)

		var msg winMsg
		for {
			r, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
			if r == 0 || r == ^uintptr(0) {
				break
			}
			procTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
			procDispatchMessageW.Call(uintptr(unsafe.Pointer(&msg)))
		}
	}()
}
