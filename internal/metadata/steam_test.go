package metadata

import (
	"os"
	"path/filepath"
	"testing"
)

func TestParseValveSSRAchievements(t *testing.T) {
	html := `<!doctype html><html><head>
<script type="application/json" id="valve-ssr-data">
{"route":"/achievements/:appid","loaderData":["{\"achievements\":[{\"api_name\":\"ACH_01\",\"name\":\"First Win\",\"description\":\"Win once.\",\"hidden\":false,\"icon_achieved\":\"abc.jpg\"},{\"api_name\":\"ACH_02\",\"name\":\"Secret\",\"description\":\"Top secret.\",\"hidden\":true,\"icon_achieved\":\"https://cdn.example.com/sec.jpg\"},{\"api_name\":\"ACH_01\",\"name\":\"First Win Dup\",\"description\":\"Dup\",\"hidden\":false,\"icon_achieved\":\"abc.jpg\"}]}" ]}
</script></head></html>`

	got, err := parseValveSSRAchievements(html, 12345)
	if err != nil {
		t.Fatalf("parseValveSSRAchievements failed: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("expected 2 deduplicated achievements, got %d: %+v", len(got), got)
	}
	if got[0].APIName != "ACH_01" || got[0].Description != "Win once." || got[0].Hidden {
		t.Fatalf("unexpected first achievement: %+v", got[0])
	}
	wantIcon := "https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/12345/abc.jpg"
	if got[0].IconURL != wantIcon {
		t.Fatalf("expected icon %q, got %q", wantIcon, got[0].IconURL)
	}
	if got[1].APIName != "ACH_02" || !got[1].Hidden || got[1].IconURL != "https://cdn.example.com/sec.jpg" {
		t.Fatalf("unexpected second achievement: %+v", got[1])
	}
}

func TestParseValveSSRAchievementsRenderContextQueryData(t *testing.T) {
	html := `<!doctype html><html><head>
<script type="application/json" id="valve-ssr-data">
{"route":"/achievements/:appid","loaderData":["{\"steamid\":\"0\"}"],"renderContext":{"queryData":"{\"queries\":[{\"state\":{\"data\":{\"appid\":3768760,\"language\":\"brazilian\",\"groups\":[{\"id\":0,\"achievements\":[{\"api_name\":\"KNT_Achievement_01\",\"name\":\"Quebra-Gelo\",\"description\":\"Sobreviva ao acidente de helicóptero\",\"hidden\":true,\"icon_achieved\":\"b3332b48b48964e7ddb245b4cfe6672b33df1c68.jpg\"},{\"api_name\":\"KNT_Achievement_02\",\"name\":\"De Malta com Amor\",\"description\":\"Conclua o treinamento\",\"hidden\":false,\"icon_achieved\":\"def456.jpg\"}]}]}}}]}"}}
</script></head></html>`

	got, err := parseValveSSRAchievements(html, 3768760)
	if err != nil {
		t.Fatalf("parseValveSSRAchievements failed: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("expected 2 achievements from renderContext.queryData, got %d: %+v", len(got), got)
	}
	if got[0].APIName != "KNT_Achievement_01" || got[0].Name != "Quebra-Gelo" || !got[0].Hidden {
		t.Fatalf("unexpected first achievement: %+v", got[0])
	}
	if got[1].APIName != "KNT_Achievement_02" || got[1].Name != "De Malta com Amor" || got[1].Hidden {
		t.Fatalf("unexpected second achievement: %+v", got[1])
	}
}

func TestLoadUnlockedFromJSON(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "achievements.json")
	content := `{
  "ACH_01": { "earned": true },
  "ach_02": { "earned": false },
  "Ach_03": { "earned": true }
}`
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	ids, count, ok := loadUnlockedFromJSON(path)
	if !ok {
		t.Fatal("expected ok=true")
	}
	if count != 2 {
		t.Fatalf("expected count=2, got %d", count)
	}
	if !ids["ach_01"] || !ids["ach_03"] || ids["ach_02"] {
		t.Fatalf("unexpected ids: %+v", ids)
	}
}

func TestLoadUnlockedFromINI(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "achievements.ini")
	content := `; comment
[ACH_ALPHA]
Achieved=1

[ACH_BETA]
Achieved=0

[ACH_GAMMA]
State=1
`
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	ids, count, ok := loadUnlockedFromINI(path)
	if !ok {
		t.Fatal("expected ok=true")
	}
	if count != 2 {
		t.Fatalf("expected count=2, got %d", count)
	}
	if !ids["ach_alpha"] || !ids["ach_gamma"] || ids["ach_beta"] {
		t.Fatalf("unexpected ids: %+v", ids)
	}
}

func TestBuildSteamArtworkPair(t *testing.T) {
	const fmtStr = "steam/apps/753640/${FILENAME}?t=123"
	const base = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/753640/"

	full := buildSteamArtworkPair(
		fmtStr,
		"h1/header.jpg", "h1/header_2x.jpg",
		"m1/capsule_616x353.jpg", "m1/capsule_616x353_2x.jpg",
		"hc1/hero_capsule.jpg", "hc1/hero_capsule_2x.jpg",
		"library_600x900.jpg", "library_600x900_2x.jpg",
		"library_hero.jpg", "library_hero_2x.jpg",
	)
	if full.CoverURL != base+"h1/header.jpg?t=123" {
		t.Fatalf("unexpected CoverURL: %q", full.CoverURL)
	}
	if full.SquareCoverURL != base+"hc1/hero_capsule_2x.jpg?t=123" {
		t.Fatalf("unexpected SquareCoverURL: %q", full.SquareCoverURL)
	}
	if full.PortraitCoverURL != base+"library_600x900_2x.jpg?t=123" {
		t.Fatalf("unexpected PortraitCoverURL: %q", full.PortraitCoverURL)
	}
	if full.HeroURL != base+"library_hero_2x.jpg?t=123" {
		t.Fatalf("unexpected HeroURL: %q", full.HeroURL)
	}

	// Fallback when hero_capsule is missing: square falls back to library_capsule_2x / library_capsule.
	fallback := buildSteamArtworkPair(
		fmtStr,
		"header.jpg", "",
		"capsule_616x353.jpg", "",
		"", "",
		"portrait.png", "",
		"", "",
	)
	if fallback.SquareCoverURL != base+"portrait.png?t=123" {
		t.Fatalf("expected SquareCoverURL fallback to portrait.png, got %q", fallback.SquareCoverURL)
	}
	if fallback.PortraitCoverURL != base+"portrait.png?t=123" {
		t.Fatalf("expected PortraitCoverURL fallback to portrait.png, got %q", fallback.PortraitCoverURL)
	}
	if fallback.HeroURL != base+"capsule_616x353.jpg?t=123" {
		t.Fatalf("expected HeroURL fallback to main capsule, got %q", fallback.HeroURL)
	}
}
