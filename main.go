package main

import (
	"embed"
	"net/http"
	"strings"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

// AppVersion is overridden at build time via -ldflags "-X main.AppVersion=..."
var AppVersion = "1.0.0"

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	// Create an instance of the app structure
	app := NewApp()

	// Create application with options
	err := wails.Run(&options.App{
		Title:      "Pixelnite",
		Width:      1240,
		Height:     800,
		MinWidth:   920,
		MinHeight:  600,
		Fullscreen: app.ShouldStartFullscreen(),
		AssetServer: &assetserver.Options{
			Assets: assets,
			Middleware: func(next http.Handler) http.Handler {
				return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					if r.URL.Path == "/local-media/intro-video" {
						app.serveIntroVideo(w, r)
						return
					}
					if strings.HasPrefix(r.URL.Path, "/local-media/captures/") {
						app.serveCapture(w, r)
						return
					}
					next.ServeHTTP(w, r)
				})
			},
		},
		BackgroundColour: &options.RGBA{R: 13, G: 16, B: 23, A: 1},
		OnStartup:        app.startup,
		OnDomReady:       app.domReady,
		OnShutdown:       app.shutdown,
		Bind: []interface{}{
			app,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
