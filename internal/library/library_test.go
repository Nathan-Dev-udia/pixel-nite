package library

import (
	"path/filepath"
	"testing"
	"time"

	"pixelnite/internal/metadata"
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

func TestSoftDeletePreservesHistoryAndRestores(t *testing.T) {
	filePath := filepath.Join(t.TempDir(), "library.json")
	store, err := NewStoreAt(filePath)
	if err != nil {
		t.Fatal(err)
	}

	g, err := store.Add(GameInput{
		Title:          "Elden Ring",
		ExecutablePath: `C:\Games\EldenRing\eldenring.exe`,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := store.RecordSession(g.ID, 7200); err != nil {
		t.Fatal(err)
	}
	_, err = store.ApplyMetadata(g.ID, metadata.GameMetadata{
		SteamAppID:           1245620,
		Title:                "Elden Ring",
		AchievementsTotal:    2,
		AchievementsUnlocked: 1,
		Achievements: []metadata.Achievement{
			{APIName: "ACH_1", Name: "Lord", Unlocked: true},
			{APIName: "ACH_2", Name: "Demigod", Unlocked: false},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	// Soft-delete hides from List() but keeps playtime & trophies in ListArchived().
	if err := store.Delete(g.ID); err != nil {
		t.Fatal(err)
	}
	if len(store.List()) != 0 {
		t.Fatalf("expected empty active list after Delete, got %d", len(store.List()))
	}
	archived := store.ListArchived()
	if len(archived) != 1 || archived[0].PlayTimeSeconds != 7200 || archived[0].AchievementsUnlocked != 1 || !archived[0].Removed {
		t.Fatalf("unexpected archived record: %+v", archived)
	}

	// Reload from disk to verify persistence.
	reloaded, err := NewStoreAt(filePath)
	if err != nil {
		t.Fatal(err)
	}
	if len(reloaded.List()) != 0 || len(reloaded.ListArchived()) != 1 {
		t.Fatalf("expected soft-delete persisted across reload: active=%d archived=%d", len(reloaded.List()), len(reloaded.ListArchived()))
	}

	// UpsertSteamGame with CreateIfMissing=false must NOT restore a removed game.
	if _, created, err := reloaded.UpsertSteamGame(SteamUpsertInput{
		SteamAppID:      1245620,
		Title:           "Elden Ring",
		PlayTimeSeconds: 9000,
		CreateIfMissing: false,
	}); err != nil || created || len(reloaded.List()) != 0 {
		t.Fatalf("passive UpsertSteamGame should not restore removed game: created=%v active=%d err=%v", created, len(reloaded.List()), err)
	}

	// Re-adding via Add() restores ID, playtime, and trophies.
	restored, err := reloaded.Add(GameInput{
		Title:          "Elden Ring",
		ExecutablePath: `C:\Games\EldenRing\eldenring.exe`,
	})
	if err != nil {
		t.Fatal(err)
	}
	if restored.ID != g.ID || restored.Removed || restored.PlayTimeSeconds != 7200 || restored.AchievementsUnlocked != 1 {
		t.Fatalf("Add() failed to restore preserved history: %+v", restored)
	}

	// Test BatchUpdate soft-delete + AddBatch restore.
	if _, err := reloaded.BatchUpdate(BatchUpdateInput{GameIDs: []string{g.ID}, DeleteGames: true}); err != nil {
		t.Fatal(err)
	}
	if len(reloaded.List()) != 0 || len(reloaded.ListArchived()) != 1 {
		t.Fatalf("BatchUpdate DeleteGames should soft-delete: active=%d archived=%d", len(reloaded.List()), len(reloaded.ListArchived()))
	}
	batchAdded, err := reloaded.AddBatch([]GameInput{{Title: "Elden Ring", ExecutablePath: `C:\Games\EldenRing\eldenring.exe`}})
	if err != nil || len(batchAdded) != 1 || batchAdded[0].PlayTimeSeconds != 7200 || batchAdded[0].AchievementsUnlocked != 1 {
		t.Fatalf("AddBatch failed to restore preserved history: %+v err=%v", batchAdded, err)
	}

	// Test UpsertSteamGame restore with CreateIfMissing=true.
	_ = reloaded.Delete(g.ID)
	steamRestored, created, err := reloaded.UpsertSteamGame(SteamUpsertInput{
		SteamAppID:      1245620,
		Title:           "Elden Ring",
		PlayTimeSeconds: 3600, // lower than preserved 7200 -> keep 7200
		CreateIfMissing: true,
	})
	if err != nil || !created || steamRestored.PlayTimeSeconds != 7200 || steamRestored.AchievementsUnlocked != 1 {
		t.Fatalf("UpsertSteamGame failed to restore history: %+v created=%v err=%v", steamRestored, created, err)
	}

	// Test UpsertStoreGame restore.
	_ = reloaded.Delete(g.ID)
	storeRestored, created, err := reloaded.UpsertStoreGame("gog", "Elden Ring", `C:\Games\EldenRing\eldenring.exe`, `C:\Games\EldenRing`)
	if err != nil || !created || storeRestored.PlayTimeSeconds != 7200 || storeRestored.AchievementsUnlocked != 1 {
		t.Fatalf("UpsertStoreGame failed to restore history: %+v created=%v err=%v", storeRestored, created, err)
	}

	// Test ApplyMetadata consolidation without double counting.
	_ = reloaded.Delete(g.ID)
	fresh, err := reloaded.Add(GameInput{
		Title:          "ER Custom Copy",
		ExecutablePath: `C:\Other\er_copy.exe`,
	})
	if err != nil {
		t.Fatal(err)
	}
	consolidated, err := reloaded.ApplyMetadata(fresh.ID, metadata.GameMetadata{
		SteamAppID:           1245620,
		Title:                "Elden Ring",
		AchievementsTotal:    2,
		AchievementsUnlocked: 0,
		Achievements: []metadata.Achievement{
			{APIName: "ACH_1", Name: "Lord", Unlocked: false},
			{APIName: "ACH_2", Name: "Demigod", Unlocked: false},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if consolidated.PlayTimeSeconds != 7200 || consolidated.AchievementsUnlocked != 1 {
		t.Fatalf("ApplyMetadata failed to inherit archived history: %+v", consolidated)
	}
	if len(reloaded.ListArchived()) != 0 {
		t.Fatalf("expected consolidated archived duplicate removed, got %d", len(reloaded.ListArchived()))
	}
}

func TestHasSteamAppOrTitle(t *testing.T) {
	store, err := NewStoreAt(filepath.Join(t.TempDir(), "library.json"))
	if err != nil {
		t.Fatal(err)
	}

	if store.HasSteamAppOrTitle(1091500, "Cyberpunk 2077") {
		t.Fatal("expected false before adding game")
	}

	g, _, err := store.UpsertSteamGame(SteamUpsertInput{
		SteamAppID:      1091500,
		Title:           "Cyberpunk 2077",
		CreateIfMissing: true,
	})
	if err != nil {
		t.Fatal(err)
	}

	if !store.HasSteamAppOrTitle(1091500, "Other Title") {
		t.Fatal("expected true matching by SteamAppID")
	}
	if !store.HasSteamAppOrTitle(0, "cyberpunk-2077!") {
		t.Fatal("expected true matching by normalized title")
	}

	// Must remain true after soft-delete so background auto-sync does not resurrect it.
	if err := store.Delete(g.ID); err != nil {
		t.Fatal(err)
	}
	if !store.HasSteamAppOrTitle(1091500, "Cyberpunk 2077") {
		t.Fatal("expected true for soft-deleted game by SteamAppID")
	}
	if !store.HasSteamAppOrTitle(0, "Cyberpunk 2077") {
		t.Fatal("expected true for soft-deleted game by title")
	}

	if store.HasSteamAppOrTitle(1245620, "Elden Ring") {
		t.Fatal("expected false for unrelated new game")
	}
}

func TestEmulateXInputDefaultsAndMigration(t *testing.T) {
	filePath := filepath.Join(t.TempDir(), "library.json")
	store, err := NewStoreAt(filePath)
	if err != nil {
		t.Fatal(err)
	}

	steamGame, created, err := store.UpsertSteamGame(SteamUpsertInput{
		SteamAppID:      2208920,
		Title:           "Assassin's Creed Valhalla",
		CreateIfMissing: true,
	})
	if err != nil || !created {
		t.Fatalf("UpsertSteamGame failed: created=%v err=%v", created, err)
	}
	if !steamGame.EmulateXInput {
		t.Fatalf("expected new Steam game to default EmulateXInput=true, got %+v", steamGame)
	}

	storeGame, created, err := store.UpsertStoreGame("epic", "Control", "com.epicgames.launcher://apps/control", "")
	if err != nil || !created {
		t.Fatalf("UpsertStoreGame failed: created=%v err=%v", created, err)
	}
	if !storeGame.EmulateXInput {
		t.Fatalf("expected new Store game to default EmulateXInput=true, got %+v", storeGame)
	}

	// Simulate legacy entries saved with emulateXInput: false and emulateXInputManual: false.
	store.mu.Lock()
	for i := range store.games {
		store.games[i].EmulateXInput = false
		store.games[i].EmulateXInputManual = false
	}
	// Also add a non-store local .exe game that must NOT be forced to true.
	localGame := Game{
		ID:             "local-manual-off",
		Title:          "Local Game",
		ExecutablePath: `C:\Games\local.exe`,
		EmulateXInput:  false,
	}
	store.games = append(store.games, localGame)
	if err := store.saveLocked(); err != nil {
		store.mu.Unlock()
		t.Fatal(err)
	}
	store.mu.Unlock()

	migrated, err := NewStoreAt(filePath)
	if err != nil {
		t.Fatal(err)
	}

	gotSteam, _ := migrated.Get(steamGame.ID)
	if !gotSteam.EmulateXInput {
		t.Fatalf("expected legacy Steam game migrated to EmulateXInput=true, got %+v", gotSteam)
	}
	gotStore, _ := migrated.Get(storeGame.ID)
	if !gotStore.EmulateXInput {
		t.Fatalf("expected legacy Store game migrated to EmulateXInput=true, got %+v", gotStore)
	}
	gotLocal, _ := migrated.Get(localGame.ID)
	if gotLocal.EmulateXInput {
		t.Fatalf("expected non-store local game to stay EmulateXInput=false, got %+v", gotLocal)
	}

	// Explicitly turning off EmulateXInput via Update must persist and prevent migration.
	updatedSteam, err := migrated.Update(steamGame.ID, GameInput{
		Title:          gotSteam.Title,
		ExecutablePath: gotSteam.ExecutablePath,
		WorkingDir:     "",
		EmulateXInput:  false,
	})
	if err != nil {
		t.Fatal(err)
	}
	if updatedSteam.EmulateXInput || !updatedSteam.EmulateXInputManual {
		t.Fatalf("expected Update to mark EmulateXInputManual=true and false value: %+v", updatedSteam)
	}
	if updatedSteam.WorkingDir != "" {
		t.Fatalf("expected Update not to set WorkingDir for steam:// URI, got %q", updatedSteam.WorkingDir)
	}

	reloaded1, err := NewStoreAt(filePath)
	if err != nil {
		t.Fatal(err)
	}
	if g, _ := reloaded1.Get(steamGame.ID); g.EmulateXInput {
		t.Fatalf("expected manual EmulateXInput=false via Update to persist across reload: %+v", g)
	}

	// Explicitly turning off EmulateXInput via BatchUpdate must persist and prevent migration.
	emuFalse := false
	if _, err := reloaded1.BatchUpdate(BatchUpdateInput{
		GameIDs:          []string{storeGame.ID},
		SetEmulateXInput: &emuFalse,
	}); err != nil {
		t.Fatal(err)
	}
	reloaded2, err := NewStoreAt(filePath)
	if err != nil {
		t.Fatal(err)
	}
	if g, _ := reloaded2.Get(storeGame.ID); g.EmulateXInput || !g.EmulateXInputManual {
		t.Fatalf("expected manual EmulateXInput=false via BatchUpdate to persist across reload: %+v", g)
	}
}
