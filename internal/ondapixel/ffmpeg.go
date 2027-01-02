package ondapixel

import (
	"fmt"
	"net/http"
	"os/exec"
	"sync"

	"pixelnite/internal/winproc"
)

var (
	ffmpegOnce sync.Once
	ffmpegPath string
)

// FFmpegAvailable lazily checks if ffmpeg is installed on PATH (cached once per session).
func FFmpegAvailable() bool {
	ffmpegOnce.Do(func() {
		if p, err := exec.LookPath("ffmpeg"); err == nil {
			ffmpegPath = p
		}
	})
	return ffmpegPath != ""
}

// streamWithFFmpegAudio remuxes the original video stream verbatim (-c:v copy) while
// transcoding only the selected audio stream to stereo AAC so unsupported codecs (AC3/DTS/EAC3)
// play in WebView2 with zero loss of video quality.
func streamWithFFmpegAudio(w http.ResponseWriter, r *http.Request, videoPath string, audioIdx int, startSec float64) {
	if !FFmpegAvailable() {
		http.Error(w, "ffmpeg não disponível", http.StatusNotFound)
		return
	}

	args := []string{"-hide_banner", "-loglevel", "error"}
	if startSec > 0 {
		args = append(args, "-ss", fmt.Sprintf("%.2f", startSec))
	}
	args = append(args,
		"-i", videoPath,
		"-map", "0:v:0",
		"-map", fmt.Sprintf("0:a:%d", audioIdx),
		"-c:v", "copy",
		"-c:a", "aac",
		"-ac", "2",
		"-b:a", "192k",
		"-f", "matroska",
		"pipe:1",
	)

	cmd := exec.CommandContext(r.Context(), ffmpegPath, args...)
	winproc.HideWindow(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		http.Error(w, "falha ao criar pipe ffmpeg", http.StatusInternalServerError)
		return
	}
	if err := cmd.Start(); err != nil {
		http.Error(w, "falha ao iniciar ffmpeg", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "video/x-matroska")
	w.Header().Set("Cache-Control", "no-store")

	buf := make([]byte, 32*1024)
	flusher, canFlush := w.(http.Flusher)
	for {
		n, readErr := stdout.Read(buf)
		if n > 0 {
			if _, writeErr := w.Write(buf[:n]); writeErr != nil {
				break
			}
			if canFlush {
				flusher.Flush()
			}
		}
		if readErr != nil {
			break
		}
	}
	_ = cmd.Wait()
}
