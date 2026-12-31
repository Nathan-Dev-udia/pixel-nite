package library

import (
	"path/filepath"
	"testing"
	"time"
)

func TestAutomaticCompletionStatuses(t *testing.T) {
	store, err := NewStoreAt(filepath.Join(t.TempDir(), "library.json"))
	if err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC()
	gOldUnplayed, _ := store.Add(GameInput{Title: "Old Backlog", ExecutablePath: `C:\Games\old.exe`})
	gPrevUnplayed, _ := store.Add(GameInput{Title: "Next In Queue", ExecutablePath: `C:\Games\queue.exe`})
	gPlaying, _ := store.Add(GameInput{Title: "Currently Playing", ExecutablePath: `C:\Games\play.exe`})
	gStoryDone, _ := store.Add(GameInput{Title: "Story Done", ExecutablePath: `C:\Games\story.exe`})
	gPlat, _ := store.Add(GameInput{Title: "Platinum Game", ExecutablePath: `C:\Games\plat.exe`})
	gPaused, _ := store.Add(GameInput{Title: "Paused Game", ExecutablePath: `C:\Games\paused.exe`})
	gDropped, _ := store.Add(GameInput{Title: "Dropped Game", ExecutablePath: `C:\Games\dropped.exe`})

	store.mu.Lock()
	for i := range store.games {
		switch store.games[i].ID {
		case gOldUnplayed.ID:
			store.games[i].CreatedAt = now.Add(-10 * 24 * time.Hour).Format(time.RFC3339)
		case gPrevUnplayed.ID:
			store.games[i].CreatedAt = now.Add(-5 * 24 * time.Hour).Format(time.RFC3339)
		case gPlaying.ID:
			store.games[i].CreatedAt = now.Add(-2 * 24 * time.Hour).Format(time.RFC3339)
			store.games[i].LastPlayedAt = now.Add(-2 * time.Hour).Format(time.RFC3339)
		case gStoryDone.ID:
			store.games[i].LastPlayedAt = now.Add(-45 * 24 * time.Hour).Format(time.RFC3339)
			store.games[i].AchievementsTotal = 20
			store.games[i].AchievementsUnlocked = 10
			store.games[i].Achievements = []Achievement{{APIName: "END_GAME", Name: "Conclua a história principal", Unlocked: true}}
		case gPlat.ID:
			store.games[i].LastPlayedAt = now.Add(-45 * 24 * time.Hour).Format(time.RFC3339)
			store.games[i].AchievementsTotal = 10
			store.games[i].AchievementsUnlocked = 10
		case gPaused.ID:
			store.games[i].LastPlayedAt = now.Add(-11 * 24 * time.Hour).Format(time.RFC3339)
		case gDropped.ID:
			store.games[i].LastPlayedAt = now.Add(-31 * 24 * time.Hour).Format(time.RFC3339)
		}
	}
	changed := store.reconcileStatusesLocked(now)
	store.mu.Unlock()
	if !changed {
		t.Fatal("expected statuses to change during reconciliation")
	}

	got := func(id string) string {
		g, err := store.Get(id)
		if err != nil {
			t.Fatal(err)
		}
		return g.CompletionStatus
	}

	if got(gOldUnplayed.ID) != "" {
		t.Fatalf("expected old unplayed game to remain '', got %q", got(gOldUnplayed.ID))
	}
	if got(gPrevUnplayed.ID) != "backlog" {
		t.Fatalf("expected last unplayed game before playing to be 'backlog', got %q", got(gPrevUnplayed.ID))
	}
	if got(gPlaying.ID) != "playing" {
		t.Fatalf("expected active game to be 'playing', got %q", got(gPlaying.ID))
	}
	if got(gStoryDone.ID) != "completed" {
		t.Fatalf("expected story completion game to stay 'completed', got %q", got(gStoryDone.ID))
	}
	if got(gPlat.ID) != "beaten_100" {
		t.Fatalf("expected 100%% game to stay 'beaten_100', got %q", got(gPlat.ID))
	}
	if got(gPaused.ID) != "on_hold" {
		t.Fatalf("expected 11-day idle game to be 'on_hold', got %q", got(gPaused.ID))
	}
	if got(gDropped.ID) != "dropped" {
		t.Fatalf("expected 31-day idle game to be 'dropped', got %q", got(gDropped.ID))
	}

	// Launching a paused game moves it back to "playing".
	if err := store.MarkLaunched(gPaused.ID); err != nil {
		t.Fatal(err)
	}
	if got(gPaused.ID) != "playing" {
		t.Fatalf("expected launched game to move to 'playing', got %q", got(gPaused.ID))
	}
}

func TestExtendedGameFieldsAndBatchUpdate(t *testing.T) {
	store, err := NewStoreAt(filepath.Join(t.TempDir(), "library.json"))
	if err != nil {
		t.Fatal(err)
	}

	g1, err := store.Add(GameInput{
		Title:            "Hollow Knight",
		ExecutablePath:   `C:\Games\hk.exe`,
		CompletionStatus: "playing",
		Tags:             []string{"Indie", "Metroidvania", "indie"},
		Platform:         "PC",
		LaunchOptions: []LaunchOption{
			{Name: "DirectX 12", Args: "-dx12"},
			{Name: "DirectX 11", Args: "-dx11"},
		},
		PreLaunchScript: "Write-Output 'start'",
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(g1.Tags) != 2 || len(g1.LaunchOptions) != 2 || g1.CompletionStatus != "playing" {
		t.Fatalf("unexpected game fields: %+v", g1)
	}

	g2, err := store.Add(GameInput{
		Title:          "Celeste",
		ExecutablePath: `C:\Games\celeste.exe`,
	})
	if err != nil {
		t.Fatal(err)
	}

	status := "completed"
	emu := false
	updated, err := store.BatchUpdate(BatchUpdateInput{
		GameIDs:             []string{g1.ID, g2.ID},
		SetCompletionStatus: &status,
		AddTags:             []string{"Favorito"},
		RemoveTags:          []string{"Metroidvania"},
		SetEmulateXInput:    &emu,
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range updated {
		if g.CompletionStatus != "completed" || g.EmulateXInput {
			t.Fatalf("batch update failed for %s: %+v", g.Title, g)
		}
		foundFav := false
		for _, tag := range g.Tags {
			if tag == "Favorito" {
				foundFav = true
			}
			if tag == "Metroidvania" {
				t.Fatalf("expected Metroidvania removed from %s", g.Title)
			}
		}
		if !foundFav {
			t.Fatalf("expected Favorito tag added to %s", g.Title)
		}
	}

	afterDel, err := store.BatchUpdate(BatchUpdateInput{
		GameIDs:     []string{g2.ID},
		DeleteGames: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(afterDel) != 1 || afterDel[0].ID != g1.ID {
		t.Fatalf("expected only g1 remaining, got %+v", afterDel)
	}
}
