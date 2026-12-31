//go:build windows

package captures

import (
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/draw"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"syscall"
	"unsafe"
)

const (
	cfDIB       = 8
	gmemMoveable = 0x0002
)

var (
	user32Clip          = syscall.NewLazyDLL("user32.dll")
	kernel32Clip        = syscall.NewLazyDLL("kernel32.dll")
	procOpenClipboard   = user32Clip.NewProc("OpenClipboard")
	procCloseClipboard  = user32Clip.NewProc("CloseClipboard")
	procEmptyClipboard  = user32Clip.NewProc("EmptyClipboard")
	procSetClipboardDat = user32Clip.NewProc("SetClipboardData")
	procGlobalAlloc     = kernel32Clip.NewProc("GlobalAlloc")
	procGlobalLock      = kernel32Clip.NewProc("GlobalLock")
	procGlobalUnlock    = kernel32Clip.NewProc("GlobalUnlock")
	procGlobalFree      = kernel32Clip.NewProc("GlobalFree")
)

// encodeImageAsDIB encodes an image as a 32-bit bottom-up BI_RGB DIB (BITMAPINFOHEADER + BGRA pixels)
// suitable for Win32 SetClipboardData(CF_DIB).
func encodeImageAsDIB(img image.Image) []byte {
	bounds := img.Bounds()
	w := bounds.Dx()
	h := bounds.Dy()
	if w <= 0 || h <= 0 {
		return nil
	}

	rgba := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.Draw(rgba, rgba.Bounds(), img, bounds.Min, draw.Src)

	const headerSize = 40
	pixelBytes := w * h * 4
	buf := make([]byte, headerSize+pixelBytes)

	// BITMAPINFOHEADER
	binary.LittleEndian.PutUint32(buf[0:4], headerSize)
	binary.LittleEndian.PutUint32(buf[4:8], uint32(int32(w)))
	binary.LittleEndian.PutUint32(buf[8:12], uint32(int32(h))) // positive = bottom-up DIB
	binary.LittleEndian.PutUint16(buf[12:14], 1)              // biPlanes
	binary.LittleEndian.PutUint16(buf[14:16], 32)             // biBitCount
	binary.LittleEndian.PutUint32(buf[16:20], 0)              // biCompression (BI_RGB)
	binary.LittleEndian.PutUint32(buf[20:24], uint32(pixelBytes))

	dst := headerSize
	for y := h - 1; y >= 0; y-- {
		rowStart := y * rgba.Stride
		for x := 0; x < w; x++ {
			s := rowStart + x*4
			buf[dst] = rgba.Pix[s+2]   // B
			buf[dst+1] = rgba.Pix[s+1] // G
			buf[dst+2] = rgba.Pix[s]   // R
			buf[dst+3] = rgba.Pix[s+3] // A
			dst += 4
		}
	}
	return buf
}

// CopyImageFileToClipboard decodes an image file (PNG/JPEG) and writes it to the Windows clipboard as CF_DIB.
func CopyImageFileToClipboard(filePath string) error {
	f, err := os.Open(filePath)
	if err != nil {
		return fmt.Errorf("não foi possível abrir a captura: %w", err)
	}
	defer f.Close()

	img, _, err := image.Decode(f)
	if err != nil {
		return fmt.Errorf("formato de imagem não suportado para cópia: %w", err)
	}

	dib := encodeImageAsDIB(img)
	if len(dib) == 0 {
		return errors.New("imagem vazia")
	}

	hMem, _, allocErr := procGlobalAlloc.Call(gmemMoveable, uintptr(len(dib)))
	if hMem == 0 {
		return fmt.Errorf("falha ao alocar memória para área de transferência: %v", allocErr)
	}

	ptr, _, lockErr := procGlobalLock.Call(hMem)
	if ptr == 0 {
		_, _, _ = procGlobalFree.Call(hMem)
		return fmt.Errorf("falha ao travar memória: %v", lockErr)
	}
	memSlice := unsafe.Slice((*byte)(unsafe.Pointer(ptr)), len(dib))
	copy(memSlice, dib)
	_, _, _ = procGlobalUnlock.Call(hMem)

	opened, _, openErr := procOpenClipboard.Call(0)
	if opened == 0 {
		_, _, _ = procGlobalFree.Call(hMem)
		return fmt.Errorf("não foi possível abrir a área de transferência: %v", openErr)
	}
	defer procCloseClipboard.Call()

	_, _, _ = procEmptyClipboard.Call()
	res, _, setErr := procSetClipboardDat.Call(cfDIB, hMem)
	if res == 0 {
		_, _, _ = procGlobalFree.Call(hMem)
		return fmt.Errorf("falha ao copiar imagem: %v", setErr)
	}
	// Ownership of hMem transfers to Windows after SetClipboardData succeeds.
	return nil
}
