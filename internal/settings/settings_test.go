package settings

import (
	"os"
	"path/filepath"
	"testing"
)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	dir := t.TempDir()
	return &Store{
		filePath: filepath.Join(dir, "settings.json"),
		data:     defaultSettings(),
	}
}

func TestIntroVideoByTheme(t *testing.T) {
	s := newTestStore(t)

	saved, err := s.Update(Settings{
		Theme: "ps5",
		IntroVideoByTheme: map[string]string{
			"ps5": `C:\videos\ps5.mp4`,
			"ps4": `C:\videos\ps4.mp4`,
			"bad": `C:\videos\ignored.mp4`,
		},
	})
	if err != nil {
		t.Fatalf("Update failed: %v", err)
	}

	if got := saved.IntroVideoForTheme("ps5"); got != `C:\videos\ps5.mp4` {
		t.Errorf("expected ps5 video, got %q", got)
	}
	if got := saved.IntroVideoForTheme("ps4"); got != `C:\videos\ps4.mp4` {
		t.Errorf("expected ps4 video, got %q", got)
	}
	if got := saved.IntroVideoForTheme("xbox"); got != "" {
		t.Errorf("expected empty xbox video, got %q", got)
	}
	if _, exists := saved.IntroVideoByTheme["bad"]; exists {
		t.Errorf("expected unknown theme key to be dropped")
	}

	// Verify returned map is cloned
	saved.IntroVideoByTheme["xbox"] = `C:\videos\mutated.mp4`
	if got := s.Get().IntroVideoForTheme("xbox"); got != "" {
		t.Errorf("mutating Get/Update result affected store state: %q", got)
	}
}

func TestLegacyIntroVideoMigration(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "settings.json")
	legacyJSON := `{
		"introVideoPath": "C:\\videos\\legacy.mp4",
		"introVideoFit": "ambient",
		"playIntroOnFullscreen": true,
		"theme": "ps4"
	}`
	if err := os.WriteFile(path, []byte(legacyJSON), 0o644); err != nil {
		t.Fatalf("write legacy settings: %v", err)
	}

	s := &Store{
		filePath: path,
		data:     defaultSettings(),
	}
	if err := s.load(); err != nil {
		t.Fatalf("load failed: %v", err)
	}

	cfg := s.Get()
	if got := cfg.IntroVideoForTheme("ps4"); got != `C:\videos\legacy.mp4` {
		t.Fatalf("expected legacy video migrated to ps4, got %q", got)
	}
	if cfg.IntroVideoPath != "" {
		t.Errorf("expected legacy introVideoPath cleared after migration, got %q", cfg.IntroVideoPath)
	}

	// Removing the theme's video should not resurrect the legacy path
	delete(cfg.IntroVideoByTheme, "ps4")
	afterDelete, err := s.Update(cfg)
	if err != nil {
		t.Fatalf("Update after delete failed: %v", err)
	}
	if got := afterDelete.IntroVideoForTheme("ps4"); got != "" {
		t.Errorf("expected ps4 video to remain removed, got %q", got)
	}
	if got := afterDelete.IntroVideoVolume; got != 100 {
		t.Errorf("expected default introVideoVolume 100, got %d", got)
	}
	if !s.Get().TrophyNotificationsEnabled {
		t.Errorf("expected default TrophyNotificationsEnabled true")
	}

	clampedHigh, err := s.Update(Settings{IntroVideoVolume: 180})
	if err != nil {
		t.Fatalf("Update volume high failed: %v", err)
	}
	if clampedHigh.IntroVideoVolume != 100 {
		t.Errorf("expected volume clamped to 100, got %d", clampedHigh.IntroVideoVolume)
	}

	clampedLow, err := s.Update(Settings{IntroVideoVolume: -15})
	if err != nil {
		t.Fatalf("Update volume low failed: %v", err)
	}
	if clampedLow.IntroVideoVolume != 0 {
		t.Errorf("expected volume clamped to 0, got %d", clampedLow.IntroVideoVolume)
	}
}

func TestControllerSettingsNormalization(t *testing.T) {
	s := newTestStore(t)

	// Defaults
	def := s.Get().Controller
	if def.LightbarMode != "static" || def.LightbarColor != "#3b82f6" {
		t.Fatalf("unexpected lightbar defaults: %+v", def)
	}
	if def.LeftStickDeadzone != 8 || def.RightStickDeadzone != 8 || def.TriggerDeadzone != 5 {
		t.Fatalf("unexpected deadzone defaults: %+v", def)
	}

	// Out-of-range values & invalid hex
	saved, err := s.Update(Settings{
		Controller: ControllerSettings{
			LightbarMode:       "invalid",
			LightbarColor:      "blue",
			LeftStickDeadzone:  90,
			RightStickDeadzone: -5,
			TriggerDeadzone:    75,
			InvertLeftY:        true,
			SwapFaceButtons:    true,
		},
	})
	if err != nil {
		t.Fatalf("Update failed: %v", err)
	}
	if saved.Controller.LightbarMode != "static" {
		t.Errorf("expected fallback mode 'static', got %q", saved.Controller.LightbarMode)
	}
	if saved.Controller.LightbarColor != "#3b82f6" {
		t.Errorf("expected fallback color '#3b82f6', got %q", saved.Controller.LightbarColor)
	}
	if saved.Controller.LeftStickDeadzone != 45 || saved.Controller.RightStickDeadzone != 0 || saved.Controller.TriggerDeadzone != 40 {
		t.Errorf("unexpected clamped deadzones: %+v", saved.Controller)
	}

	// Explicit 0 deadzones and uppercase hex preserved/normalized
	savedZero, err := s.Update(Settings{
		Controller: ControllerSettings{
			LightbarMode:       "battery",
			LightbarColor:      "#FF00AA",
			LeftStickDeadzone:  0,
			RightStickDeadzone: 0,
			TriggerDeadzone:    0,
		},
	})
	if err != nil {
		t.Fatalf("Update zero failed: %v", err)
	}
	if savedZero.Controller.LightbarMode != "battery" || savedZero.Controller.LightbarColor != "#ff00aa" {
		t.Errorf("unexpected normalized lightbar: %+v", savedZero.Controller)
	}
	if savedZero.Controller.LeftStickDeadzone != 0 || savedZero.Controller.RightStickDeadzone != 0 || savedZero.Controller.TriggerDeadzone != 0 {
		t.Errorf("expected explicit 0 deadzones preserved, got %+v", savedZero.Controller)
	}
}

func TestStartFullscreenSetting(t *testing.T) {
	s := newTestStore(t)
	if s.Get().StartFullscreen {
		t.Fatal("expected StartFullscreen default to be false")
	}

	cfg := s.Get()
	cfg.StartFullscreen = true
	saved, err := s.Update(cfg)
	if err != nil {
		t.Fatalf("Update failed: %v", err)
	}
	if !saved.StartFullscreen {
		t.Fatal("expected StartFullscreen to be saved as true")
	}

	reloaded := &Store{
		filePath: s.filePath,
		data:     defaultSettings(),
	}
	if err := reloaded.load(); err != nil {
		t.Fatalf("reload failed: %v", err)
	}
	if !reloaded.Get().StartFullscreen {
		t.Fatal("expected StartFullscreen to persist across reload")
	}
}

func TestSteamDeckThemePersistence(t *testing.T) {
	s := newTestStore(t)
	saved, err := s.Update(Settings{
		Theme: "steamdeck",
		IntroVideoByTheme: map[string]string{
			"steamdeck": `C:\videos\deck.mp4`,
		},
	})
	if err != nil {
		t.Fatalf("Update failed: %v", err)
	}
	if saved.Theme != "steamdeck" {
		t.Fatalf("expected theme steamdeck, got %q", saved.Theme)
	}
	if got := saved.IntroVideoForTheme("steamdeck"); got != `C:\videos\deck.mp4` {
		t.Fatalf("expected steamdeck intro video, got %q", got)
	}
}

func TestBackgroundTrailerIsOptIn(t *testing.T) {
	path := filepath.Join(t.TempDir(), "settings.json")
	// Settings saved by a version that predates the option.
	if err := os.WriteFile(path, []byte(`{"theme": "ps5"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	s := &Store{filePath: path, data: defaultSettings()}
	if err := s.load(); err != nil {
		t.Fatalf("load failed: %v", err)
	}
	if s.Get().BackgroundTrailerEnabled {
		t.Fatal("background trailer must be off by default")
	}

	next := s.Get()
	next.BackgroundTrailerEnabled = true
	if _, err := s.Update(next); err != nil {
		t.Fatalf("Update failed: %v", err)
	}
	reloaded := &Store{filePath: path, data: defaultSettings()}
	if err := reloaded.load(); err != nil {
		t.Fatalf("reload failed: %v", err)
	}
	if !reloaded.Get().BackgroundTrailerEnabled {
		t.Error("expected the option to persist")
	}
}
