package metadata

import (
	"encoding/json"
	"errors"
	"fmt"
	"html"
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
	Name     string `json:"name"`
	IconURL  string `json:"iconUrl"`
	Unlocked bool   `json:"unlocked"`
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

	coverURL, heroURL := fetchSteamStoreAssets(appID)
	if coverURL == "" {
		coverURL = resolveCoverURL(appID, data.HeaderImage)
	}
	if heroURL == "" {
		heroURL = resolveHeroURL(appID, data.HeaderImage)
	}

	achievements := make([]Achievement, 0, len(data.Achievements.Highlighted))
	for _, a := range data.Achievements.Highlighted {
		achievements = append(achievements, Achievement{
			Name:    a.Name,
			IconURL: a.Path,
		})
	}

	unlocked := CountLocalUnlockedAchievements(appID)

	return GameMetadata{
		SteamAppID:           appID,
		Title:                strings.TrimSpace(data.Name),
		Synopsis:             cleanHTML(data.ShortDescription),
		Developer:            dev,
		ReleaseDate:          strings.TrimSpace(data.ReleaseDate.Date),
		Genres:               genres,
		CoverURL:             coverURL,
		HeroURL:              heroURL,
		AchievementsTotal:    data.Achievements.Total,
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

type storeBrowseResponse struct {
	Response struct {
		StoreItems []struct {
			Assets struct {
				AssetURLFormat   string `json:"asset_url_format"`
				LibraryCapsule   string `json:"library_capsule"`
				LibraryCapsule2x string `json:"library_capsule_2x"`
				LibraryHero      string `json:"library_hero"`
				LibraryHero2x    string `json:"library_hero_2x"`
			} `json:"assets"`
		} `json:"store_items"`
	} `json:"response"`
}

func fetchSteamStoreAssets(appID int) (string, string) {
	input := fmt.Sprintf(`{"ids":[{"appid":%d}],"context":{"language":"brazilian","country_code":"BR"},"data_request":{"include_assets":true}}`, appID)
	endpoint := "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + url.QueryEscape(input)
	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return "", ""
	}
	req.Header.Set("User-Agent", "Pixelnite/1.0")

	resp, err := httpCli.Do(req)
	if err != nil {
		return "", ""
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", ""
	}

	var parsed storeBrowseResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return "", ""
	}
	if len(parsed.Response.StoreItems) == 0 {
		return "", ""
	}

	assets := parsed.Response.StoreItems[0].Assets
	if assets.AssetURLFormat == "" {
		return "", ""
	}
	const base = "https://shared.fastly.steamstatic.com/store_item_assets/"
	buildURL := func(file string) string {
		if file == "" {
			return ""
		}
		return base + strings.Replace(assets.AssetURLFormat, "${FILENAME}", file, 1)
	}

	cover := buildURL(assets.LibraryCapsule2x)
	if cover == "" {
		cover = buildURL(assets.LibraryCapsule)
	}
	hero := buildURL(assets.LibraryHero2x)
	if hero == "" {
		hero = buildURL(assets.LibraryHero)
	}
	return cover, hero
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

// CountLocalUnlockedAchievements inspects common local Steam emulator achievement files on Windows.
func CountLocalUnlockedAchievements(appID int) int {
	if appID <= 0 {
		return 0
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
		if n, ok := countUnlockedFromJSON(p); ok {
			return n
		}
	}

	iniPaths := []string{
		filepath.Join(`C:\Users\Public\Documents\Steam\RUNE`, idStr, "achievements.ini"),
		filepath.Join(`C:\Users\Public\Documents\Steam\CODEX`, idStr, "achievements.ini"),
		filepath.Join(`C:\Users\Public\Documents\OnlineFix`, idStr, "Stats", "Achievements.ini"),
	}
	for _, p := range iniPaths {
		if n, ok := countUnlockedFromINI(p); ok {
			return n
		}
	}

	return 0
}

func countUnlockedFromJSON(path string) (int, bool) {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0, false
	}
	var entries map[string]struct {
		Earned bool `json:"earned"`
	}
	if err := json.Unmarshal(data, &entries); err != nil {
		return 0, false
	}
	count := 0
	for _, e := range entries {
		if e.Earned {
			count++
		}
	}
	return count, true
}

func countUnlockedFromINI(path string) (int, bool) {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0, false
	}
	count := 0
	lines := strings.Split(string(data), "\n")
	for _, raw := range lines {
		line := strings.TrimSpace(strings.ToLower(raw))
		if line == "achieved=1" || line == "state=1" {
			count++
		}
	}
	return count, true
}
