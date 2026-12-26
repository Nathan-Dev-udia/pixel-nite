//go:build windows

package launcher

import (
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"math"
	"net/http"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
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
	procCreatePen          = gdi32.NewProc("CreatePen")
	procRoundRect          = gdi32.NewProc("RoundRect")
	procGetStockObject     = gdi32.NewProc("GetStockObject")
	procStretchDIBits      = gdi32.NewProc("StretchDIBits")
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
		artPixels []byte
		artW      int
		artH      int
		cupPixels []byte
		cupSize   int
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
	fwNormal         = 400
	psSolid          = 0
	nullBrushStock   = 5
	dibRgbColors     = 0
	srccopy          = 0x00CC0020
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

type bitmapInfoHeader struct {
	BiSize          uint32
	BiWidth         int32
	BiHeight        int32
	BiPlanes        uint16
	BiBitCount      uint16
	BiCompression   uint32
	BiSizeImage     uint32
	BiXPelsPerMeter int32
	BiYPelsPerMeter int32
	BiClrUsed       uint32
	BiClrImportant  uint32
}

type bitmapInfo struct {
	Header bitmapInfoHeader
	Colors [1]uint32
}

func rgb(r, g, b byte) uintptr {
	return uintptr(uint32(r) | uint32(g)<<8 | uint32(b)<<16)
}

func themePalette(theme string) (bgR, bgG, bgB, bdR, bdG, bdB byte) {
	switch theme {
	case "ps4":
		return 8, 28, 68, 96, 165, 250
	case "xbox":
		return 14, 34, 20, 74, 222, 128
	case "steamdeck":
		return 23, 29, 37, 26, 159, 255
	default: // ps5 & pixelnite (matte charcoal matching arqu\PS5\image.png)
		return 26, 28, 32, 64, 70, 82
	}
}

func tierColorsRGB(tier string) (hiR, hiG, hiB, midR, midG, midB, loR, loG, loB byte) {
	switch tier {
	case "platinum":
		return 224, 242, 254, 125, 211, 252, 2, 132, 199
	case "gold":
		return 254, 240, 138, 250, 204, 21, 180, 115, 8
	case "silver":
		return 248, 250, 252, 203, 213, 225, 100, 116, 139
	default: // bronze
		return 254, 215, 170, 217, 130, 68, 120, 53, 15
	}
}

func clampByte(v float64) byte {
	if v <= 0 {
		return 0
	}
	if v >= 255 {
		return 255
	}
	return byte(math.Round(v))
}

func lerpByte(a, b byte, t float64) byte {
	return clampByte(float64(a)*(1-t) + float64(b)*t)
}

func fetchAndResizeIconBGRA(iconURL string, targetW, targetH int) []byte {
	trimmed := strings.TrimSpace(iconURL)
	if !strings.HasPrefix(trimmed, "http://") && !strings.HasPrefix(trimmed, "https://") {
		return nil
	}
	client := &http.Client{Timeout: 2500 * time.Millisecond}
	resp, err := client.Get(trimmed)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil
	}
	img, _, err := image.Decode(resp.Body)
	if err != nil {
		return nil
	}
	bounds := img.Bounds()
	srcW := bounds.Dx()
	srcH := bounds.Dy()
	if srcW <= 0 || srcH <= 0 {
		return nil
	}

	out := make([]byte, targetW*targetH*4)
	for y := 0; y < targetH; y++ {
		sy := float64(y) * float64(srcH-1) / math.Max(1, float64(targetH-1))
		y0 := int(math.Floor(sy))
		y1 := y0 + 1
		if y1 >= srcH {
			y1 = srcH - 1
		}
		fy := sy - float64(y0)

		for x := 0; x < targetW; x++ {
			sx := float64(x) * float64(srcW-1) / math.Max(1, float64(targetW-1))
			x0 := int(math.Floor(sx))
			x1 := x0 + 1
			if x1 >= srcW {
				x1 = srcW - 1
			}
			fx := sx - float64(x0)

			c00r, c00g, c00b, _ := img.At(bounds.Min.X+x0, bounds.Min.Y+y0).RGBA()
			c10r, c10g, c10b, _ := img.At(bounds.Min.X+x1, bounds.Min.Y+y0).RGBA()
			c01r, c01g, c01b, _ := img.At(bounds.Min.X+x0, bounds.Min.Y+y1).RGBA()
			c11r, c11g, c11b, _ := img.At(bounds.Min.X+x1, bounds.Min.Y+y1).RGBA()

			interp := func(v00, v10, v01, v11 uint32) byte {
				top := float64(v00)*(1-fx) + float64(v10)*fx
				bot := float64(v01)*(1-fx) + float64(v11)*fx
				val := (top*(1-fy) + bot*fy) / 257.0
				return clampByte(val)
			}

			idx := (y*targetW + x) * 4
			out[idx+0] = interp(c00b, c10b, c01b, c11b)
			out[idx+1] = interp(c00g, c10g, c01g, c11g)
			out[idx+2] = interp(c00r, c10r, c01r, c11r)
			out[idx+3] = 255
		}
	}
	return out
}

func distPointToEllipseRing(x, y, cx, cy, rx, ry, halfThick float64) bool {
	if rx <= 0 || ry <= 0 {
		return false
	}
	dx := (x - cx) / rx
	dy := (y - cy) / ry
	d := math.Sqrt(dx*dx + dy*dy)
	normThick := halfThick / math.Min(rx, ry)
	return math.Abs(d-1.0) <= normThick
}

// renderTrophyCupBGRA rasterizes an anti-aliased metallic trophy cup icon composited onto (bgR, bgG, bgB).
func renderTrophyCupBGRA(tier string, bgR, bgG, bgB byte, size int) []byte {
	hiR, hiG, hiB, midR, midG, midB, loR, loG, loB := tierColorsRGB(tier)
	out := make([]byte, size*size*4)

	const ss = 3 // 3x3 supersampling for crisp edges
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			var accR, accG, accB float64
			for sy := 0; sy < ss; sy++ {
				for sx := 0; sx < ss; sx++ {
					// Normalized coordinates in [0, 24]
					px := (float64(x) + (float64(sx)+0.5)/ss) * 24.0 / float64(size)
					py := (float64(y) + (float64(sy)+0.5)/ss) * 24.0 / float64(size)

					inShape := false
					// Cup bowl (tapered rounded chalice from y=3.6..13.8)
					if py >= 3.6 && py <= 13.8 {
						t := (py - 3.6) / (13.8 - 3.6)
						var halfW float64
						if t < 0.45 {
							halfW = 5.4 - t*0.3
						} else {
							k := (t - 0.45) / 0.55
							halfW = 5.26 * math.Sqrt(math.Max(0, 1.0-k*k*0.92))
						}
						if math.Abs(px-12.0) <= halfW {
							inShape = true
						}
					}
					// Left & right handles
					if !inShape && px < 7.2 && py >= 5.0 && py <= 11.4 {
						if distPointToEllipseRing(px, py, 6.7, 8.1, 2.9, 2.6, 0.85) {
							inShape = true
						}
					}
					if !inShape && px > 16.8 && py >= 5.0 && py <= 11.4 {
						if distPointToEllipseRing(px, py, 17.3, 8.1, 2.9, 2.6, 0.85) {
							inShape = true
						}
					}
					// Stem
					if !inShape && py >= 13.2 && py <= 17.5 && math.Abs(px-12.0) <= 1.25 {
						inShape = true
					}
					// Base trapezoid + foot
					if !inShape && py >= 17.2 && py <= 19.6 {
						t := (py - 17.2) / 2.4
						halfW := 3.2 + t*1.2
						if math.Abs(px-12.0) <= halfW {
							inShape = true
						}
					}
					if !inShape && py >= 19.6 && py <= 21.1 && math.Abs(px-12.0) <= 5.4 {
						inShape = true
					}

					if inShape {
						gradT := math.Min(1, math.Max(0, (px-6.0)/12.0*0.5+(py-3.5)/17.5*0.5))
						var r, g, b byte
						if gradT < 0.48 {
							k := gradT / 0.48
							r = lerpByte(hiR, midR, k)
							g = lerpByte(hiG, midG, k)
							b = lerpByte(hiB, midB, k)
						} else {
							k := (gradT - 0.48) / 0.52
							r = lerpByte(midR, loR, k)
							g = lerpByte(midG, loG, k)
							b = lerpByte(midB, loB, k)
						}
						// Subtle vertical highlight sheen on left side of bowl
						if px >= 8.2 && px <= 10.1 && py >= 4.8 && py <= 10.6 {
							r = lerpByte(r, 255, 0.42)
							g = lerpByte(g, 255, 0.42)
							b = lerpByte(b, 255, 0.42)
						}
						accR += float64(r)
						accG += float64(g)
						accB += float64(b)
					} else {
						accR += float64(bgR)
						accG += float64(bgG)
						accB += float64(bgB)
					}
				}
			}
			samples := float64(ss * ss)
			idx := (y*size + x) * 4
			out[idx+0] = clampByte(accB / samples)
			out[idx+1] = clampByte(accG / samples)
			out[idx+2] = clampByte(accR / samples)
			out[idx+3] = 255
		}
	}
	return out
}

func blitBGRA(hdc uintptr, dstX, dstY, dstW, dstH int, pixels []byte, srcW, srcH int) {
	if len(pixels) == 0 || srcW <= 0 || srcH <= 0 {
		return
	}
	var bi bitmapInfo
	bi.Header.BiSize = uint32(unsafe.Sizeof(bitmapInfoHeader{}))
	bi.Header.BiWidth = int32(srcW)
	bi.Header.BiHeight = -int32(srcH) // top-down DIB
	bi.Header.BiPlanes = 1
	bi.Header.BiBitCount = 32
	bi.Header.BiCompression = 0 // BI_RGB

	procStretchDIBits.Call(
		hdc,
		uintptr(dstX),
		uintptr(dstY),
		uintptr(dstW),
		uintptr(dstH),
		0,
		0,
		uintptr(srcW),
		uintptr(srcH),
		uintptr(unsafe.Pointer(&pixels[0])),
		uintptr(unsafe.Pointer(&bi)),
		dibRgbColors,
		srccopy,
	)
}

func overlayWndProc(hwnd, msg, wParam, lParam uintptr) uintptr {
	const cardW = 420
	const cardH = 84

	switch msg {
	case wmPaint:
		var ps paintStruct
		hdc, _, _ := procBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		if hdc != 0 {
			overlayMu.Lock()
			st := overlayState
			overlayMu.Unlock()

			bgR, bgG, bgB, bdR, bdG, bdB := themePalette(st.theme)
			fullRect := rect{0, 0, cardW, cardH}
			bgBrush, _, _ := procCreateSolidBrush.Call(rgb(bgR, bgG, bgB))
			procFillRect.Call(hdc, uintptr(unsafe.Pointer(&fullRect)), bgBrush)
			procDeleteObject.Call(bgBrush)

			// Subtle rounded border matching card radius
			nullBrush, _, _ := procGetStockObject.Call(nullBrushStock)
			borderPen, _, _ := procCreatePen.Call(psSolid, 1, rgb(bdR, bdG, bdB))
			oldBrush, _, _ := procSelectObject.Call(hdc, nullBrush)
			oldPen, _, _ := procSelectObject.Call(hdc, borderPen)
			procRoundRect.Call(hdc, 0, 0, cardW, cardH, 18, 18)
			procSelectObject.Call(hdc, oldBrush)
			procSelectObject.Call(hdc, oldPen)
			procDeleteObject.Call(borderPen)

			// Left: achievement artwork (56x56) or centered metallic trophy cup fallback
			const artX = 14
			const artY = 14
			const artSize = 56
			if len(st.artPixels) > 0 && st.artW > 0 && st.artH > 0 {
				frameRect := rect{artX - 1, artY - 1, artX + artSize + 1, artY + artSize + 1}
				frameBrush, _, _ := procCreateSolidBrush.Call(rgb(56, 62, 74))
				procFillRect.Call(hdc, uintptr(unsafe.Pointer(&frameRect)), frameBrush)
				procDeleteObject.Call(frameBrush)
				blitBGRA(hdc, artX, artY, artSize, artSize, st.artPixels, st.artW, st.artH)
			} else {
				boxRect := rect{artX, artY, artX + artSize, artY + artSize}
				boxBrush, _, _ := procCreateSolidBrush.Call(rgb(clampByte(float64(bgR)+14), clampByte(float64(bgG)+16), clampByte(float64(bgB)+20)))
				procFillRect.Call(hdc, uintptr(unsafe.Pointer(&boxRect)), boxBrush)
				procDeleteObject.Call(boxBrush)
				if len(st.cupPixels) > 0 && st.cupSize > 0 {
					blitBGRA(hdc, artX+8, artY+8, 40, 40, st.cupPixels, st.cupSize, st.cupSize)
				}
			}

			// Right headline row: 22x22 metallic trophy cup icon + achievement title
			if len(st.cupPixels) > 0 && st.cupSize > 0 {
				blitBGRA(hdc, 82, 18, 22, 22, st.cupPixels, st.cupSize, st.cupSize)
			}

			procSetBkMode.Call(hdc, bkTransparent)
			fontName, _ := syscall.UTF16PtrFromString("Segoe UI")
			titleFont, _, _ := procCreateFontW.Call(20, 0, 0, 0, fwSemiBold, 0, 0, 0, 0, 0, 0, 0, 0, uintptr(unsafe.Pointer(fontName)))
			subFont, _, _ := procCreateFontW.Call(15, 0, 0, 0, fwNormal, 0, 0, 0, 0, 0, 0, 0, 0, uintptr(unsafe.Pointer(fontName)))

			oldFont, _, _ := procSelectObject.Call(hdc, titleFont)
			procSetTextColor.Call(hdc, rgb(248, 250, 252))
			nameTxt, _ := syscall.UTF16PtrFromString(st.name)
			r1 := rect{110, 14, cardW - 18, 43}
			procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(nameTxt)), ^uintptr(0), uintptr(unsafe.Pointer(&r1)), dtLeft|dtVCenter|dtSingleLine|dtEndEllipsis|dtNoPrefix)

			procSelectObject.Call(hdc, subFont)
			procSetTextColor.Call(hdc, rgb(156, 163, 175))
			subLine := "Troféu conquistado!"
			if st.theme == "steamdeck" || st.theme == "xbox" {
				subLine = "Conquista desbloqueada!"
			}
			if st.gameTitle != "" && !strings.EqualFold(st.gameTitle, "Pixelnite") {
				subLine += " · " + st.gameTitle
			}
			subTxt, _ := syscall.UTF16PtrFromString(subLine)
			r2 := rect{82, 46, cardW - 18, 70}
			procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(subTxt)), ^uintptr(0), uintptr(unsafe.Pointer(&r2)), dtLeft|dtVCenter|dtSingleLine|dtEndEllipsis|dtNoPrefix)

			procSelectObject.Call(hdc, oldFont)
			procDeleteObject.Call(titleFont)
			procDeleteObject.Call(subFont)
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
func ShowTrophyOverlay(theme, gameTitle, trophyName, tier, iconURL string) {
	go func() {
		bgR, bgG, bgB, _, _, _ := themePalette(theme)
		artPixels := fetchAndResizeIconBGRA(iconURL, 56, 56)
		cupPixels := renderTrophyCupBGRA(tier, bgR, bgG, bgB, 44)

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
		overlayState.artPixels = artPixels
		overlayState.artW = 56
		overlayState.artH = 56
		overlayState.cupPixels = cupPixels
		overlayState.cupSize = 44
		overlayMu.Unlock()

		const cardW = 420
		const cardH = 84
		screenW, _, _ := procGetSystemMetrics.Call(smCxScreen)
		screenH, _, _ := procGetSystemMetrics.Call(smCyScreen)

		posX := int(screenW) - cardW - 28
		posY := 28
		switch theme {
		case "ps4":
			posX = 28
			posY = 28
		case "xbox":
			posX = (int(screenW) - cardW) / 2
			posY = int(screenH) - cardH - 42
		case "steamdeck":
			posX = int(screenW) - cardW - 24
			posY = int(screenH) - cardH - 28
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

		procSetLayeredWinAttr.Call(hwnd, 0, 242, lwaAlpha)
		rgn, _, _ := procCreateRoundRectRgn.Call(0, 0, cardW+1, cardH+1, 18, 18)
		if rgn != 0 {
			procSetWindowRgn.Call(hwnd, rgn, 1)
		}

		procMessageBeep.Call(0x40) // MB_ICONASTERISK subtle ping
		procShowWindow.Call(hwnd, swShowNoActivate)
		procSetTimer.Call(hwnd, 1, 4800, 0)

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
