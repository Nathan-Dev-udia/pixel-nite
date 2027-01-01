package metadata

import (
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// SearchResult represents a Steam store search hit in PT-BR.
type SearchResult struct {
	AppID     int    `json:"appId"`
	Name      string `json:"name"`
	TinyImage string `json:"tinyImage"`
}

// Achievement holds a Steam trophy/achievement entry.
type Achievement struct {
	APIName     string `json:"apiName,omitempty"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	IconURL     string `json:"iconUrl"`
	Hidden      bool   `json:"hidden,omitempty"`
	Unlocked    bool   `json:"unlocked"`
}

// GameMetadata contains PT-BR metadata fetched from Steam Store plus local achievement counts.
type GameMetadata struct {
	SteamAppID           int           `json:"steamAppId"`
	Title                string        `json:"title"`
	Synopsis             string        `json:"synopsis"`
	Developer            string        `json:"developer"`
	ReleaseDate          string        `json:"releaseDate"`
	Genres               []string      `json:"genres"`
	CoverURL             string        `json:"coverUrl"`
	SquareCoverURL       string        `json:"squareCoverUrl,omitempty"`
	PortraitCoverURL     string        `json:"portraitCoverUrl,omitempty"`
	HeroURL              string        `json:"heroUrl"`
	AchievementsTotal    int           `json:"achievementsTotal"`
	AchievementsUnlocked int           `json:"achievementsUnlocked"`
	Achievements         []Achievement `json:"achievements"`
}

var (
	htmlTagRe = regexp.MustCompile(`<[^>]+>`)
	spaceRe   = regexp.MustCompile(`\s+`)
	httpCli   = &http.Client{Timeout: 12 * time.Second}
)

// NormalizeSearchQuery turns filenames like "SparkingZERO" or "007FirstLight" into cleaner search terms.
func NormalizeSearchQuery(raw string) string {
	s := strings.TrimSpace(raw)
	s = strings.TrimSuffix(s, filepath.Ext(s))
	s = strings.ReplaceAll(s, "_", " ")
	s = strings.ReplaceAll(s, "-", " ")
	s = strings.ReplaceAll(s, ".", " ")

	runes := []rune(s)
	var b strings.Builder
	for i, r := range runes {
		if i > 0 {
			prev := runes[i-1]
			// Split lower/digit -> Upper (e.g. "SparkingZERO", "007First")
			if unicode.IsUpper(r) && (unicode.IsLower(prev) || unicode.IsDigit(prev)) {
				b.WriteRune(' ')
			} else if unicode.IsUpper(r) && unicode.IsUpper(prev) && i+1 < len(runes) && unicode.IsLower(runes[i+1]) {
				// Split acronym boundary (e.g. "GTAOnline" -> "GTA Online")
				b.WriteRune(' ')
			} else if unicode.IsDigit(r) && unicode.IsLetter(prev) {
				b.WriteRune(' ')
			}
		}
		b.WriteRune(r)
	}
	return strings.TrimSpace(spaceRe.ReplaceAllString(b.String(), " "))
}

type steamSearchResponse struct {
	Items []struct {
		ID        int    `json:"id"`
		Name      string `json:"name"`
		TinyImage string `json:"tiny_image"`
	} `json:"items"`
}

// SearchSteamPTBR searches the Steam Store in Brazilian Portuguese.
func SearchSteamPTBR(query string) ([]SearchResult, error) {
	norm := NormalizeSearchQuery(query)
	if norm == "" {
		return nil, errors.New("informe um nome de jogo para buscar")
	}

	endpoint := "https://store.steampowered.com/api/storesearch/?term=" + url.QueryEscape(norm) + "&l=brazilian&cc=BR"
	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Pixelnite/1.0")

	resp, err := httpCli.Do(req)
	if err != nil {
		return nil, fmt.Errorf("falha ao consultar Steam: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Steam retornou status %d", resp.StatusCode)
	}

	var parsed steamSearchResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}

	results := make([]SearchResult, 0, len(parsed.Items))
	for _, item := range parsed.Items {
		results = append(results, SearchResult{
			AppID:     item.ID,
			Name:      item.Name,
			TinyImage: item.TinyImage,
		})
	}
	return results, nil
}

type steamAppDetailsEnvelope struct {
	Success bool `json:"success"`
	Data    struct {
		Name             string   `json:"name"`
		ShortDescription string   `json:"short_description"`
		HeaderImage      string   `json:"header_image"`
		Developers       []string `json:"developers"`
		ReleaseDate      struct {
			Date string `json:"date"`
		} `json:"release_date"`
		Genres []struct {
			Description string `json:"description"`
		} `json:"genres"`
		Achievements struct {
			Total       int `json:"total"`
			Highlighted []struct {
				Name string `json:"name"`
				Path string `json:"path"`
			} `json:"highlighted"`
		} `json:"achievements"`
	} `json:"data"`
}

// FetchSteamDetailsPTBR fetches full PT-BR details, cover/hero art, and highlighted trophies for a Steam AppID.
func FetchSteamDetailsPTBR(appID int) (GameMetadata, error) {
	if appID <= 0 {
		return GameMetadata{}, errors.New("AppID inválido")
	}

	endpoint := fmt.Sprintf("https://store.steampowered.com/api/appdetails?appids=%d&l=brazilian&cc=BR", appID)
	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return GameMetadata{}, err
	}
	req.Header.Set("User-Agent", "Pixelnite/1.0")

	resp, err := httpCli.Do(req)
	if err != nil {
		return GameMetadata{}, fmt.Errorf("falha ao baixar detalhes na Steam: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return GameMetadata{}, fmt.Errorf("Steam retornou status %d", resp.StatusCode)
	}

	var wrapper map[string]steamAppDetailsEnvelope
	if err := json.NewDecoder(resp.Body).Decode(&wrapper); err != nil {
		return GameMetadata{}, err
	}

	entry, ok := wrapper[strconv.Itoa(appID)]
	if !ok || !entry.Success {
		return GameMetadata{}, errors.New("jogo não encontrado na Steam")
	}

	data := entry.Data
	genres := make([]string, 0, len(data.Genres))
	for _, g := range data.Genres {
		if g.Description != "" {
			genres = append(genres, g.Description)
		}
	}

	dev := ""
	if len(data.Developers) > 0 {
		dev = data.Developers[0]
	}

	assets := fetchSteamStoreAssets(appID)
	coverURL := assets.CoverURL
	squareCoverURL := assets.SquareCoverURL
	portraitCoverURL := assets.PortraitCoverURL
	heroURL := assets.HeroURL
	if coverURL == "" {
		coverURL = resolveCoverURL(appID, data.HeaderImage)
	}
	if heroURL == "" {
		heroURL = resolveHeroURL(appID, data.HeaderImage)
	}

	achievements, err := fetchAllSteamAchievementsPTBR(appID)
	if err != nil || len(achievements) == 0 {
		achievements = make([]Achievement, 0, len(data.Achievements.Highlighted))
		for _, a := range data.Achievements.Highlighted {
			achievements = append(achievements, Achievement{
				Name:    a.Name,
				IconURL: a.Path,
			})
		}
	}

	unlockedIDs, unlocked := LoadLocalUnlockedAchievementIDs(appID)
	if len(unlockedIDs) > 0 {
		matched := 0
		for i := range achievements {
			key := strings.ToLower(strings.TrimSpace(achievements[i].APIName))
			if key != "" && unlockedIDs[key] {
				achievements[i].Unlocked = true
				matched++
			}
		}
		if matched > unlocked {
			unlocked = matched
		}
	}

	total := data.Achievements.Total
	if len(achievements) > total {
		total = len(achievements)
	}

	return GameMetadata{
		SteamAppID:           appID,
		Title:                strings.TrimSpace(data.Name),
		Synopsis:             cleanHTML(data.ShortDescription),
		Developer:            dev,
		ReleaseDate:          strings.TrimSpace(data.ReleaseDate.Date),
		Genres:               genres,
		CoverURL:             coverURL,
		SquareCoverURL:       squareCoverURL,
		PortraitCoverURL:     portraitCoverURL,
		HeroURL:              heroURL,
		AchievementsTotal:    total,
		AchievementsUnlocked: unlocked,
		Achievements:         achievements,
	}, nil
}

// AutoFetchPTBR searches Steam in PT-BR by game title and fetches the top match.
func AutoFetchPTBR(title string) (GameMetadata, error) {
	hits, err := SearchSteamPTBR(title)
	if err != nil {
		return GameMetadata{}, err
	}
	if len(hits) == 0 {
		return GameMetadata{}, errors.New("nenhum resultado encontrado na Steam para: " + NormalizeSearchQuery(title))
	}
	return FetchSteamDetailsPTBR(hits[0].AppID)
}

type SteamArtworkPair struct {
	CoverURL         string
	HeaderURL        string
	SquareCoverURL   string
	PortraitCoverURL string
	HeroURL          string
}

type storeBrowseResponse struct {
	Response struct {
		StoreItems []struct {
			AppID  int `json:"appid"`
			Assets struct {
				AssetURLFormat   string `json:"asset_url_format"`
				Header           string `json:"header"`
				Header2x         string `json:"header_2x"`
				MainCapsule      string `json:"main_capsule"`
				MainCapsule2x    string `json:"main_capsule_2x"`
				HeroCapsule      string `json:"hero_capsule"`
				HeroCapsule2x    string `json:"hero_capsule_2x"`
				LibraryCapsule   string `json:"library_capsule"`
				LibraryCapsule2x string `json:"library_capsule_2x"`
				LibraryHero      string `json:"library_hero"`
				LibraryHero2x    string `json:"library_hero_2x"`
			} `json:"assets"`
		} `json:"store_items"`
	} `json:"response"`
}

func buildSteamArtworkPair(
	assetURLFormat string,
	header, header2x, mainCap, mainCap2x, heroCap, heroCap2x, libCap, libCap2x, libHero, libHero2x string,
) SteamArtworkPair {
	const base = "https://shared.fastly.steamstatic.com/store_item_assets/"
	buildURL := func(file string) string {
		if strings.TrimSpace(file) == "" {
			return ""
		}
		return base + strings.Replace(assetURLFormat, "${FILENAME}", file, 1)
	}
	firstNonEmpty := func(vals ...string) string {
		for _, v := range vals {
			if u := buildURL(v); u != "" {
				return u
			}
		}
		return ""
	}

	headerURL := firstNonEmpty(header, header2x, mainCap, mainCap2x)
	coverURL := firstNonEmpty(header, mainCap, header2x, mainCap2x, libCap2x, libCap)
	portraitURL := firstNonEmpty(libCap2x, libCap, heroCap2x, heroCap)
	squareURL := firstNonEmpty(heroCap2x, heroCap, libCap2x, libCap, mainCap, header)
	heroURL := firstNonEmpty(libHero2x, libHero, mainCap2x, mainCap, header2x, header)

	return SteamArtworkPair{
		CoverURL:         coverURL,
		HeaderURL:        headerURL,
		SquareCoverURL:   squareURL,
		PortraitCoverURL: portraitURL,
		HeroURL:          heroURL,
	}
}

// FetchSteamStoreAssetsBatch fetches exact hashed Steam CDN artwork URLs (header, capsule, hero)
// for a list of AppIDs in batches of 30.
func FetchSteamStoreAssetsBatch(appIDs []int) map[int]SteamArtworkPair {
	result := make(map[int]SteamArtworkPair, len(appIDs))
	seen := make(map[int]bool, len(appIDs))
	unique := make([]int, 0, len(appIDs))
	for _, id := range appIDs {
		if id > 0 && !seen[id] {
			seen[id] = true
			unique = append(unique, id)
		}
	}
	if len(unique) == 0 {
		return result
	}

	const base = "https://shared.fastly.steamstatic.com/store_item_assets/"
	const batchSize = 30
	for start := 0; start < len(unique); start += batchSize {
		end := start + batchSize
		if end > len(unique) {
			end = len(unique)
		}
		idObjs := make([]map[string]int, 0, end-start)
		for _, id := range unique[start:end] {
			idObjs = append(idObjs, map[string]int{"appid": id})
		}
		payload := map[string]any{
			"ids":          idObjs,
			"context":      map[string]string{"language": "brazilian", "country_code": "BR"},
			"data_request": map[string]bool{"include_assets": true},
		}
		raw, err := json.Marshal(payload)
		if err != nil {
			continue
		}
		endpoint := "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + url.QueryEscape(string(raw))
		req, err := http.NewRequest(http.MethodGet, endpoint, nil)
		if err != nil {
			continue
		}
		req.Header.Set("User-Agent", "Pixelnite/1.0")
		resp, err := httpCli.Do(req)
		if err != nil {
			continue
		}
		if resp.StatusCode != http.StatusOK {
			_ = resp.Body.Close()
			continue
		}
		var parsed storeBrowseResponse
		err = json.NewDecoder(resp.Body).Decode(&parsed)
		_ = resp.Body.Close()
		if err != nil {
			continue
		}
		for _, item := range parsed.Response.StoreItems {
			if item.AppID <= 0 || item.Assets.AssetURLFormat == "" {
				continue
			}
			pair := buildSteamArtworkPair(
				item.Assets.AssetURLFormat,
				item.Assets.Header,
				item.Assets.Header2x,
				item.Assets.MainCapsule,
				item.Assets.MainCapsule2x,
				item.Assets.HeroCapsule,
				item.Assets.HeroCapsule2x,
				item.Assets.LibraryCapsule,
				item.Assets.LibraryCapsule2x,
				item.Assets.LibraryHero,
				item.Assets.LibraryHero2x,
			)
			if pair.CoverURL != "" || pair.HeroURL != "" || pair.SquareCoverURL != "" || pair.PortraitCoverURL != "" {
				result[item.AppID] = pair
			}
		}
	}
	return result
}

func fetchSteamStoreAssets(appID int) SteamArtworkPair {
	batch := FetchSteamStoreAssetsBatch([]int{appID})
	if pair, ok := batch[appID]; ok {
		return pair
	}
	return SteamArtworkPair{}
}

func resolveCoverURL(appID int, headerFallback string) string {
	candidates := []string{
		fmt.Sprintf("https://cdn.cloudflare.steamstatic.com/steam/apps/%d/library_600x900_2x.jpg", appID),
		fmt.Sprintf("https://cdn.cloudflare.steamstatic.com/steam/apps/%d/library_600x900.jpg", appID),
	}
	for _, c := range candidates {
		if urlExists(c) {
			return c
		}
	}
	return headerFallback
}

func resolveHeroURL(appID int, headerFallback string) string {
	hero := fmt.Sprintf("https://cdn.cloudflare.steamstatic.com/steam/apps/%d/library_hero.jpg", appID)
	if urlExists(hero) {
		return hero
	}
	return headerFallback
}

func urlExists(target string) bool {
	headCli := &http.Client{Timeout: 5 * time.Second}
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

func cleanHTML(raw string) string {
	unescaped := html.UnescapeString(raw)
	stripped := htmlTagRe.ReplaceAllString(unescaped, " ")
	return strings.TrimSpace(spaceRe.ReplaceAllString(stripped, " "))
}

var valveSSRRe = regexp.MustCompile(`(?s)<script[^>]*id="valve-ssr-data"[^>]*>(.*?)</script>`)

type ssrAchievement struct {
	APIName      string `json:"api_name"`
	Name         string `json:"name"`
	Description  string `json:"description"`
	Hidden       bool   `json:"hidden"`
	IconAchieved string `json:"icon_achieved"`
}

func fetchAllSteamAchievementsPTBR(appID int) ([]Achievement, error) {
	endpoint := fmt.Sprintf("https://steamcommunity.com/stats/%d/achievements/?l=brazilian", appID)
	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Pixelnite/1.0")
	req.Header.Set("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
	req.Header.Set("Cookie", "Steam_Language=brazilian")

	resp, err := httpCli.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("steamcommunity retornou status %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	return parseValveSSRAchievements(string(body), appID)
}

func parseValveSSRAchievements(htmlBody string, appID int) ([]Achievement, error) {
	m := valveSSRRe.FindStringSubmatch(htmlBody)
	if len(m) < 2 {
		return nil, errors.New("valve-ssr-data não encontrado")
	}
	var root interface{}
	if err := json.Unmarshal([]byte(m[1]), &root); err != nil {
		return nil, err
	}

	seen := make(map[string]bool)
	out := make([]Achievement, 0)
	baseIconURL := fmt.Sprintf("https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/%d/", appID)

	const maxDepth = 16
	var walk func(v interface{}, depth int)
	walk = func(v interface{}, depth int) {
		if depth > maxDepth || v == nil {
			return
		}
		switch node := v.(type) {
		case string:
			trimmed := strings.TrimSpace(node)
			if len(trimmed) < 2 || !strings.Contains(trimmed, "achievements") {
				return
			}
			if (trimmed[0] == '{' && trimmed[len(trimmed)-1] == '}') ||
				(trimmed[0] == '[' && trimmed[len(trimmed)-1] == ']') {
				var nested interface{}
				if err := json.Unmarshal([]byte(trimmed), &nested); err == nil {
					walk(nested, depth+1)
				}
			}
		case map[string]interface{}:
			if rawList, ok := node["achievements"]; ok {
				if arr, ok := rawList.([]interface{}); ok && len(arr) > 0 {
					b, err := json.Marshal(arr)
					if err == nil {
						var items []ssrAchievement
						if err := json.Unmarshal(b, &items); err == nil {
							for _, it := range items {
								if it.APIName == "" && it.Name == "" {
									continue
								}
								dedupKey := strings.ToLower(strings.TrimSpace(it.APIName))
								if dedupKey == "" {
									dedupKey = "name:" + strings.ToLower(strings.TrimSpace(it.Name))
								}
								if seen[dedupKey] {
									continue
								}
								seen[dedupKey] = true
								iconURL := ""
								if strings.TrimSpace(it.IconAchieved) != "" {
									if strings.HasPrefix(it.IconAchieved, "http") {
										iconURL = it.IconAchieved
									} else {
										iconURL = baseIconURL + it.IconAchieved
									}
								}
								out = append(out, Achievement{
									APIName:     strings.TrimSpace(it.APIName),
									Name:        strings.TrimSpace(it.Name),
									Description: strings.TrimSpace(it.Description),
									IconURL:     iconURL,
									Hidden:      it.Hidden,
								})
							}
						}
					}
				}
			}
			for _, child := range node {
				walk(child, depth+1)
			}
		case []interface{}:
			for _, child := range node {
				walk(child, depth+1)
			}
		}
	}

	walk(root, 0)
	return out, nil
}

// CountLocalUnlockedAchievements inspects common local Steam emulator achievement files on Windows.
func CountLocalUnlockedAchievements(appID int) int {
	_, count := LoadLocalUnlockedAchievementIDs(appID)
	return count
}

// LoadLocalUnlockedAchievementIDs inspects local Steam emulator achievement files and returns
// the lowercased unlocked api_name set plus the total unlocked count.
func LoadLocalUnlockedAchievementIDs(appID int) (map[string]bool, int) {
	if appID <= 0 {
		return nil, 0
	}
	idStr := strconv.Itoa(appID)
	appData, _ := os.UserConfigDir()

	jsonPaths := []string{}
	if appData != "" {
		jsonPaths = append(jsonPaths,
			filepath.Join(appData, "Goldberg SteamEmu Saves", idStr, "achievements.json"),
			filepath.Join(appData, "GSE Saves", idStr, "achievements.json"),
		)
	}
	for _, p := range jsonPaths {
		if ids, n, ok := loadUnlockedFromJSON(p); ok {
			return ids, n
		}
	}

	iniPaths := []string{
		filepath.Join(`C:\Users\Public\Documents\Steam\RUNE`, idStr, "achievements.ini"),
		filepath.Join(`C:\Users\Public\Documents\Steam\CODEX`, idStr, "achievements.ini"),
		filepath.Join(`C:\Users\Public\Documents\OnlineFix`, idStr, "Stats", "Achievements.ini"),
	}
	for _, p := range iniPaths {
		if ids, n, ok := loadUnlockedFromINI(p); ok {
			return ids, n
		}
	}

	return nil, 0
}

func loadUnlockedFromJSON(path string) (map[string]bool, int, bool) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, 0, false
	}
	var entries map[string]struct {
		Earned bool `json:"earned"`
	}
	if err := json.Unmarshal(data, &entries); err != nil {
		return nil, 0, false
	}
	ids := make(map[string]bool)
	count := 0
	for k, e := range entries {
		if e.Earned {
			count++
			key := strings.ToLower(strings.TrimSpace(k))
			if key != "" {
				ids[key] = true
			}
		}
	}
	return ids, count, true
}

func loadUnlockedFromINI(path string) (map[string]bool, int, bool) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, 0, false
	}
	ids := make(map[string]bool)
	count := 0
	currentSection := ""
	lines := strings.Split(string(data), "\n")
	for _, raw := range lines {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, ";") || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]") {
			currentSection = strings.ToLower(strings.TrimSpace(line[1 : len(line)-1]))
			continue
		}
		lower := strings.ToLower(line)
		if lower == "achieved=1" || lower == "state=1" {
			count++
			if currentSection != "" {
				ids[currentSection] = true
			}
		}
	}
	return ids, count, true
}
