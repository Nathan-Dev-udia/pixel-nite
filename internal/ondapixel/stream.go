package ondapixel

import (
	"context"
	"errors"
	"fmt"
	"mime"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// EnsureStreamServer lazily starts an ephemeral loopback HTTP server (127.0.0.1:0)
// for true HTTP 206 byte-range video streaming and episode thumbnails.
// Zero port, zero goroutine, and zero RAM are allocated until first call.
func (s *Store) EnsureStreamServer() (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.streamBaseURL != "" && s.streamServer != nil {
		return s.streamBaseURL, nil
	}

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", fmt.Errorf("falha ao iniciar servidor local de mídia: %w", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/stream", s.handleStream)
	mux.HandleFunc("/thumb", s.handleThumb)
	mux.HandleFunc("/subtitle", s.handleSubtitle)

	srv := &http.Server{Handler: mux}
	s.streamListener = ln
	s.streamServer = srv
	s.streamBaseURL = "http://" + ln.Addr().String()

	go func() {
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			s.mu.Lock()
			if s.streamServer == srv {
				s.streamServer = nil
				s.streamListener = nil
				s.streamBaseURL = ""
			}
			s.mu.Unlock()
		}
	}()

	return s.streamBaseURL, nil
}

// ShutdownStreamServer gracefully stops the loopback streaming server if it was started.
func (s *Store) ShutdownStreamServer(ctx context.Context) {
	s.mu.Lock()
	srv := s.streamServer
	s.streamServer = nil
	s.streamListener = nil
	s.streamBaseURL = ""
	s.mu.Unlock()

	if srv != nil {
		_ = srv.Shutdown(ctx)
	}
}

func (s *Store) handleStream(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Range")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "método não permitido", http.StatusMethodNotAllowed)
		return
	}

	videoPath := r.URL.Query().Get("path")
	if strings.TrimSpace(videoPath) == "" {
		http.NotFound(w, r)
		return
	}
	if !s.IsAllowedMediaPath(videoPath) {
		http.Error(w, "acesso negado", http.StatusForbidden)
		return
	}
	info, err := os.Stat(videoPath)
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	ext := strings.ToLower(filepath.Ext(videoPath))
	if mime.TypeByExtension(ext) == "" {
		switch ext {
		case ".mkv":
			w.Header().Set("Content-Type", "video/x-matroska")
		case ".mp4", ".m4v":
			w.Header().Set("Content-Type", "video/mp4")
		case ".webm":
			w.Header().Set("Content-Type", "video/webm")
		case ".mov":
			w.Header().Set("Content-Type", "video/quicktime")
		case ".avi":
			w.Header().Set("Content-Type", "video/x-msvideo")
		case ".wmv":
			w.Header().Set("Content-Type", "video/x-ms-wmv")
		}
	}
	w.Header().Set("Cache-Control", "no-store")

	// Optional ffmpeg audio transcode fallback (video stays untouched via -c:v copy).
	if r.URL.Query().Get("transcodeAudio") == "1" && FFmpegAvailable() {
		audioIdx, _ := strconv.Atoi(r.URL.Query().Get("audioIdx"))
		startSec, _ := strconv.ParseFloat(r.URL.Query().Get("start"), 64)
		streamWithFFmpegAudio(w, r, videoPath, audioIdx, startSec)
		return
	}

	// Zero-CPU, 100%-seekable MKV audio track selection via 1-byte TrackType header patching.
	if atStr := strings.TrimSpace(r.URL.Query().Get("audioTrack")); atStr != "" && isMatroskaExt(ext) {
		if targetTrack, err := strconv.Atoi(atStr); err == nil && targetTrack > 0 {
			if probe, pErr := s.getMKVProbeCached(videoPath); pErr == nil {
				var hideOffsets []int64
				for _, t := range probe.RawTracks {
					if t.TrackType == 2 && t.TrackNumber != targetTrack && t.TrackTypeOffset > 0 {
						hideOffsets = append(hideOffsets, t.TrackTypeOffset)
					}
				}
				if len(hideOffsets) > 0 {
					f, fErr := os.Open(videoPath)
					if fErr == nil {
						defer f.Close()
						http.ServeContent(w, r, filepath.Base(videoPath), info.ModTime(), NewPatchedMKVReader(f, info.Size(), hideOffsets))
						return
					}
				}
			}
		}
	}

	http.ServeFile(w, r, videoPath)
}

func (s *Store) handleThumb(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "método não permitido", http.StatusMethodNotAllowed)
		return
	}

	fileName := r.URL.Query().Get("file")
	fullPath, err := s.ThumbFilePath(fileName)
	if err != nil {
		http.Error(w, "arquivo inválido", http.StatusBadRequest)
		return
	}
	info, err := os.Stat(fullPath)
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000")
	w.Header().Set("Content-Type", "image/jpeg")
	http.ServeFile(w, r, fullPath)
}

func (s *Store) handleSubtitle(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "método não permitido", http.StatusMethodNotAllowed)
		return
	}

	// Mode 1: embedded MKV subtitle extraction (?video=<path>&track=<trackNumber>).
	if videoParam := strings.TrimSpace(r.URL.Query().Get("video")); videoParam != "" {
		trackNum, err := strconv.Atoi(strings.TrimSpace(r.URL.Query().Get("track")))
		if err != nil || trackNum <= 0 {
			http.Error(w, "faixa de legenda inválida", http.StatusBadRequest)
			return
		}
		if !s.IsAllowedMediaPath(videoParam) {
			http.Error(w, "acesso negado", http.StatusForbidden)
			return
		}
		vtt, err := s.GetMKVSubtitleVTT(videoParam, trackNum)
		if err != nil {
			http.Error(w, "erro ao extrair legenda embutida: "+err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/vtt; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write([]byte(vtt))
		return
	}

	// Mode 2: external .srt / .vtt subtitle file (?path=<subPath>).
	subPath := r.URL.Query().Get("path")
	if strings.TrimSpace(subPath) == "" {
		http.NotFound(w, r)
		return
	}
	if !s.IsAllowedSubtitlePath(subPath) {
		http.Error(w, "acesso negado", http.StatusForbidden)
		return
	}
	info, err := os.Stat(subPath)
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	if info.Size() > maxSubtitleBytes {
		http.Error(w, "legenda excede o limite de 10 MB", http.StatusRequestEntityTooLarge)
		return
	}

	raw, err := os.ReadFile(subPath)
	if err != nil {
		http.Error(w, "erro ao ler legenda", http.StatusInternalServerError)
		return
	}

	ext := strings.ToLower(filepath.Ext(subPath))
	body := string(raw)
	if ext == ".srt" {
		body = ConvertSRTToVTT(raw)
	}

	w.Header().Set("Content-Type", "text/vtt; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte(body))
}
