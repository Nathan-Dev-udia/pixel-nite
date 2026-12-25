package library

import (
	"path/filepath"
	"testing"
)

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
