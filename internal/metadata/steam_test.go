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
