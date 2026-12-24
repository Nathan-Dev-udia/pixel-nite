package stores

import (
	"strings"
	"testing"
)

func TestParseEpicManifestJSON(t *testing.T) {
	raw := `{
		"AppName": "Sugar",
		"DisplayName": "Rocket League",
		"CatalogNamespace": "9773aa1aa54f4f7b80e44bef04986cea",
		"CatalogItemId": "530145df28a24424923f5828cc9031a1",
		"InstallLocation": "C:\\Games\\RocketLeague",
		"LaunchExecutable": "Binaries/Win64/RocketLeague.exe",
		"AppCategories": ["games", "applications"],
		"bIsIncompleteInstall": false
	}`
	g, ok := ParseEpicManifestJSON([]byte(raw))
	if !ok {
		t.Fatal("expected valid Epic game")
	}
	if g.Title != "Rocket League" || !strings.HasPrefix(g.LaunchURI, "com.epicgames.launcher://apps/") {
		t.Fatalf("unexpected Epic game: %+v", g)
	}

	ue := `{"DisplayName": "Unreal Engine 5.3", "AppCategories": ["engines"]}`
	if _, ok := ParseEpicManifestJSON([]byte(ue)); ok {
		t.Fatal("expected Unreal Engine to be filtered out")
	}
}

func TestParseGOGRegistryOutput(t *testing.T) {
	raw := `
HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\GOG.com\Games\1207658924
    gameID    REG_SZ    1207658924
    gameName    REG_SZ    The Witcher 3: Wild Hunt
    path    REG_SZ    D:\GOG\Witcher3
    exe    REG_SZ    D:\GOG\Witcher3\bin\x64\witcher3.exe
`
	games := ParseGOGRegistryOutput(raw)
	if len(games) != 1 {
		t.Fatalf("expected 1 GOG game, got %d", len(games))
	}
	if games[0].Title != "The Witcher 3: Wild Hunt" || games[0].Store != "gog" {
		t.Fatalf("unexpected GOG game: %+v", games[0])
	}
}

func TestParseMicrosoftGameConfig(t *testing.T) {
	xmlData := `<Game configVersion="1">
		<Identity Name="Microsoft.ForzaHorizon5" Publisher="CN=Microsoft" Version="1.0.0.0" />
		<ShellVisuals DefaultDisplayName="Forza Horizon 5" />
		<ExecutableList>
			<Executable Name="ForzaHorizon5.exe" Id="Forzahorizon5" />
		</ExecutableList>
	</Game>`
	pfnMap := map[string]string{"microsoft.forzahorizon5": "Microsoft.624F8B84B80_8wekyb3d8bbwe"}
	g, ok := ParseMicrosoftGameConfig([]byte(xmlData), `C:\XboxGames\Forza Horizon 5`, pfnMap)
	if !ok {
		t.Fatal("expected valid Xbox game")
	}
	wantURI := `shell:AppsFolder\Microsoft.624F8B84B80_8wekyb3d8bbwe!Forzahorizon5`
	if g.LaunchURI != wantURI {
		t.Fatalf("expected URI %q, got %q", wantURI, g.LaunchURI)
	}
}

func TestParseUbisoftRegistryOutput(t *testing.T) {
	raw := `
HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs\5059
    InstallDir    REG_SZ    C:/Games/ACValhalla/
`
	names := map[string]string{"5059": "Assassin's Creed Valhalla"}
	games := ParseUbisoftRegistryOutput(raw, names)
	if len(games) != 1 || games[0].LaunchURI != "uplay://launch/5059/0" {
		t.Fatalf("unexpected Ubisoft games: %+v", games)
	}
}

func TestParseEARegistryOutput(t *testing.T) {
	raw := `
HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\FC25
    DisplayName    REG_SZ    EA SPORTS FC 25
    Publisher    REG_SZ    Electronic Arts
    InstallLocation    REG_SZ    C:\Games\EA SPORTS FC 25
    DisplayIcon    REG_SZ    "C:\Games\EA SPORTS FC 25\FC25.exe",0
`
	games := ParseEARegistryOutput(raw)
	if len(games) != 1 || games[0].ExecutablePath != `C:\Games\EA SPORTS FC 25\FC25.exe` {
		t.Fatalf("unexpected EA games: %+v", games)
	}
}
