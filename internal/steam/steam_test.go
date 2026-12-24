package steam

import "testing"

func TestParseLoginUsersVDF(t *testing.T) {
	sample := `"users"
{
	"76561198000000001"
	{
		"AccountName"		"first_user"
		"PersonaName"		"Primeiro"
		"MostRecent"		"0"
	}
	"76561198000000002"
	{
		"AccountName"		"second_user"
		"PersonaName"		"Segundo"
		"MostRecent"		"1"
	}
}`
	got := ParseLoginUsersVDF(sample)
	if len(got) != 2 {
		t.Fatalf("expected 2 accounts, got %d", len(got))
	}
	if got[0].SteamID != "76561198000000002" || !got[0].MostRecent {
		t.Fatalf("expected most recent account first, got %+v", got[0])
	}
	if got[1].PersonaName != "Primeiro" {
		t.Fatalf("unexpected second account: %+v", got[1])
	}
}

func TestParseLibraryFoldersAndAppManifest(t *testing.T) {
	vdf := `"libraryfolders"
{
	"0"
	{
		"path"		"C:\\Program Files (x86)\\Steam"
	}
	"1"
	{
		"path"		"D:\\SteamLibrary"
	}
}`
	paths := ParseLibraryFoldersVDF(vdf)
	if len(paths) != 2 || paths[1] != `D:\SteamLibrary` {
		t.Fatalf("unexpected library paths: %+v", paths)
	}

	acf := `"AppState"
{
	"appid"		"1245620"
	"name"		"ELDEN RING"
	"installdir"	"ELDEN RING"
	"LastPlayed"	"1700000000"
}`
	app, ok := ParseAppManifest(acf, paths[1])
	if !ok {
		t.Fatal("expected valid manifest")
	}
	if app.AppID != 1245620 || app.Name != "ELDEN RING" || app.LastPlayedUnix != 1700000000 {
		t.Fatalf("unexpected app: %+v", app)
	}
}

func TestExtractSteamIDFromInput(t *testing.T) {
	if id := ExtractSteamIDFromInput("76561198012345678"); id != "76561198012345678" {
		t.Fatalf("expected raw SteamID64, got %q", id)
	}
	if id := ExtractSteamIDFromInput("https://steamcommunity.com/profiles/76561198012345678/games"); id != "76561198012345678" {
		t.Fatalf("expected SteamID64 from URL, got %q", id)
	}
	if id := ExtractSteamIDFromInput("https://steamcommunity.com/id/meuusuario"); id != "" {
		t.Fatalf("expected empty for vanity URL, got %q", id)
	}
}

func TestParseOwnedGamesXML(t *testing.T) {
	xmlData := `<?xml version="1.0" encoding="UTF-8"?>
<gamesList>
  <games>
    <game>
      <appID>1245620</appID>
      <name><![CDATA[ELDEN RING]]></name>
      <hoursOnRecord>1,234.5</hoursOnRecord>
      <logo>https://example.com/logo.jpg</logo>
    </game>
    <game>
      <appID>570</appID>
      <name>Dota 2</name>
      <hoursOnRecord></hoursOnRecord>
    </game>
  </games>
</gamesList>`
	games, err := ParseOwnedGamesXML([]byte(xmlData))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(games) != 2 {
		t.Fatalf("expected 2 games, got %d", len(games))
	}
	if games[0].PlaytimeMinutes != 74070 {
		t.Fatalf("expected 74070 minutes, got %d", games[0].PlaytimeMinutes)
	}
	if games[1].PlaytimeMinutes != 0 {
		t.Fatalf("expected 0 minutes, got %d", games[1].PlaytimeMinutes)
	}
}

func TestParseAchievementsXML(t *testing.T) {
	xmlData := `<?xml version="1.0" encoding="UTF-8"?>
<playerstats>
  <achievements>
    <achievement closed="1">
      <iconClosed>https://cdn.example/closed.jpg</iconClosed>
      <iconOpen>https://cdn.example/open.jpg</iconOpen>
      <name><![CDATA[Primeiro Passo]]></name>
      <apiname>ACH_FIRST</apiname>
      <description><![CDATA[Complete o tutorial]]></description>
    </achievement>
    <achievement closed="0">
      <iconClosed>https://cdn.example/closed2.jpg</iconClosed>
      <iconOpen>https://cdn.example/open2.jpg</iconOpen>
      <name><![CDATA[Mestre]]></name>
      <apiname>ACH_MASTER</apiname>
      <description><![CDATA[Finalize o jogo]]></description>
    </achievement>
  </achievements>
</playerstats>`
	achs, unlocked, err := ParseAchievementsXML([]byte(xmlData))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if unlocked != 1 || len(achs) != 2 {
		t.Fatalf("expected 1 unlocked of 2, got %d of %d", unlocked, len(achs))
	}
	if !achs[0].Unlocked || achs[0].IconURL != "https://cdn.example/closed.jpg" {
		t.Fatalf("unexpected first achievement: %+v", achs[0])
	}
	if achs[1].Unlocked || achs[1].IconURL != "https://cdn.example/open2.jpg" {
		t.Fatalf("unexpected second achievement: %+v", achs[1])
	}
}

func TestSteamID64ToAccountID(t *testing.T) {
	id, ok := SteamID64ToAccountID("76561198273114422")
	if !ok || id != 312848694 {
		t.Fatalf("expected 312848694, got %d (ok=%v)", id, ok)
	}
	if _, ok := SteamID64ToAccountID("invalid"); ok {
		t.Fatal("expected invalid steamID to fail")
	}
	if _, ok := SteamID64ToAccountID("12345"); ok {
		t.Fatal("expected small steamID to fail")
	}
}

func TestParseLocalConfigPlaytimes(t *testing.T) {
	sample := `"UserLocalConfigStore"
{
	"AppTickets"
	{
		"275850"		"deadbeef"
		"Playtime"		"999999"
	}
	"Software"
	{
		"Valve"
		{
			"Steam"
			{
				"apps"
				{
					"3405690"
					{
						"3405690_eula_0"		"1"
						"LastPlayed"		"1793585222"
						"BadgeData"		"020000000809"
						"Playtime"		"11544"
					}
					"275850"
					{
						"275850_eula_0"		"0"
						"LastPlayed"		"1789944369"
						"cloud"
						{
							"last_sync_state"		"synchronized"
							"Playtime"		"77777"
						}
						"autocloud"
						{
							"lastlaunch"		"1789940512"
							"lastexit"		"1789944367"
						}
						"BadgeData"		"020000000809"
						"Playtime"		"2606"
					}
					"1298140"
					{
						"LastPlayed"		"1774917168"
						"cloud"
						{
							"last_sync_state"		"synchronized"
						}
						"autocloud"
						{
							"lastlaunch"		"1774910822"
							"lastexit"		"1774917168"
						}
						"Playtime"		"108"
					}
					"2208920"
					{
						"LastPlayed"		"1797112238"
						"Playtime2wks"		"999"
						"Playtime"		"192"
						"perfreporting"
						{
							"weekstart"		"1797094116"
							"secondssubmitted"		"10860"
						}
					}
				}
			}
		}
	}
}`

	got := ParseLocalConfigPlaytimes(sample)
	checks := []struct {
		appID int
		mins  int
		last  int64
	}{
		{3405690, 11544, 1793585222},
		{275850, 2606, 1789944369},
		{1298140, 108, 1774917168},
		{2208920, 192, 1797112238},
	}
	for _, tc := range checks {
		lp, ok := got[tc.appID]
		if !ok {
			t.Fatalf("missing appID %d in parsed playtimes", tc.appID)
		}
		if lp.PlaytimeMinutes != tc.mins || lp.LastPlayedUnix != tc.last {
			t.Fatalf("appID %d: got %+v, want mins=%d last=%d", tc.appID, lp, tc.mins, tc.last)
		}
	}
}
