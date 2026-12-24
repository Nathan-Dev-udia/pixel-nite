package steam

import (
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"pixelnite/internal/metadata"
)

var (
	httpCli      = &http.Client{Timeout: 15 * time.Second}
	steamID64Re  = regexp.MustCompile(`\b(\d{17})\b`)
	profileURLRe = regexp.MustCompile(`steamcommunity\.com/profiles/(\d{17})`)
	vanityURLRe  = regexp.MustCompile(`steamcommunity\.com/id/([^/?#]+)`)
)

// ExtractSteamIDFromInput extracts a 17-digit SteamID64 directly if present.
func ExtractSteamIDFromInput(input string) string {
	trimmed := strings.TrimSpace(input)
	if m := profileURLRe.FindStringSubmatch(trimmed); len(m) >= 2 {
		return m[1]
	}
	if len(trimmed) == 17 && steamID64Re.MatchString(trimmed) {
		return trimmed
	}
	return ""
}

// ResolveSteamID resolves a SteamID64, profile URL, vanity URL, or vanity username.
func ResolveSteamID(input string, apiKey string) (string, error) {
	trimmed := strings.TrimSpace(input)
	if trimmed == "" {
		return "", errors.New("informe um SteamID64 ou URL do perfil Steam")
	}
	if id := ExtractSteamIDFromInput(trimmed); id != "" {
		return id, nil
	}

	vanity := trimmed
	if m := vanityURLRe.FindStringSubmatch(trimmed); len(m) >= 2 {
		vanity = m[1]
	}
	vanity = strings.Trim(vanity, "/")
	if vanity == "" {
		return "", errors.New("perfil Steam inválido")
	}

	// Prefer Web API when key is available.
	if key := strings.TrimSpace(apiKey); key != "" {
		endpoint := fmt.Sprintf("https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=%s&vanityurl=%s", url.QueryEscape(key), url.QueryEscape(vanity))
		body, err := httpGetBody(endpoint, false)
		if err == nil {
			var parsed struct {
				Response struct {
					SteamID string `json:"steamid"`
					Success int    `json:"success"`
				} `json:"response"`
			}
			if json.Unmarshal(body, &parsed) == nil && parsed.Response.Success == 1 && parsed.Response.SteamID != "" {
				return parsed.Response.SteamID, nil
			}
		}
	}

	// Fallback: public community XML.
	endpoint := fmt.Sprintf("https://steamcommunity.com/id/%s/?xml=1", url.PathEscape(vanity))
	body, err := httpGetBody(endpoint, false)
	if err != nil {
		return "", fmt.Errorf("não foi possível resolver perfil Steam: %w", err)
	}
	var doc struct {
		SteamID64 string `xml:"steamID64"`
		Error     string `xml:"error"`
	}
	if err := xml.Unmarshal(body, &doc); err != nil {
		return "", errors.New("resposta inválida ao consultar perfil Steam")
	}
	if strings.TrimSpace(doc.SteamID64) == "" {
		return "", errors.New("perfil Steam não encontrado")
	}
	return strings.TrimSpace(doc.SteamID64), nil
}

// FetchProfile fetches the Steam user's display name and avatar.
func FetchProfile(steamID string, apiKey string) (Profile, error) {
	id := strings.TrimSpace(steamID)
	if id == "" {
		return Profile{}, errors.New("SteamID vazio")
	}

	if key := strings.TrimSpace(apiKey); key != "" {
		endpoint := fmt.Sprintf("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=%s&steamids=%s", url.QueryEscape(key), url.QueryEscape(id))
		body, err := httpGetBody(endpoint, false)
		if err == nil {
			var parsed struct {
				Response struct {
					Players []struct {
						SteamID      string `json:"steamid"`
						PersonaName  string `json:"personaname"`
						AvatarFull   string `json:"avatarfull"`
						ProfileURL   string `json:"profileurl"`
						CommunityVis int    `json:"communityvisibilitystate"`
					} `json:"players"`
				} `json:"response"`
			}
			if json.Unmarshal(body, &parsed) == nil && len(parsed.Response.Players) > 0 {
				p := parsed.Response.Players[0]
				priv := "private"
				if p.CommunityVis == 3 {
					priv = "public"
				}
				return Profile{
					SteamID:      p.SteamID,
					PersonaName:  strings.TrimSpace(p.PersonaName),
					AvatarURL:    strings.TrimSpace(p.AvatarFull),
					ProfileURL:   strings.TrimSpace(p.ProfileURL),
					PrivacyState: priv,
				}, nil
			}
		}
	}

	endpoint := fmt.Sprintf("https://steamcommunity.com/profiles/%s/?xml=1", url.PathEscape(id))
	body, err := httpGetBody(endpoint, false)
	if err != nil {
		return Profile{}, fmt.Errorf("falha ao consultar perfil Steam: %w", err)
	}
	var doc struct {
		SteamID64    string `xml:"steamID64"`
		SteamID      string `xml:"steamID"`
		AvatarFull   string `xml:"avatarFull"`
		AvatarMedium string `xml:"avatarMedium"`
		PrivacyState string `xml:"privacyState"`
	}
	if err := xml.Unmarshal(body, &doc); err != nil {
		return Profile{}, err
	}
	avatar := strings.TrimSpace(doc.AvatarFull)
	if avatar == "" {
		avatar = strings.TrimSpace(doc.AvatarMedium)
	}
	name := strings.TrimSpace(doc.SteamID)
	if name == "" {
		name = id
	}
	return Profile{
		SteamID:      id,
		PersonaName:  name,
		AvatarURL:    avatar,
		ProfileURL:   fmt.Sprintf("https://steamcommunity.com/profiles/%s", id),
		PrivacyState: strings.TrimSpace(doc.PrivacyState),
	}, nil
}

// FetchOwnedGames fetches the user's Steam games and playtime.
func FetchOwnedGames(steamID string, apiKey string) ([]OwnedGame, error) {
	id := strings.TrimSpace(steamID)
	if id == "" {
		return nil, errors.New("nenhuma conta Steam conectada")
	}

	if key := strings.TrimSpace(apiKey); key != "" {
		endpoint := fmt.Sprintf(
			"https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=%s&steamid=%s&include_appinfo=1&include_played_free_games=1",
			url.QueryEscape(key),
			url.QueryEscape(id),
		)
		body, err := httpGetBody(endpoint, false)
		if err != nil {
			return nil, fmt.Errorf("falha ao consultar biblioteca via Web API: %w", err)
		}
		var parsed struct {
			Response struct {
				GameCount int `json:"game_count"`
				Games     []struct {
					AppID           int    `json:"appid"`
					Name            string `json:"name"`
					PlaytimeForever int    `json:"playtime_forever"`
					RTimeLastPlayed int64  `json:"rtime_last_played"`
					ImgIconURL      string `json:"img_icon_url"`
				} `json:"games"`
			} `json:"response"`
		}
		if err := json.Unmarshal(body, &parsed); err != nil {
			return nil, err
		}
		if len(parsed.Response.Games) == 0 {
			return nil, errors.New("lista de jogos vazia ou privada. No perfil Steam, defina 'Detalhes dos jogos' como Público")
		}
		out := make([]OwnedGame, 0, len(parsed.Response.Games))
		for _, g := range parsed.Response.Games {
			if g.AppID <= 0 {
				continue
			}
			out = append(out, OwnedGame{
				AppID:           g.AppID,
				Name:            strings.TrimSpace(g.Name),
				PlaytimeMinutes: g.PlaytimeForever,
				LastPlayedUnix:  g.RTimeLastPlayed,
			})
		}
		return out, nil
	}

	endpoint := fmt.Sprintf("https://steamcommunity.com/profiles/%s/games/?tab=all&xml=1", url.PathEscape(id))
	body, err := httpGetBody(endpoint, true)
	if err != nil {
		return nil, fmt.Errorf("falha ao consultar jogos públicos na Steam: %w", err)
	}
	games, err := ParseOwnedGamesXML(body)
	if err != nil {
		return nil, err
	}
	if len(games) == 0 {
		return nil, errors.New("lista de jogos privada ou vazia. Deixe 'Detalhes dos jogos' como Público na Steam ou informe uma Steam Web API Key")
	}
	return games, nil
}

// ParseOwnedGamesXML parses the XML returned by steamcommunity.com/profiles/<id>/games/?tab=all&xml=1.
func ParseOwnedGamesXML(body []byte) ([]OwnedGame, error) {
	var doc struct {
		Error string `xml:"error"`
		Games []struct {
			AppID         int    `xml:"appID"`
			Name          string `xml:"name"`
			Logo          string `xml:"logo"`
			HoursOnRecord string `xml:"hoursOnRecord"`
		} `xml:"games>game"`
	}
	if err := xml.Unmarshal(body, &doc); err != nil {
		return nil, errors.New("não foi possível ler a lista de jogos da Steam (perfil pode estar privado)")
	}
	if strings.TrimSpace(doc.Error) != "" {
		return nil, fmt.Errorf("Steam retornou erro: %s", strings.TrimSpace(doc.Error))
	}

	out := make([]OwnedGame, 0, len(doc.Games))
	for _, g := range doc.Games {
		if g.AppID <= 0 {
			continue
		}
		out = append(out, OwnedGame{
			AppID:           g.AppID,
			Name:            strings.TrimSpace(g.Name),
			PlaytimeMinutes: parseHoursToMinutes(g.HoursOnRecord),
			LogoURL:         strings.TrimSpace(g.Logo),
		})
	}
	return out, nil
}

func parseHoursToMinutes(raw string) int {
	clean := strings.TrimSpace(raw)
	if clean == "" {
		return 0
	}
	// Remove thousands separators like "1,234.5".
	clean = strings.ReplaceAll(clean, ",", "")
	h, err := strconv.ParseFloat(clean, 64)
	if err != nil || h <= 0 {
		return 0
	}
	return int(math.Round(h * 60))
}

// FetchPlayerAchievements fetches achievements with unlocked status for a Steam user and AppID.
func FetchPlayerAchievements(steamID string, appID int, apiKey string) ([]metadata.Achievement, int, error) {
	id := strings.TrimSpace(steamID)
	if id == "" || appID <= 0 {
		return nil, 0, errors.New("SteamID ou AppID inválido")
	}

	// Primary: public community XML (works without API key and includes icons + unlocked status).
	endpoint := fmt.Sprintf("https://steamcommunity.com/profiles/%s/stats/%d/?tab=achievements&xml=1&l=brazilian", url.PathEscape(id), appID)
	if body, err := httpGetBody(endpoint, true); err == nil {
		if achs, unlocked, pErr := ParseAchievementsXML(body); pErr == nil && len(achs) > 0 {
			return achs, unlocked, nil
		}
	}

	// Fallback: official Steam Web API if an API key is configured.
	key := strings.TrimSpace(apiKey)
	if key == "" {
		return nil, 0, errors.New("conquistas indisponíveis (perfil privado ou jogo sem conquistas)")
	}
	return fetchAchievementsWebAPI(id, appID, key)
}

// ParseAchievementsXML parses Steam community player stats achievements XML.
func ParseAchievementsXML(body []byte) ([]metadata.Achievement, int, error) {
	var doc struct {
		Error        string `xml:"error"`
		Achievements []struct {
			Closed      string `xml:"closed,attr"`
			IconClosed  string `xml:"iconClosed"`
			IconOpen    string `xml:"iconOpen"`
			Name        string `xml:"name"`
			APIName     string `xml:"apiname"`
			Description string `xml:"description"`
		} `xml:"achievements>achievement"`
	}
	if err := xml.Unmarshal(body, &doc); err != nil {
		return nil, 0, err
	}
	if strings.TrimSpace(doc.Error) != "" {
		return nil, 0, errors.New(strings.TrimSpace(doc.Error))
	}
	if len(doc.Achievements) == 0 {
		return nil, 0, errors.New("nenhuma conquista encontrada")
	}

	achs := make([]metadata.Achievement, 0, len(doc.Achievements))
	unlocked := 0
	for _, a := range doc.Achievements {
		isUnlocked := strings.TrimSpace(a.Closed) == "1"
		if isUnlocked {
			unlocked++
		}
		icon := strings.TrimSpace(a.IconClosed)
		if !isUnlocked && strings.TrimSpace(a.IconOpen) != "" {
			icon = strings.TrimSpace(a.IconOpen)
		}
		achs = append(achs, metadata.Achievement{
			APIName:     strings.TrimSpace(a.APIName),
			Name:        strings.TrimSpace(a.Name),
			Description: strings.TrimSpace(a.Description),
			IconURL:     icon,
			Unlocked:    isUnlocked,
		})
	}
	return achs, unlocked, nil
}

func fetchAchievementsWebAPI(steamID string, appID int, apiKey string) ([]metadata.Achievement, int, error) {
	achURL := fmt.Sprintf(
		"https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=%s&steamid=%s&appid=%d&l=brazilian",
		url.QueryEscape(apiKey),
		url.QueryEscape(steamID),
		appID,
	)
	achBody, err := httpGetBody(achURL, true)
	if err != nil {
		return nil, 0, err
	}
	var achResp struct {
		PlayerStats struct {
			Success      bool `json:"success"`
			Achievements []struct {
				APIName     string `json:"apiname"`
				Achieved    int    `json:"achieved"`
				Name        string `json:"name"`
				Description string `json:"description"`
			} `json:"achievements"`
		} `json:"playerstats"`
	}
	if err := json.Unmarshal(achBody, &achResp); err != nil || !achResp.PlayerStats.Success {
		return nil, 0, errors.New("não foi possível obter conquistas via Web API")
	}

	// Best-effort schema lookup for icons.
	type schemaMeta struct {
		icon        string
		iconGray    string
		displayName string
		desc        string
		hidden      bool
	}
	schemaMap := make(map[string]schemaMeta)
	schemaURL := fmt.Sprintf(
		"https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=%s&appid=%d&l=brazilian",
		url.QueryEscape(apiKey),
		appID,
	)
	if sb, sErr := httpGetBody(schemaURL, true); sErr == nil {
		var schemaResp struct {
			Game struct {
				AvailableGameStats struct {
					Achievements []struct {
						Name        string `json:"name"`
						DisplayName string `json:"displayName"`
						Description string `json:"description"`
						Hidden      int    `json:"hidden"`
						Icon        string `json:"icon"`
						IconGray    string `json:"icongray"`
					} `json:"achievements"`
				} `json:"availableGameStats"`
			} `json:"game"`
		}
		if json.Unmarshal(sb, &schemaResp) == nil {
			for _, s := range schemaResp.Game.AvailableGameStats.Achievements {
				schemaMap[strings.ToLower(strings.TrimSpace(s.Name))] = schemaMeta{
					icon:        s.Icon,
					iconGray:    s.IconGray,
					displayName: s.DisplayName,
					desc:        s.Description,
					hidden:      s.Hidden == 1,
				}
			}
		}
	}

	out := make([]metadata.Achievement, 0, len(achResp.PlayerStats.Achievements))
	unlocked := 0
	for _, a := range achResp.PlayerStats.Achievements {
		isUnlocked := a.Achieved == 1
		if isUnlocked {
			unlocked++
		}
		meta := schemaMap[strings.ToLower(strings.TrimSpace(a.APIName))]
		name := strings.TrimSpace(a.Name)
		if name == "" {
			name = meta.displayName
		}
		desc := strings.TrimSpace(a.Description)
		if desc == "" {
			desc = meta.desc
		}
		icon := meta.icon
		if !isUnlocked && meta.iconGray != "" {
			icon = meta.iconGray
		}
		out = append(out, metadata.Achievement{
			APIName:     strings.TrimSpace(a.APIName),
			Name:        name,
			Description: desc,
			IconURL:     icon,
			Hidden:      meta.hidden,
			Unlocked:    isUnlocked,
		})
	}
	return out, unlocked, nil
}

// FastArtworkURLs returns Steam CDN URLs for vertical cover and hero artwork.
func FastArtworkURLs(appID int) (string, string) {
	if appID <= 0 {
		return "", ""
	}
	header := fmt.Sprintf("https://cdn.cloudflare.steamstatic.com/steam/apps/%d/header.jpg", appID)
	cover := fmt.Sprintf("https://cdn.cloudflare.steamstatic.com/steam/apps/%d/library_600x900_2x.jpg", appID)
	hero := fmt.Sprintf("https://cdn.cloudflare.steamstatic.com/steam/apps/%d/library_hero.jpg", appID)

	if !headOK(cover) {
		cover = fmt.Sprintf("https://cdn.cloudflare.steamstatic.com/steam/apps/%d/library_600x900.jpg", appID)
		if !headOK(cover) {
			cover = header
		}
	}
	if !headOK(hero) {
		hero = header
	}
	return cover, hero
}

func headOK(target string) bool {
	headCli := &http.Client{Timeout: 4 * time.Second}
	req, err := http.NewRequest(http.MethodHead, target, nil)
	if err != nil {
		return false
	}
	resp, err := headCli.Do(req)
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

func httpGetBody(endpoint string, ptBR bool) ([]byte, error) {
	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Pixelnite/1.0")
	if ptBR {
		req.Header.Set("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
		req.Header.Set("Cookie", "Steam_Language=brazilian")
	}
	resp, err := httpCli.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Steam retornou status %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 8<<20))
}
