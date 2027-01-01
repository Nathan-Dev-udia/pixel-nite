package deals

import (
	"encoding/json"
	"fmt"
	"html"
	"io"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const userAgent = "Pixelnite/1.0 (https://github.com/Nathan-Dev-udia/pixel-nite)"

var (
	pooledTransport = &http.Transport{
		MaxIdleConns:        64,
		MaxIdleConnsPerHost: 16,
		IdleConnTimeout:     90 * time.Second,
	}
	httpClient     = &http.Client{Timeout: 6 * time.Second, Transport: pooledTransport}
	fastHttpClient = &http.Client{Timeout: 4500 * time.Millisecond, Transport: pooledTransport}

	rateMu           sync.Mutex
	cachedUSDBRL     float64
	cachedRateAt     time.Time
	nonAlphaNumRe    = regexp.MustCompile(`[^a-z0-9]+`)
	nuuvemAttrRe     = regexp.MustCompile(`data-default-tracker-product-tracking-data-param="([^"]+)"`)
	nuuvemGAAttr     = regexp.MustCompile(`data-ga-events-product-data-param="([^"]+)"`)
	steamSearchRowRe = regexp.MustCompile(`(?s)data-ds-appid="(\d+)"[^>]*>.*?<span class="title">([^<]+)</span>`)
	editionSuffixRe  = regexp.MustCompile(`(?i)\s*[-:–—]?\s*(reloaded|deluxe|ultimate|sunset|definitive|enhanced|complete|goty|game of the year|remastered|collector'?s?|gold|standard|legendary|anniversary|director'?s?\s*cut|elite|royal|special|digital|bundle|collection|pack|edition|edição).*$`)
	mediaCacheMu     sync.RWMutex
	mediaCache       = map[string]GameMediaInfo{}
	reviewsCacheMu   sync.RWMutex
	reviewsCache     = map[string]GameReviewsInfo{}
	featuredCacheMu  sync.RWMutex
	featuredCache    []GameDealGroup
	featuredCachedAt time.Time
	categoryCacheMu  sync.RWMutex
	categoryCache    = map[string]cachedDealList{}
	compareCacheMu   sync.RWMutex
	compareCache     = map[string]cachedCompareDeal{}
	redirectCacheMu  sync.RWMutex
	redirectCache    = map[string]string{}
	steamSearchRowRe2 = regexp.MustCompile(`(?s)data-ds-appid="(\d+)"[^>]*>.*?<div class="search_capsule"><img src="([^"]+)"[^>]*>.*?<span class="title">([^<]+)</span>`)
	steamRevCardRe    = regexp.MustCompile(`(?s)<div class="apphub_CardContentMain">(.*?)<div class="apphub_UserReviewCardStats">`)
	steamRevTitleRe   = regexp.MustCompile(`(?s)<div class="title">([^<]+)</div>`)
	steamRevHoursRe   = regexp.MustCompile(`(?s)<div class="hours">([^<]+)</div>`)
	steamRevDateRe    = regexp.MustCompile(`(?s)<div class="date_posted">([^<]+)</div>`)
	steamRevHelpfulRe = regexp.MustCompile(`(?s)<div class="found_helpful">\s*([^<]+)`)
	steamRevTextRe    = regexp.MustCompile(`(?s)<div class="apphub_CardTextContent">.*?<div class="date_posted">[^<]*</div>(.*?)</div>\s*</div>\s*<div class="UserReviewCardContent_Footer">`)
	steamRevAuthorRe  = regexp.MustCompile(`(?s)<div class="apphub_CardContentAuthorName[^"]*">\s*(?:<a[^>]*>)?([^<]+)`)
	htmlTagStripRe    = regexp.MustCompile(`<[^>]+>`)
)

// SteamReviewSummary represents official Steam review verdict & approval stats in PT-BR.
type SteamReviewSummary struct {
	Label               string `json:"label"`
	PercentPositive     int    `json:"percentPositive"`
	ReviewCount         int    `json:"reviewCount"`
	Score               int    `json:"score"`
	PTBRLabel           string `json:"ptbrLabel"`
	PTBRPercentPositive int    `json:"ptbrPercentPositive"`
	PTBRReviewCount     int    `json:"ptbrReviewCount"`
}

// SteamUserReview represents a single Steam community user review.
type SteamUserReview struct {
	Author      string `json:"author"`
	Recommended bool   `json:"recommended"`
	HoursLabel  string `json:"hoursLabel"`
	DatePosted  string `json:"datePosted"`
	HelpfulText string `json:"helpfulText"`
	Content     string `json:"content"`
}

// GameReviewsInfo bundles the Steam rating summary and top user reviews for a game.
type GameReviewsInfo struct {
	SteamAppID int                `json:"steamAppId"`
	Summary    SteamReviewSummary `json:"summary"`
	Reviews    []SteamUserReview  `json:"reviews"`
}

type cachedDealList struct {
	items []GameDealGroup
	at    time.Time
}

type cachedCompareDeal struct {
	group GameDealGroup
	at    time.Time
}

type steamBrowseAsset struct {
	Name        string
	CoverURL    string
	PortraitURL string
	FallbackURL string
	HeroURL     string
}

var titleFillerWords = map[string]bool{
	"the": true, "of": true, "and": true, "for": true, "a": true, "an": true,
	"to": true, "in": true, "on": true, "with": true, "by": true, "at": true,
	"edition": true, "edicao": true, "digital": true, "extras": true, "extra": true,
	"bundle": true, "pack": true, "deluxe": true, "ultimate": true, "reloaded": true,
	"definitive": true, "complete": true, "goty": true, "standard": true,
	"enhanced": true, "remastered": true, "collection": true, "game": true,
	"year": true, "special": true, "gold": true, "royal": true, "elite": true,
	"legendary": true, "anniversary": true, "director": true, "directors": true,
	"cut": true, "versao": true, "diretor": true, "hd": true, "remake": true,
}

func tokenizeNormalized(s string) []string {
	lower := strings.ToLower(s)
	lower = strings.NewReplacer(
		"á", "a", "à", "a", "ã", "a", "â", "a",
		"é", "e", "ê", "e", "í", "i",
		"ó", "o", "ô", "o", "õ", "o",
		"ú", "u", "ç", "c",
		"™", "", "®", "", "©", "",
	).Replace(lower)
	parts := nonAlphaNumRe.Split(lower, -1)
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p != "" {
			out = append(out, p)
		}
	}
	return out
}

func isNumericToken(tok string) bool {
	if tok == "" {
		return false
	}
	for _, r := range tok {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func romanToArabic(tok string) string {
	switch tok {
	case "ii":
		return "2"
	case "iii":
		return "3"
	case "iv":
		return "4"
	case "v":
		return "5"
	case "vi":
		return "6"
	case "vii":
		return "7"
	case "viii":
		return "8"
	case "ix":
		return "9"
	case "x":
		return "10"
	default:
		return tok
	}
}

func significantTokensAndNumbers(title string) (sig []string, nums map[string]bool) {
	cleaned := CleanTitleForSearch(title)
	raw := tokenizeNormalized(cleaned)
	sig = make([]string, 0, len(raw))
	nums = map[string]bool{}
	for _, tok := range raw {
		if titleFillerWords[tok] {
			continue
		}
		tok = romanToArabic(tok)
		if isNumericToken(tok) {
			nums[tok] = true
		}
		sig = append(sig, tok)
	}
	return sig, nums
}

// titlesMatch returns true only when two game titles plausibly refer to the same game
// (stripping edition noise and rejecting mismatched sequel numbers or unrelated games).
func titlesMatch(a, b string) bool {
	ca := CleanTitleForSearch(a)
	cb := CleanTitleForSearch(b)
	na := normalizeKey(ca)
	nb := normalizeKey(cb)
	if na == "" || nb == "" {
		return false
	}
	if na == nb {
		return true
	}

	sigA, numsA := significantTokensAndNumbers(a)
	sigB, numsB := significantTokensAndNumbers(b)
	if len(sigA) == 0 || len(sigB) == 0 {
		return false
	}

	// Reject sequel mismatches (e.g. "Dying Light 2" vs "Dying Light" or "Witcher 2" vs "Witcher 3").
	if len(numsA) != len(numsB) {
		return false
	}
	for n := range numsA {
		if !numsB[n] {
			return false
		}
	}

	// Safe prefix match only after sequel numbers agree (e.g. "Cyberpunk 2077" vs "Cyberpunk 2077 Phantom Liberty").
	shorter, longer := na, nb
	if len(shorter) > len(longer) {
		shorter, longer = longer, shorter
	}
	if len(shorter) >= 6 && strings.HasPrefix(longer, shorter) {
		return true
	}

	setA := make(map[string]bool, len(sigA))
	for _, t := range sigA {
		setA[t] = true
	}
	setB := make(map[string]bool, len(sigB))
	for _, t := range sigB {
		setB[t] = true
	}

	small, large := setA, setB
	if len(small) > len(large) {
		small, large = large, small
	}
	matched := 0
	for t := range small {
		if large[t] {
			matched++
		}
	}
	if matched == 0 {
		return false
	}
	ratio := float64(matched) / float64(len(small))
	if len(small) == 1 {
		return ratio >= 1.0
	}
	return matched >= 2 && ratio >= 0.65
}

func pickBestSteamMatch(title string, hits []GameDealGroup) (int, bool) {
	if len(hits) == 0 {
		return 0, false
	}
	normQ := normalizeKey(CleanTitleForSearch(title))
	normRaw := normalizeKey(title)
	for _, h := range hits {
		if h.SteamAppID <= 0 {
			continue
		}
		if normalizeKey(CleanTitleForSearch(h.Title)) == normQ || normalizeKey(h.Title) == normRaw {
			return h.SteamAppID, true
		}
	}
	for _, h := range hits {
		if h.SteamAppID <= 0 {
			continue
		}
		if titlesMatch(title, h.Title) {
			return h.SteamAppID, true
		}
	}
	return 0, false
}

func enrichDealsWithSteamAssets(items []GameDealGroup) {
	steamIDs := make([]int, 0, len(items))
	for _, g := range items {
		if g.SteamAppID > 0 {
			steamIDs = append(steamIDs, g.SteamAppID)
		}
	}
	if len(steamIDs) == 0 {
		return
	}
	assets := fetchSteamBrowseAssets(steamIDs)
	if len(assets) == 0 {
		return
	}
	for i := range items {
		appID := items[i].SteamAppID
		if appID <= 0 {
			continue
		}
		ast, ok := assets[appID]
		if !ok {
			continue
		}
		// Reject mismatched SteamAppIDs (e.g. CheapShark Epic entries mapped to an unrelated Steam app).
		if ast.Name != "" && !titlesMatch(items[i].Title, ast.Name) {
			items[i].SteamAppID = 0
			if items[i].FallbackCoverURL != "" && strings.Contains(items[i].CoverURL, "steamstatic.com") {
				items[i].CoverURL = items[i].FallbackCoverURL
			}
			items[i].PortraitCoverURL = ""
			items[i].HeroURL = items[i].CoverURL
			continue
		}
		if ast.CoverURL != "" {
			if items[i].FallbackCoverURL == "" {
				items[i].FallbackCoverURL = items[i].CoverURL
			}
			items[i].CoverURL = ast.CoverURL
		}
		if ast.PortraitURL != "" {
			items[i].PortraitCoverURL = ast.PortraitURL
		}
		if ast.FallbackURL != "" {
			items[i].FallbackCoverURL = ast.FallbackURL
		}
		if ast.HeroURL != "" {
			items[i].HeroURL = ast.HeroURL
		}
	}
}

func resolveSteamAssetURL(format, filename string) string {
	f := strings.TrimSpace(filename)
	if f == "" {
		return ""
	}
	if strings.HasPrefix(f, "https://") || strings.HasPrefix(f, "http://") {
		return f
	}
	tpl := strings.TrimSpace(format)
	if tpl == "" {
		return ""
	}
	return "https://shared.akamai.steamstatic.com/store_item_assets/" + strings.ReplaceAll(tpl, "${FILENAME}", f)
}

func fetchSteamBrowseAssets(appIDs []int) map[int]steamBrowseAsset {
	result := make(map[int]steamBrowseAsset)
	seen := map[int]bool{}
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
			"ids": idObjs,
			"context": map[string]string{
				"language":     "brazilian",
				"country_code": "BR",
			},
			"data_request": map[string]bool{
				"include_assets": true,
			},
		}
		encoded, err := json.Marshal(payload)
		if err != nil {
			continue
		}
		endpoint := "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + url.QueryEscape(string(encoded))
		body, err := httpGetBytes(endpoint)
		if err != nil {
			continue
		}
		var resp struct {
			Response struct {
				StoreItems []struct {
					AppID  int    `json:"appid"`
					Name   string `json:"name"`
					Assets struct {
						Format           string `json:"asset_url_format"`
						MainCapsule      string `json:"main_capsule"`
						LibraryCapsule   string `json:"library_capsule"`
						LibraryCapsule2x string `json:"library_capsule_2x"`
						Header           string `json:"header"`
						Hero             string `json:"library_hero"`
					} `json:"assets"`
				} `json:"store_items"`
			} `json:"response"`
		}
		if json.Unmarshal(body, &resp) != nil {
			continue
		}
		for _, it := range resp.Response.StoreItems {
			if it.AppID <= 0 {
				continue
			}
			mainURL := resolveSteamAssetURL(it.Assets.Format, it.Assets.MainCapsule)
			portraitURL := resolveSteamAssetURL(it.Assets.Format, it.Assets.LibraryCapsule2x)
			if portraitURL == "" {
				portraitURL = resolveSteamAssetURL(it.Assets.Format, it.Assets.LibraryCapsule)
			}
			headerURL := resolveSteamAssetURL(it.Assets.Format, it.Assets.Header)
			heroURL := resolveSteamAssetURL(it.Assets.Format, it.Assets.Hero)
			cover := mainURL
			fallback := headerURL
			if cover == "" {
				cover = headerURL
				fallback = ""
			}
			if cover != "" || portraitURL != "" || heroURL != "" || strings.TrimSpace(it.Name) != "" {
				result[it.AppID] = steamBrowseAsset{
					Name:        strings.TrimSpace(it.Name),
					CoverURL:    cover,
					PortraitURL: portraitURL,
					FallbackURL: fallback,
					HeroURL:     heroURL,
				}
			}
		}
	}
	return result
}

func httpGetBytesBrowserUA(target string) ([]byte, error) {
	req, err := http.NewRequest(http.MethodGet, target, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36")
	req.Header.Set("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
	req.Header.Set("Cookie", "birthtime=568022401; wants_mature_content=1; mature_content=1")
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("status %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 4<<20))
}

func normalizeReviewFilter(filter string) string {
	switch strings.ToLower(strings.TrimSpace(filter)) {
	case "positive":
		return "positive"
	case "negative":
		return "negative"
	default:
		return "all"
	}
}

func parseSteamCommunityReviewsHTML(rawHTML string) []SteamUserReview {
	if strings.TrimSpace(rawHTML) == "" {
		return nil
	}
	blocks := steamRevCardRe.FindAllStringSubmatch(rawHTML, -1)
	out := make([]SteamUserReview, 0, len(blocks))
	for _, b := range blocks {
		if len(b) < 2 {
			continue
		}
		card := b[1]
		title := ""
		if m := steamRevTitleRe.FindStringSubmatch(card); len(m) >= 2 {
			title = strings.TrimSpace(html.UnescapeString(m[1]))
		}
		recommended := !strings.Contains(strings.ToLower(title), "não") && !strings.Contains(strings.ToLower(title), "not ")
		hours := ""
		if m := steamRevHoursRe.FindStringSubmatch(card); len(m) >= 2 {
			hours = strings.TrimSpace(html.UnescapeString(m[1]))
		}
		datePosted := ""
		if m := steamRevDateRe.FindStringSubmatch(card); len(m) >= 2 {
			datePosted = strings.TrimSpace(html.UnescapeString(m[1]))
		}
		helpful := ""
		if m := steamRevHelpfulRe.FindStringSubmatch(card); len(m) >= 2 {
			helpful = strings.TrimSpace(html.UnescapeString(m[1]))
		}
		content := ""
		if m := steamRevTextRe.FindStringSubmatch(card); len(m) >= 2 {
			c := strings.ReplaceAll(m[1], "<br>", "\n")
			c = strings.ReplaceAll(c, "<br/>", "\n")
			c = strings.ReplaceAll(c, "<br />", "\n")
			c = htmlTagStripRe.ReplaceAllString(c, "")
			content = strings.TrimSpace(html.UnescapeString(c))
		}
		if content == "" {
			continue
		}
		author := "Usuário Steam"
		if m := steamRevAuthorRe.FindStringSubmatch(card); len(m) >= 2 {
			a := strings.TrimSpace(html.UnescapeString(m[1]))
			if a != "" {
				author = a
			}
		}
		out = append(out, SteamUserReview{
			Author:      author,
			Recommended: recommended,
			HoursLabel:  hours,
			DatePosted:  datePosted,
			HelpfulText: helpful,
			Content:     content,
		})
		if len(out) >= 10 {
			break
		}
	}
	return out
}

// GetGameReviews fetches official Steam PT-BR review summary and top user reviews filtered by "all", "positive", or "negative".
func GetGameReviews(steamAppID int, title string, filter string) (GameReviewsInfo, error) {
	normFilter := normalizeReviewFilter(filter)
	appID := steamAppID
	cacheKey := ""
	if appID > 0 {
		cacheKey = fmt.Sprintf("app-%d-%s", appID, normFilter)
	} else {
		cacheKey = fmt.Sprintf("title-%s-%s", normalizeKey(CleanTitleForSearch(title)), normFilter)
	}

	reviewsCacheMu.RLock()
	if cached, ok := reviewsCache[cacheKey]; ok {
		reviewsCacheMu.RUnlock()
		return cached, nil
	}
	reviewsCacheMu.RUnlock()

	if appID <= 0 {
		q := CleanTitleForSearch(title)
		if q == "" {
			return GameReviewsInfo{Reviews: []SteamUserReview{}}, nil
		}
		hits := searchSteamBR(q)
		if len(hits) == 0 && q != title {
			hits = searchSteamBR(title)
		}
		if len(hits) == 0 {
			return GameReviewsInfo{Reviews: []SteamUserReview{}}, nil
		}
		matchedID, ok := pickBestSteamMatch(title, hits)
		if !ok {
			return GameReviewsInfo{Reviews: []SteamUserReview{}}, nil
		}
		appID = matchedID
	}
	if appID <= 0 {
		return GameReviewsInfo{Reviews: []SteamUserReview{}}, nil
	}

	var (
		summary  SteamReviewSummary
		reviews  []SteamUserReview
		itemName string
		wg       sync.WaitGroup
	)
	wg.Add(2)
	go func() {
		defer wg.Done()
		payload := map[string]any{
			"ids": []map[string]int{{"appid": appID}},
			"context": map[string]string{
				"language":     "brazilian",
				"country_code": "BR",
			},
			"data_request": map[string]bool{
				"include_reviews": true,
			},
		}
		encoded, err := json.Marshal(payload)
		if err != nil {
			return
		}
		endpoint := "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + url.QueryEscape(string(encoded))
		body, err := httpGetBytes(endpoint)
		if err != nil {
			return
		}
		var resp struct {
			Response struct {
				StoreItems []struct {
					Name    string `json:"name"`
					Reviews struct {
						Filtered *struct {
							ReviewCount     int    `json:"review_count"`
							PercentPositive int    `json:"percent_positive"`
							ReviewScore     int    `json:"review_score"`
							Label           string `json:"review_score_label"`
						} `json:"summary_filtered"`
						Lang *struct {
							ReviewCount     int    `json:"review_count"`
							PercentPositive int    `json:"percent_positive"`
							ReviewScore     int    `json:"review_score"`
							Label           string `json:"review_score_label"`
						} `json:"summary_language_specific"`
					} `json:"reviews"`
				} `json:"store_items"`
			} `json:"response"`
		}
		if json.Unmarshal(body, &resp) != nil || len(resp.Response.StoreItems) == 0 {
			return
		}
		itemName = strings.TrimSpace(resp.Response.StoreItems[0].Name)
		rv := resp.Response.StoreItems[0].Reviews
		if rv.Filtered != nil {
			summary.Label = strings.TrimSpace(rv.Filtered.Label)
			summary.PercentPositive = rv.Filtered.PercentPositive
			summary.ReviewCount = rv.Filtered.ReviewCount
			summary.Score = rv.Filtered.ReviewScore
		}
		if rv.Lang != nil {
			summary.PTBRLabel = strings.TrimSpace(rv.Lang.Label)
			summary.PTBRPercentPositive = rv.Lang.PercentPositive
			summary.PTBRReviewCount = rv.Lang.ReviewCount
		}
	}()
	go func() {
		defer wg.Done()
		buildURL := func(lang string) string {
			switch normFilter {
			case "positive":
				return fmt.Sprintf("https://steamcommunity.com/app/%d/positivereviews/homecontent/?userreviewsoffset=0&p=1&numperpage=10&browsefilter=toprated&l=brazilian&filterLanguage=%s", appID, lang)
			case "negative":
				return fmt.Sprintf("https://steamcommunity.com/app/%d/negativereviews/homecontent/?userreviewsoffset=0&p=1&numperpage=10&browsefilter=toprated&l=brazilian&filterLanguage=%s", appID, lang)
			default:
				return fmt.Sprintf("https://steamcommunity.com/app/%d/homecontent/?userreviewsoffset=0&p=1&numperpage=10&browsefilter=toprated&l=brazilian&appHubSubSection=10&filterLanguage=%s", appID, lang)
			}
		}
		filterBySentiment := func(in []SteamUserReview) []SteamUserReview {
			if normFilter == "all" {
				return in
			}
			wantPos := normFilter == "positive"
			filtered := make([]SteamUserReview, 0, len(in))
			for _, r := range in {
				if r.Recommended == wantPos {
					filtered = append(filtered, r)
				}
			}
			return filtered
		}
		if body, err := httpGetBytesBrowserUA(buildURL("brazilian")); err == nil {
			reviews = filterBySentiment(parseSteamCommunityReviewsHTML(string(body)))
		}
		if len(reviews) == 0 {
			if body, err := httpGetBytesBrowserUA(buildURL("all")); err == nil {
				reviews = filterBySentiment(parseSteamCommunityReviewsHTML(string(body)))
			}
		}
	}()
	wg.Wait()

	if steamAppID > 0 && title != "" && itemName != "" && !titlesMatch(title, itemName) {
		return GetGameReviews(0, title, filter)
	}

	if reviews == nil {
		reviews = []SteamUserReview{}
	}
	info := GameReviewsInfo{
		SteamAppID: appID,
		Summary:    summary,
		Reviews:    reviews,
	}
	reviewsCacheMu.Lock()
	reviewsCache[cacheKey] = info
	reviewsCache[fmt.Sprintf("app-%d-%s", appID, normFilter)] = info
	reviewsCacheMu.Unlock()
	return info, nil
}

// MediaScreenshot represents a Steam store screenshot for a game.
type MediaScreenshot struct {
	ID       int    `json:"id"`
	ThumbURL string `json:"thumbUrl"`
	FullURL  string `json:"fullUrl"`
}

// MediaTrailer represents a Steam store video trailer for a game.
type MediaTrailer struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	ThumbURL string `json:"thumbUrl"`
	HLSURL   string `json:"hlsUrl"`
	MP4URL   string `json:"mp4Url"`
	WebMURL  string `json:"webmUrl"`
}

// GameMediaInfo contains PT-BR description, genres, screenshots, and trailers for a game.
type GameMediaInfo struct {
	SteamAppID       int               `json:"steamAppId"`
	Title            string            `json:"title"`
	ShortDescription string            `json:"shortDescription"`
	ReleaseDate      string            `json:"releaseDate"`
	Developers       []string          `json:"developers"`
	Publishers       []string          `json:"publishers"`
	Genres           []string          `json:"genres"`
	HeaderImage      string            `json:"headerImage"`
	HeroImage        string            `json:"heroImage"`
	Screenshots      []MediaScreenshot `json:"screenshots"`
	Trailers         []MediaTrailer    `json:"trailers"`
}

// CleanTitleForSearch strips trademarks and edition/bundle suffixes so multi-store searches match reliably.
func CleanTitleForSearch(title string) string {
	t := strings.TrimSpace(title)
	if t == "" {
		return ""
	}
	t = strings.NewReplacer("™", "", "®", "", "©", "").Replace(t)
	cleaned := strings.TrimSpace(editionSuffixRe.ReplaceAllString(t, ""))
	cleaned = strings.TrimSpace(regexp.MustCompile(`(?i)\s*[-:–—]?\s*vers[ãa]o\s+do\s+diretor.*$`).ReplaceAllString(cleaned, ""))
	cleaned = strings.Trim(cleaned, "-:–— ")
	if len(cleaned) >= 3 {
		return cleaned
	}
	return strings.TrimSpace(t)
}

func fetchCheapSharkBySteamAppID(appID int, usdToBRL float64) []StoreOffer {
	if appID <= 0 {
		return nil
	}
	endpoint := fmt.Sprintf("https://www.cheapshark.com/api/1.0/deals?steamAppID=%d", appID)
	body, err := httpGetBytes(endpoint)
	if err != nil {
		return nil
	}
	var dealsList []struct {
		StoreID     string `json:"storeID"`
		DealID      string `json:"dealID"`
		SalePrice   string `json:"salePrice"`
		NormalPrice string `json:"normalPrice"`
		Savings     string `json:"savings"`
	}
	if json.Unmarshal(body, &dealsList) != nil {
		return nil
	}
	out := make([]StoreOffer, 0, len(dealsList))
	seen := map[string]bool{}
	for _, d := range dealsList {
		sid, sname := cheapSharkStoreMeta(d.StoreID)
		if sid == "" || seen[sid] {
			continue
		}
		saleUSD, _ := strconv.ParseFloat(d.SalePrice, 64)
		normUSD, _ := strconv.ParseFloat(d.NormalPrice, 64)
		savings, _ := strconv.ParseFloat(d.Savings, 64)
		if saleUSD < 0 || normUSD <= 0 {
			continue
		}
		seen[sid] = true
		saleBRL := saleUSD * usdToBRL
		origBRL := normUSD * usdToBRL
		disc := int(math.Round(savings))
		if disc == 0 && origBRL > 0 && saleBRL < origBRL {
			disc = int(math.Round(((origBRL - saleBRL) / origBRL) * 100))
		}
		priceLabel := formatBRL(saleBRL, true)
		if saleUSD > 0 {
			priceLabel = fmt.Sprintf("%s (US$ %.2f)", priceLabel, saleUSD)
		}
		out = append(out, StoreOffer{
			StoreID:          sid,
			StoreName:        sname,
			PriceBRL:         saleBRL,
			OriginalPriceBRL: origBRL,
			DiscountPercent:  disc,
			IsPromo:          disc > 0,
			PriceLabel:       priceLabel,
			OriginalLabel:    formatBRL(origBRL, true),
			IsEstimatedBRL:   true,
			URL:              fmt.Sprintf("https://www.cheapshark.com/redirect?dealID=%s", url.QueryEscape(d.DealID)),
			Currency:         "USD",
		})
	}
	return out
}

// CompareGameOffers fetches ALL matching store offers for a single game using direct SteamAppID lookup
// (CheapShark steamAppID + Steam BR official + Nuuvem BR official) so every store shows up immediately.
func CompareGameOffers(steamAppID int, title string) (GameDealGroup, error) {
	cleaned := CleanTitleForSearch(title)
	if cleaned == "" {
		cleaned = strings.TrimSpace(title)
	}
	cacheKey := "title-" + normalizeKey(cleaned)
	if steamAppID > 0 {
		cacheKey = fmt.Sprintf("app-%d", steamAppID)
	}
	compareCacheMu.RLock()
	if cached, ok := compareCache[cacheKey]; ok && time.Since(cached.at) < 10*time.Minute {
		compareCacheMu.RUnlock()
		return cached.group, nil
	}
	compareCacheMu.RUnlock()

	usdToBRL := getUSDBRLRate()

	var (
		raw        []GameDealGroup
		prefetched map[int]steamBrowseAsset
		mu         sync.Mutex
		wg         sync.WaitGroup
		resolvedID = steamAppID
	)
	add := func(g GameDealGroup) {
		mu.Lock()
		raw = append(raw, g)
		mu.Unlock()
	}

	numWorkers := 3
	if steamAppID > 0 {
		numWorkers = 4
	}
	wg.Add(numWorkers)
	go func() {
		defer wg.Done()
		if steamAppID > 0 {
			offers := fetchCheapSharkBySteamAppID(steamAppID, usdToBRL)
			if len(offers) > 0 {
				add(GameDealGroup{
					ID:         fmt.Sprintf("steam-%d", steamAppID),
					Title:      title,
					SteamAppID: steamAppID,
					Offers:     offers,
				})
				return
			}
		}
		for _, g := range searchCheapShark(cleaned, usdToBRL) {
			add(g)
		}
	}()
	go func() {
		defer wg.Done()
		if steamAppID > 0 {
			if p := FetchSteamPricesBR([]int{steamAppID}); len(p) > 0 {
				if off, ok := p[steamAppID]; ok {
					add(GameDealGroup{
						ID:         fmt.Sprintf("steam-%d", steamAppID),
						Title:      title,
						SteamAppID: steamAppID,
						Offers:     []StoreOffer{off},
					})
					return
				}
			}
		}
		for _, g := range searchSteamBR(cleaned) {
			add(g)
		}
	}()
	go func() {
		defer wg.Done()
		for _, g := range searchNuuvemBR(cleaned) {
			add(g)
		}
	}()
	if steamAppID > 0 {
		go func() {
			defer wg.Done()
			prefetched = fetchSteamBrowseAssets([]int{steamAppID})
		}()
	}
	wg.Wait()

	merged := mergeDealGroups(raw, cleaned)
	if len(merged) == 0 {
		return GameDealGroup{ID: fmt.Sprintf("steam-%d", steamAppID), Title: title, SteamAppID: steamAppID, Offers: []StoreOffer{}}, nil
	}

	normExact := normalizeKey(title)
	normClean := normalizeKey(cleaned)
	var chosen *GameDealGroup
	if steamAppID > 0 {
		for i := range merged {
			if merged[i].SteamAppID == steamAppID && (title == "" || titlesMatch(title, merged[i].Title)) {
				chosen = &merged[i]
				break
			}
		}
	}
	if chosen == nil {
		for i := range merged {
			if normalizeKey(merged[i].Title) == normExact || normalizeKey(CleanTitleForSearch(merged[i].Title)) == normClean {
				chosen = &merged[i]
				break
			}
		}
	}
	if chosen == nil {
		for i := range merged {
			if titlesMatch(title, merged[i].Title) {
				chosen = &merged[i]
				break
			}
		}
	}
	if chosen == nil {
		chosen = &merged[0]
	}

	if chosen.SteamAppID > 0 {
		resolvedID = chosen.SteamAppID
	}
	if resolvedID > 0 {
		var asts map[int]steamBrowseAsset
		if resolvedID == steamAppID && len(prefetched) > 0 {
			asts = prefetched
		} else {
			asts = fetchSteamBrowseAssets([]int{resolvedID})
		}
		if len(asts) > 0 {
			if ast, ok := asts[resolvedID]; ok {
				if ast.Name != "" && title != "" && !titlesMatch(title, ast.Name) {
					chosen.SteamAppID = 0
					if chosen.FallbackCoverURL != "" && strings.Contains(chosen.CoverURL, "steamstatic.com") {
						chosen.CoverURL = chosen.FallbackCoverURL
					}
					chosen.PortraitCoverURL = ""
					chosen.HeroURL = chosen.CoverURL
				} else {
					if ast.CoverURL != "" {
						if chosen.FallbackCoverURL == "" {
							chosen.FallbackCoverURL = chosen.CoverURL
						}
						chosen.CoverURL = ast.CoverURL
					}
					if ast.PortraitURL != "" {
						chosen.PortraitCoverURL = ast.PortraitURL
					}
					if ast.HeroURL != "" {
						chosen.HeroURL = ast.HeroURL
					}
				}
			}
		}
	}
	if len(chosen.Offers) > 0 {
		compareCacheMu.Lock()
		compareCache[cacheKey] = cachedCompareDeal{group: *chosen, at: time.Now()}
		if chosen.SteamAppID > 0 {
			compareCache[fmt.Sprintf("app-%d", chosen.SteamAppID)] = cachedCompareDeal{group: *chosen, at: time.Now()}
		}
		compareCacheMu.Unlock()
	}
	return *chosen, nil
}

// GetGameMedia fetches PT-BR details, screenshots, and trailers from Steam Store API with caching.
func GetGameMedia(steamAppID int, title string) (GameMediaInfo, error) {
	appID := steamAppID
	cacheKey := ""
	if appID > 0 {
		cacheKey = fmt.Sprintf("app-%d", appID)
	} else {
		cacheKey = "title-" + normalizeKey(CleanTitleForSearch(title))
	}

	mediaCacheMu.RLock()
	if cached, ok := mediaCache[cacheKey]; ok {
		mediaCacheMu.RUnlock()
		return cached, nil
	}
	mediaCacheMu.RUnlock()

	if appID <= 0 {
		q := CleanTitleForSearch(title)
		if q == "" {
			return GameMediaInfo{Title: title}, nil
		}
		hits := searchSteamBR(q)
		if len(hits) == 0 && q != title {
			hits = searchSteamBR(title)
		}
		if len(hits) == 0 {
			return GameMediaInfo{Title: title}, nil
		}
		matchedID, ok := pickBestSteamMatch(title, hits)
		if !ok {
			return GameMediaInfo{Title: title}, nil
		}
		appID = matchedID
		mediaCacheMu.RLock()
		if cached, ok := mediaCache[fmt.Sprintf("app-%d", appID)]; ok {
			mediaCacheMu.RUnlock()
			return cached, nil
		}
		mediaCacheMu.RUnlock()
	}

	endpoint := fmt.Sprintf("https://store.steampowered.com/api/appdetails?appids=%d&l=brazilian&cc=br", appID)
	body, err := httpGetBytes(endpoint)
	if err != nil {
		return GameMediaInfo{SteamAppID: appID, Title: title}, err
	}
	var raw map[string]struct {
		Success bool            `json:"success"`
		Data    json.RawMessage `json:"data"`
	}
	if json.Unmarshal(body, &raw) != nil {
		return GameMediaInfo{SteamAppID: appID, Title: title}, nil
	}
	entry, ok := raw[strconv.Itoa(appID)]
	if !ok || !entry.Success || len(entry.Data) == 0 || !strings.HasPrefix(strings.TrimSpace(string(entry.Data)), "{") {
		return GameMediaInfo{SteamAppID: appID, Title: title}, nil
	}

	var data struct {
		Name             string   `json:"name"`
		ShortDescription string   `json:"short_description"`
		HeaderImage      string   `json:"header_image"`
		Developers       []string `json:"developers"`
		Publishers       []string `json:"publishers"`
		ReleaseDate      struct {
			Date string `json:"date"`
		} `json:"release_date"`
		Genres []struct {
			Description string `json:"description"`
		} `json:"genres"`
		Screenshots []struct {
			ID            int    `json:"id"`
			PathThumbnail string `json:"path_thumbnail"`
			PathFull      string `json:"path_full"`
		} `json:"screenshots"`
		Movies []struct {
			ID        int    `json:"id"`
			Name      string `json:"name"`
			Thumbnail string `json:"thumbnail"`
			HLSH264   string `json:"hls_h264"`
			MP4       struct {
				R480 string `json:"480"`
				Max  string `json:"max"`
			} `json:"mp4"`
			WebM struct {
				R480 string `json:"480"`
				Max  string `json:"max"`
			} `json:"webm"`
		} `json:"movies"`
	}
	if json.Unmarshal(entry.Data, &data) != nil {
		return GameMediaInfo{SteamAppID: appID, Title: title}, nil
	}

	if steamAppID > 0 && title != "" && strings.TrimSpace(data.Name) != "" && !titlesMatch(title, data.Name) {
		return GetGameMedia(0, title)
	}

	genres := make([]string, 0, len(data.Genres))
	for _, g := range data.Genres {
		if strings.TrimSpace(g.Description) != "" {
			genres = append(genres, strings.TrimSpace(g.Description))
		}
	}

	shots := make([]MediaScreenshot, 0, 12)
	for _, s := range data.Screenshots {
		if len(shots) >= 12 {
			break
		}
		if s.PathFull == "" && s.PathThumbnail == "" {
			continue
		}
		shots = append(shots, MediaScreenshot{
			ID:       s.ID,
			ThumbURL: strings.TrimSpace(s.PathThumbnail),
			FullURL:  strings.TrimSpace(s.PathFull),
		})
	}

	trailers := make([]MediaTrailer, 0, 6)
	for _, m := range data.Movies {
		if len(trailers) >= 6 {
			break
		}
		mp4URL := strings.TrimSpace(m.MP4.Max)
		if mp4URL == "" {
			mp4URL = strings.TrimSpace(m.MP4.R480)
		}
		webmURL := strings.TrimSpace(m.WebM.Max)
		if webmURL == "" {
			webmURL = strings.TrimSpace(m.WebM.R480)
		}
		hlsURL := strings.TrimSpace(m.HLSH264)
		if hlsURL == "" && mp4URL == "" && webmURL == "" {
			continue
		}
		trailers = append(trailers, MediaTrailer{
			ID:       m.ID,
			Name:     strings.TrimSpace(m.Name),
			ThumbURL: strings.TrimSpace(m.Thumbnail),
			HLSURL:   hlsURL,
			MP4URL:   mp4URL,
			WebMURL:  webmURL,
		})
	}

	info := GameMediaInfo{
		SteamAppID:       appID,
		Title:            strings.TrimSpace(data.Name),
		ShortDescription: html.UnescapeString(strings.TrimSpace(data.ShortDescription)),
		ReleaseDate:      strings.TrimSpace(data.ReleaseDate.Date),
		Developers:       data.Developers,
		Publishers:       data.Publishers,
		Genres:           genres,
		HeaderImage:      strings.TrimSpace(data.HeaderImage),
		HeroImage:        steamHeroURL(appID),
		Screenshots:      shots,
		Trailers:         trailers,
	}

	mediaCacheMu.Lock()
	mediaCache[cacheKey] = info
	mediaCache[fmt.Sprintf("app-%d", appID)] = info
	mediaCacheMu.Unlock()
	return info, nil
}

type steamSearchHit struct {
	AppID    int
	Title    string
	ThumbURL string
}

func parseSteamSearchResultsHTML(rawHTML string) []steamSearchHit {
	if strings.TrimSpace(rawHTML) == "" {
		return nil
	}
	matches := steamSearchRowRe2.FindAllStringSubmatch(rawHTML, -1)
	if len(matches) > 0 {
		seen := map[int]bool{}
		out := make([]steamSearchHit, 0, len(matches))
		for _, m := range matches {
			if len(m) < 4 {
				continue
			}
			id, err := strconv.Atoi(strings.TrimSpace(m[1]))
			if err != nil || id <= 0 || seen[id] {
				continue
			}
			seen[id] = true
			out = append(out, steamSearchHit{
				AppID:    id,
				ThumbURL: html.UnescapeString(strings.TrimSpace(m[2])),
				Title:    html.UnescapeString(strings.TrimSpace(m[3])),
			})
		}
		if len(out) > 0 {
			return out
		}
	}
	fallback := steamSearchRowRe.FindAllStringSubmatch(rawHTML, -1)
	seen := map[int]bool{}
	out := make([]steamSearchHit, 0, len(fallback))
	for _, m := range fallback {
		if len(m) < 3 {
			continue
		}
		id, err := strconv.Atoi(strings.TrimSpace(m[1]))
		if err != nil || id <= 0 || seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, steamSearchHit{
			AppID: id,
			Title: html.UnescapeString(strings.TrimSpace(m[2])),
		})
	}
	return out
}

func fetchSteamTagDeals(extraQuery string, isFreeOnly bool) []GameDealGroup {
	filters := "&category1=998"
	if !strings.Contains(extraQuery, "untags=") {
		filters += "&untags=12095,9130,6650,24904"
	}
	endpoint := fmt.Sprintf("https://store.steampowered.com/search/results/?query&start=0&count=40&%s%s&infinite=1&cc=br&l=brazilian", extraQuery, filters)
	body, err := httpGetBytes(endpoint)
	if err != nil {
		return nil
	}
	var resp struct {
		ResultsHTML string `json:"results_html"`
	}
	if json.Unmarshal(body, &resp) != nil {
		return nil
	}
	hits := parseSteamSearchResultsHTML(resp.ResultsHTML)
	if len(hits) == 0 {
		return nil
	}
	appIDs := make([]int, 0, len(hits))
	for _, h := range hits {
		appIDs = append(appIDs, h.AppID)
	}
	var (
		prices = map[int]StoreOffer{}
		assets = map[int]steamBrowseAsset{}
		wg     sync.WaitGroup
	)
	wg.Add(2)
	go func() {
		defer wg.Done()
		if !isFreeOnly {
			prices = FetchSteamPricesBR(appIDs)
		}
	}()
	go func() {
		defer wg.Done()
		assets = fetchSteamBrowseAssets(appIDs)
	}()
	wg.Wait()

	out := make([]GameDealGroup, 0, len(hits))
	for _, h := range hits {
		off, ok := prices[h.AppID]
		if isFreeOnly {
			off = StoreOffer{
				StoreID:        "steam",
				StoreName:      "Steam",
				PriceBRL:       0,
				PriceLabel:     "Grátis",
				IsEstimatedBRL: false,
				URL:            fmt.Sprintf("https://store.steampowered.com/app/%d/", h.AppID),
				Currency:       "BRL",
			}
			ok = true
		}
		if !ok {
			continue
		}
		cover := steamCoverURL(h.AppID)
		portrait := ""
		fallback := h.ThumbURL
		hero := steamHeroURL(h.AppID)
		if ast, hasAst := assets[h.AppID]; hasAst {
			if ast.CoverURL != "" {
				cover = ast.CoverURL
			}
			if ast.PortraitURL != "" {
				portrait = ast.PortraitURL
			}
			if ast.FallbackURL != "" {
				fallback = ast.FallbackURL
			} else if h.ThumbURL != "" {
				fallback = h.ThumbURL
			}
			if ast.HeroURL != "" {
				hero = ast.HeroURL
			}
		}
		out = append(out, GameDealGroup{
			ID:               fmt.Sprintf("steam-%d", h.AppID),
			Title:            h.Title,
			CoverURL:         cover,
			PortraitCoverURL: portrait,
			FallbackCoverURL: fallback,
			HeroURL:          hero,
			SteamAppID:       h.AppID,
			Offers:           []StoreOffer{off},
		})
	}
	return out
}

func fetchCheapSharkFiltered(query string, usdToBRL float64) []GameDealGroup {
	endpoint := fmt.Sprintf("https://www.cheapshark.com/api/1.0/deals?%s", query)
	body, err := httpGetBytes(endpoint)
	if err != nil {
		return nil
	}
	var items []struct {
		StoreID     string `json:"storeID"`
		Title       string `json:"title"`
		DealID      string `json:"dealID"`
		SalePrice   string `json:"salePrice"`
		NormalPrice string `json:"normalPrice"`
		Savings     string `json:"savings"`
		SteamAppID  string `json:"steamAppID"`
		Thumb       string `json:"thumb"`
	}
	if json.Unmarshal(body, &items) != nil {
		return nil
	}
	out := make([]GameDealGroup, 0, len(items))
	for _, it := range items {
		sid, sname := cheapSharkStoreMeta(it.StoreID)
		title := strings.TrimSpace(it.Title)
		if sid == "" || title == "" || it.DealID == "" {
			continue
		}
		saleUSD, _ := strconv.ParseFloat(it.SalePrice, 64)
		normUSD, _ := strconv.ParseFloat(it.NormalPrice, 64)
		savings, _ := strconv.ParseFloat(it.Savings, 64)
		if saleUSD < 0 || normUSD <= 0 {
			continue
		}
		saleBRL := saleUSD * usdToBRL
		origBRL := normUSD * usdToBRL
		disc := int(math.Round(savings))
		if disc == 0 && origBRL > 0 && saleBRL < origBRL {
			disc = int(math.Round(((origBRL - saleBRL) / origBRL) * 100))
		}
		appID, _ := strconv.Atoi(strings.TrimSpace(it.SteamAppID))
		origThumb := strings.TrimSpace(it.Thumb)
		cover := origThumb
		hero := origThumb
		fallback := origThumb
		if appID > 0 {
			cover = steamCoverURL(appID)
			hero = steamHeroURL(appID)
		}
		priceLabel := formatBRL(saleBRL, true)
		if saleUSD > 0 {
			priceLabel = fmt.Sprintf("%s (US$ %.2f)", priceLabel, saleUSD)
		}
		out = append(out, GameDealGroup{
			ID:               fmt.Sprintf("%s-%s", sid, normalizeKey(title)),
			Title:            title,
			CoverURL:         cover,
			FallbackCoverURL: fallback,
			HeroURL:          hero,
			SteamAppID:       appID,
			Offers: []StoreOffer{{
				StoreID:          sid,
				StoreName:        sname,
				PriceBRL:         saleBRL,
				OriginalPriceBRL: origBRL,
				DiscountPercent:  disc,
				IsPromo:          disc > 0,
				PriceLabel:       priceLabel,
				OriginalLabel:    formatBRL(origBRL, true),
				IsEstimatedBRL:   true,
				URL:              fmt.Sprintf("https://www.cheapshark.com/redirect?dealID=%s", url.QueryEscape(it.DealID)),
				Currency:         "USD",
			}},
		})
	}
	return out
}

// GetDealsByCategory returns curated live offers inspired by Steam & Epic Store filters.
func GetDealsByCategory(category string) ([]GameDealGroup, error) {
	cat := strings.ToLower(strings.TrimSpace(category))
	if cat == "" || cat == "featured" {
		return GetFeaturedDeals()
	}

	categoryCacheMu.RLock()
	if cached, ok := categoryCache[cat]; ok && time.Since(cached.at) < 5*time.Minute && len(cached.items) > 0 {
		out := make([]GameDealGroup, len(cached.items))
		copy(out, cached.items)
		categoryCacheMu.RUnlock()
		return out, nil
	}
	categoryCacheMu.RUnlock()

	usdToBRL := getUSDBRLRate()
	var (
		raw []GameDealGroup
		mu  sync.Mutex
		wg  sync.WaitGroup
	)
	add := func(list []GameDealGroup) {
		mu.Lock()
		raw = append(raw, list...)
		mu.Unlock()
	}

	switch cat {
	case "free":
		wg.Add(2)
		go func() {
			defer wg.Done()
			add(fetchEpicLiveFreeBR())
		}()
		go func() {
			defer wg.Done()
			add(fetchSteamTagDeals("maxprice=free&sort_by=Reviews_DESC", true))
		}()
		wg.Wait()
	case "under50":
		wg.Add(2)
		go func() {
			defer wg.Done()
			add(fetchSteamTagDeals("specials=1&maxprice=50&sort_by=Reviews_DESC", false))
		}()
		go func() {
			defer wg.Done()
			add(fetchCheapSharkFiltered("upperPrice=9&onSale=1&sortBy=DealRating&pageSize=20", usdToBRL))
		}()
		wg.Wait()
	case "toprated":
		wg.Add(2)
		go func() {
			defer wg.Done()
			add(fetchSteamTagDeals("specials=1&sort_by=Reviews_DESC", false))
		}()
		go func() {
			defer wg.Done()
			add(fetchNuuvemPromosBR())
		}()
		wg.Wait()
	case "simulation":
		var steamTop, steamMgmt, gogSim []GameDealGroup
		wg.Add(3)
		go func() {
			defer wg.Done()
			// Exclude NSFW + Visual Novel (3799) + Dating Sim (9551) + Anime (4085).
			steamTop = fetchSteamTagDeals("tags=599&untags=12095,9130,6650,24904,3799,9551,4085&specials=1&filter=topsellers", false)
		}()
		go func() {
			defer wg.Done()
			steamMgmt = fetchSteamTagDeals("tags=599,12472&untags=12095,9130,6650,24904,3799,9551,4085&specials=1&filter=topsellers", false)
		}()
		go func() {
			defer wg.Done()
			gogSim = fetchGOGCatalogBR("https://catalog.gog.com/v1/catalog?limit=24&discounted=eq:true&genres=in:simulation&countryCode=BR&currencyCode=BRL&order=desc:bestselling")
		}()
		wg.Wait()
		add(steamTop)
		add(steamMgmt)
		add(gogSim)
	default:
		tagMap := map[string]string{
			"indie":         "492",
			"action":        "19",
			"rpg":           "122",
			"adventure":     "21",
			"horror":        "1667",
			"strategy":      "9",
			"racing_sports": "699",
		}
		tagID, ok := tagMap[cat]
		if !ok {
			return GetFeaturedDeals()
		}
		add(fetchSteamTagDeals(fmt.Sprintf("tags=%s&specials=1&sort_by=Reviews_DESC", tagID), false))
	}

	merged := mergeDealGroups(raw, "")
	enrichDealsWithSteamAssets(merged)
	if cat == "under50" {
		filtered := make([]GameDealGroup, 0, len(merged))
		for _, g := range merged {
			if g.BestPriceBRL > 0 && g.BestPriceBRL <= 50.99 {
				filtered = append(filtered, g)
			}
		}
		merged = filtered
	}
	if cat == "free" {
		filtered := make([]GameDealGroup, 0, len(merged))
		for _, g := range merged {
			if g.BestPriceBRL <= 0.01 {
				filtered = append(filtered, g)
			}
		}
		merged = filtered
	}
	if cat == "simulation" {
		sort.SliceStable(merged, func(i, j int) bool {
			return merged[i].HasDiscount && !merged[j].HasDiscount
		})
	} else if cat != "free" && cat != "toprated" {
		sort.SliceStable(merged, func(i, j int) bool {
			if merged[i].HasDiscount != merged[j].HasDiscount {
				return merged[i].HasDiscount
			}
			if merged[i].MaxDiscountPercent != merged[j].MaxDiscountPercent {
				return merged[i].MaxDiscountPercent > merged[j].MaxDiscountPercent
			}
			return merged[i].BestPriceBRL < merged[j].BestPriceBRL
		})
	}
	if len(merged) > 36 {
		merged = merged[:36]
	}
	if len(merged) > 0 {
		categoryCacheMu.Lock()
		copied := make([]GameDealGroup, len(merged))
		copy(copied, merged)
		categoryCache[cat] = cachedDealList{items: copied, at: time.Now()}
		categoryCacheMu.Unlock()
	}
	return merged, nil
}

// StoreOffer represents a single storefront's current price for a game.
type StoreOffer struct {
	StoreID          string  `json:"storeId"`
	StoreName        string  `json:"storeName"`
	PriceBRL         float64 `json:"priceBrl"`
	OriginalPriceBRL float64 `json:"originalPriceBrl"`
	DiscountPercent  int     `json:"discountPercent"`
	IsPromo          bool    `json:"isPromo"`
	PriceLabel       string  `json:"priceLabel"`
	OriginalLabel    string  `json:"originalLabel"`
	IsEstimatedBRL   bool    `json:"isEstimatedBrl"`
	URL              string  `json:"url"`
	Currency         string  `json:"currency"` // "BRL" | "USD"
}

// GameDealGroup groups offers from multiple stores for the same game.
type GameDealGroup struct {
	ID                 string       `json:"id"`
	Title              string       `json:"title"`
	CoverURL           string       `json:"coverUrl"`
	PortraitCoverURL   string       `json:"portraitCoverUrl"`
	FallbackCoverURL   string       `json:"fallbackCoverUrl"`
	HeroURL            string       `json:"heroUrl"`
	SteamAppID         int          `json:"steamAppId"`
	BestPriceBRL       float64      `json:"bestPriceBrl"`
	BestPriceLabel     string       `json:"bestPriceLabel"`
	BestStoreName      string       `json:"bestStoreName"`
	MaxDiscountPercent int          `json:"maxDiscountPercent"`
	HasDiscount        bool         `json:"hasDiscount"`
	Offers             []StoreOffer `json:"offers"`
}

func steamHeroURL(appID int) string {
	if appID <= 0 {
		return ""
	}
	return fmt.Sprintf("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/%d/library_hero.jpg", appID)
}

func steamCoverURL(appID int) string {
	if appID <= 0 {
		return ""
	}
	return fmt.Sprintf("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/%d/capsule_616x353.jpg", appID)
}

// FetchSteamPricesBR fetches exact BRL Steam pricing for up to 30 appIDs per batch.
func FetchSteamPricesBR(appIDs []int) map[int]StoreOffer {
	result := make(map[int]StoreOffer)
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

	const batchSize = 30
	for start := 0; start < len(unique); start += batchSize {
		end := start + batchSize
		if end > len(unique) {
			end = len(unique)
		}
		parts := make([]string, 0, end-start)
		for _, id := range unique[start:end] {
			parts = append(parts, strconv.Itoa(id))
		}
		endpoint := fmt.Sprintf(
			"https://store.steampowered.com/api/appdetails?appids=%s&cc=br&filters=price_overview",
			strings.Join(parts, ","),
		)
		body, err := httpGetBytes(endpoint)
		if err != nil {
			continue
		}
		var raw map[string]json.RawMessage
		if json.Unmarshal(body, &raw) != nil {
			continue
		}
		for idStr, msg := range raw {
			id, err := strconv.Atoi(strings.TrimSpace(idStr))
			if err != nil || id <= 0 {
				continue
			}
			var entry struct {
				Success bool            `json:"success"`
				Data    json.RawMessage `json:"data"`
			}
			if json.Unmarshal(msg, &entry) != nil || !entry.Success || len(entry.Data) == 0 {
				continue
			}
			// Steam returns `data: []` when an app is free or has no price_overview.
			trimmed := strings.TrimSpace(string(entry.Data))
			if !strings.HasPrefix(trimmed, "{") {
				continue
			}
			var data struct {
				PriceOverview *struct {
					Initial          int    `json:"initial"`
					Final            int    `json:"final"`
					DiscountPercent  int    `json:"discount_percent"`
					InitialFormatted string `json:"initial_formatted"`
					FinalFormatted   string `json:"final_formatted"`
				} `json:"price_overview"`
			}
			if json.Unmarshal(entry.Data, &data) != nil || data.PriceOverview == nil {
				continue
			}
			po := data.PriceOverview
			orig := float64(po.Initial) / 100.0
			fin := float64(po.Final) / 100.0
			disc := po.DiscountPercent
			if disc == 0 && orig > 0 && fin < orig {
				disc = int(math.Round(((orig - fin) / orig) * 100))
			}
			priceLabel := strings.TrimSpace(po.FinalFormatted)
			if priceLabel == "" {
				priceLabel = formatBRL(fin, false)
			}
			origLabel := strings.TrimSpace(po.InitialFormatted)
			if origLabel == "" {
				origLabel = formatBRL(orig, false)
			}
			result[id] = StoreOffer{
				StoreID:          "steam",
				StoreName:        "Steam",
				PriceBRL:         fin,
				OriginalPriceBRL: orig,
				DiscountPercent:  disc,
				IsPromo:          disc > 0,
				PriceLabel:       priceLabel,
				OriginalLabel:    origLabel,
				IsEstimatedBRL:   false,
				URL:              fmt.Sprintf("https://store.steampowered.com/app/%d/", id),
				Currency:         "BRL",
			}
		}
	}
	return result
}

func formatBRL(val float64, estimated bool) string {
	if val <= 0 {
		return "Grátis"
	}
	intPart := int64(math.Floor(val + 1e-9))
	fracPart := int64(math.Round((val - float64(intPart)) * 100))
	if fracPart >= 100 {
		intPart++
		fracPart -= 100
	}
	intStr := strconv.FormatInt(intPart, 10)
	if len(intStr) > 3 {
		var parts []string
		for len(intStr) > 3 {
			parts = append([]string{intStr[len(intStr)-3:]}, parts...)
			intStr = intStr[:len(intStr)-3]
		}
		parts = append([]string{intStr}, parts...)
		intStr = strings.Join(parts, ".")
	}
	prefix := "R$ "
	if estimated {
		prefix = "~R$ "
	}
	return fmt.Sprintf("%s%s,%02d", prefix, intStr, fracPart)
}

func normalizeKey(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = nonAlphaNumRe.ReplaceAllString(s, "")
	return s
}

func getUSDBRLRate() float64 {
	rateMu.Lock()
	defer rateMu.Unlock()
	if cachedUSDBRL > 0 && time.Since(cachedRateAt) < time.Hour {
		return cachedUSDBRL
	}

	req, err := http.NewRequest(http.MethodGet, "https://economia.awesomeapi.com.br/json/last/USD-BRL", nil)
	if err == nil {
		req.Header.Set("User-Agent", userAgent)
		if resp, dErr := httpClient.Do(req); dErr == nil {
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				var parsed struct {
					USDBRL struct {
						Bid string `json:"bid"`
					} `json:"USDBRL"`
				}
				if json.NewDecoder(resp.Body).Decode(&parsed) == nil {
					if v, pErr := strconv.ParseFloat(strings.TrimSpace(parsed.USDBRL.Bid), 64); pErr == nil && v > 1 {
						cachedUSDBRL = v
						cachedRateAt = time.Now()
						return v
					}
				}
			}
		}
	}
	if cachedUSDBRL > 0 {
		return cachedUSDBRL
	}
	return 5.65
}

func httpGetBytes(target string) ([]byte, error) {
	req, err := http.NewRequest(http.MethodGet, target, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("status %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 4<<20))
}

func cheapSharkStoreMeta(id string) (storeID, storeName string) {
	switch strings.TrimSpace(id) {
	case "1":
		return "steam", "Steam"
	case "2":
		return "gamersgate", "GamersGate"
	case "3":
		return "greenmangaming", "GreenManGaming"
	case "7":
		return "gog", "GOG"
	case "13":
		return "ubisoft", "Ubisoft Connect"
	case "15":
		return "fanatical", "Fanatical"
	case "21":
		return "wingamestore", "WinGameStore"
	case "23":
		return "gamebillet", "GameBillet"
	case "25":
		return "epic", "Epic Games"
	case "27":
		return "gamesplanet", "Gamesplanet"
	case "30":
		return "indiegala", "IndieGala"
	case "35":
		return "dreamgame", "DreamGame"
	default:
		return "", ""
	}
}

// cleanEpicImageURL extracts a usable https:// image URL from Epic keyImages (including video cover params).
func cleanEpicImageURL(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if strings.HasPrefix(s, "https://") || strings.HasPrefix(s, "http://") {
		return s
	}
	if idx := strings.Index(s, "cover="); idx >= 0 {
		enc := s[idx+len("cover="):]
		if amp := strings.IndexByte(enc, '&'); amp >= 0 {
			enc = enc[:amp]
		}
		if decoded, err := url.QueryUnescape(enc); err == nil && (strings.HasPrefix(decoded, "https://") || strings.HasPrefix(decoded, "http://")) {
			return decoded
		}
	}
	return ""
}

// ResolveRedirectURL resolves CheapShark redirect links to the real store URL without following further hops.
func ResolveRedirectURL(rawURL string) string {
	u := strings.TrimSpace(rawURL)
	if !strings.Contains(strings.ToLower(u), "cheapshark.com/redirect") {
		return u
	}
	redirectCacheMu.RLock()
	if cached, ok := redirectCache[u]; ok && cached != "" {
		redirectCacheMu.RUnlock()
		return cached
	}
	redirectCacheMu.RUnlock()

	client := &http.Client{
		Timeout:   2 * time.Second,
		Transport: pooledTransport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	req, err := http.NewRequest(http.MethodGet, u, nil)
	if err != nil {
		return u
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36")
	resp, err := client.Do(req)
	if err != nil {
		return u
	}
	defer resp.Body.Close()
	if loc := strings.TrimSpace(resp.Header.Get("Location")); loc != "" && (strings.HasPrefix(loc, "https://") || strings.HasPrefix(loc, "http://")) {
		redirectCacheMu.Lock()
		redirectCache[u] = loc
		redirectCacheMu.Unlock()
		return loc
	}
	return u
}

func pickEpicImages(keyImages []struct {
	Type string `json:"type"`
	URL  string `json:"url"`
}) (cover, portrait, hero string) {
	for _, img := range keyImages {
		u := cleanEpicImageURL(img.URL)
		if u == "" {
			continue
		}
		switch img.Type {
		case "OfferImageWide", "DieselStoreFrontWide", "Thumbnail":
			if cover == "" {
				cover = u
			}
			if hero == "" {
				hero = u
			}
		case "OfferImageTall", "DieselStoreFrontTall":
			if portrait == "" {
				portrait = u
			}
		default:
			if cover == "" {
				cover = u
			}
		}
	}
	if cover == "" {
		cover = portrait
	}
	if hero == "" {
		hero = cover
	}
	return cover, portrait, hero
}

func fetchEpicLiveFreeBR() []GameDealGroup {
	body, err := httpGetBytesBrowserUA("https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=pt-BR&country=BR&allowCountries=BR")
	if err != nil {
		return nil
	}
	var resp struct {
		Data struct {
			Catalog struct {
				SearchStore struct {
					Elements []struct {
						Title       string `json:"title"`
						ProductSlug string `json:"productSlug"`
						CatalogNs   struct {
							Mappings []struct {
								PageSlug string `json:"pageSlug"`
							} `json:"mappings"`
						} `json:"catalogNs"`
						KeyImages []struct {
							Type string `json:"type"`
							URL  string `json:"url"`
						} `json:"keyImages"`
						Price struct {
							TotalPrice struct {
								OriginalPrice int `json:"originalPrice"`
								DiscountPrice int `json:"discountPrice"`
							} `json:"totalPrice"`
						} `json:"price"`
						Promotions *struct {
							PromotionalOffers []struct {
								PromotionalOffers []struct {
									StartDate       string `json:"startDate"`
									EndDate         string `json:"endDate"`
									DiscountSetting struct {
										DiscountPercentage int `json:"discountPercentage"`
									} `json:"discountSetting"`
								} `json:"promotionalOffers"`
							} `json:"promotionalOffers"`
						} `json:"promotions"`
					} `json:"elements"`
				} `json:"searchStore"`
			} `json:"Catalog"`
		} `json:"data"`
	}
	if json.Unmarshal(body, &resp) != nil {
		return nil
	}

	now := time.Now().UTC()
	out := []GameDealGroup{}
	for _, el := range resp.Data.Catalog.SearchStore.Elements {
		title := strings.TrimSpace(el.Title)
		if title == "" || strings.HasPrefix(strings.ToLower(title), "mystery game") {
			continue
		}
		slug := ""
		if len(el.CatalogNs.Mappings) > 0 {
			slug = strings.TrimSpace(el.CatalogNs.Mappings[0].PageSlug)
		}
		if slug == "" {
			slug = strings.TrimSpace(el.ProductSlug)
		}
		if slug == "" || strings.Contains(slug, "[") {
			continue
		}

		activeFree := false
		if el.Promotions != nil {
			for _, grp := range el.Promotions.PromotionalOffers {
				for _, po := range grp.PromotionalOffers {
					if po.DiscountSetting.DiscountPercentage != 0 {
						continue
					}
					start, sErr := time.Parse(time.RFC3339, po.StartDate)
					end, eErr := time.Parse(time.RFC3339, po.EndDate)
					if sErr == nil && eErr == nil && !now.Before(start) && now.Before(end) {
						activeFree = true
						break
					}
				}
			}
		}
		if !activeFree {
			continue
		}

		cover, portrait, hero := pickEpicImages(el.KeyImages)
		origBRL := float64(el.Price.TotalPrice.OriginalPrice) / 100.0
		origLabel := ""
		if origBRL > 0 {
			origLabel = formatBRL(origBRL, false)
		}
		storeURL := "https://store.epicgames.com/pt-BR/p/" + strings.TrimPrefix(slug, "/")

		out = append(out, GameDealGroup{
			ID:                 "epic-" + normalizeKey(title),
			Title:              title,
			CoverURL:           cover,
			PortraitCoverURL:   portrait,
			HeroURL:            hero,
			BestPriceBRL:       0,
			BestPriceLabel:     "Grátis",
			BestStoreName:      "Epic Games",
			MaxDiscountPercent: 100,
			HasDiscount:        true,
			Offers: []StoreOffer{{
				StoreID:          "epic",
				StoreName:        "Epic Games",
				PriceBRL:         0,
				OriginalPriceBRL: origBRL,
				DiscountPercent:  100,
				IsPromo:          true,
				PriceLabel:       "Grátis",
				OriginalLabel:    origLabel,
				IsEstimatedBRL:   false,
				URL:              storeURL,
				Currency:         "BRL",
			}},
		})
	}
	return out
}

func fetchEpicStorefrontPromosBR() []GameDealGroup {
	body, err := httpGetBytesBrowserUA("https://store-site-backend-static-ipv4.ak.epicgames.com/storefrontLayout?locale=pt-BR&country=BR&start=0&count=18")
	if err != nil {
		return nil
	}
	var resp struct {
		Data struct {
			Storefront struct {
				ModulesPaginated struct {
					Modules []struct {
						Offers []struct {
							Offer *struct {
								Title       string `json:"title"`
								ProductSlug string `json:"productSlug"`
								CatalogNs   struct {
									Mappings []struct {
										PageSlug string `json:"pageSlug"`
									} `json:"mappings"`
								} `json:"catalogNs"`
								KeyImages []struct {
									Type string `json:"type"`
									URL  string `json:"url"`
								} `json:"keyImages"`
								Price struct {
									TotalPrice struct {
										CurrencyCode  string `json:"currencyCode"`
										OriginalPrice int    `json:"originalPrice"`
										DiscountPrice int    `json:"discountPrice"`
									} `json:"totalPrice"`
								} `json:"price"`
							} `json:"offer"`
						} `json:"offers"`
					} `json:"modules"`
				} `json:"storefrontModulesPaginated"`
			} `json:"Storefront"`
		} `json:"data"`
	}
	if json.Unmarshal(body, &resp) != nil {
		return nil
	}

	seen := map[string]bool{}
	out := []GameDealGroup{}
	for _, m := range resp.Data.Storefront.ModulesPaginated.Modules {
		for _, item := range m.Offers {
			off := item.Offer
			if off == nil {
				continue
			}
			title := strings.TrimSpace(off.Title)
			if title == "" {
				continue
			}
			norm := normalizeKey(title)
			if seen[norm] {
				continue
			}
			origCents := off.Price.TotalPrice.OriginalPrice
			discCents := off.Price.TotalPrice.DiscountPrice
			if origCents <= 0 || discCents >= origCents {
				continue
			}
			slug := ""
			if len(off.CatalogNs.Mappings) > 0 {
				slug = strings.TrimSpace(off.CatalogNs.Mappings[0].PageSlug)
			}
			if slug == "" {
				slug = strings.TrimSpace(off.ProductSlug)
			}
			if slug == "" {
				continue
			}
			seen[norm] = true

			origBRL := float64(origCents) / 100.0
			discBRL := float64(discCents) / 100.0
			discPct := int(math.Round(((origBRL - discBRL) / origBRL) * 100))
			cover, portrait, hero := pickEpicImages(off.KeyImages)
			storeURL := "https://store.epicgames.com/pt-BR/p/" + strings.TrimPrefix(slug, "/")

			out = append(out, GameDealGroup{
				ID:               "epic-" + norm,
				Title:            title,
				CoverURL:         cover,
				PortraitCoverURL: portrait,
				HeroURL:          hero,
				Offers: []StoreOffer{{
					StoreID:          "epic",
					StoreName:        "Epic Games",
					PriceBRL:         discBRL,
					OriginalPriceBRL: origBRL,
					DiscountPercent:  discPct,
					IsPromo:          discPct > 0,
					PriceLabel:       formatBRL(discBRL, false),
					OriginalLabel:    formatBRL(origBRL, false),
					IsEstimatedBRL:   false,
					URL:              storeURL,
					Currency:         "BRL",
				}},
			})
			if len(out) >= 32 {
				return out
			}
		}
	}
	return out
}

func fetchGOGCatalogBR(endpoint string) []GameDealGroup {
	body, err := httpGetBytesBrowserUA(endpoint)
	if err != nil {
		return nil
	}
	var resp struct {
		Products []struct {
			Title                 string `json:"title"`
			Slug                  string `json:"slug"`
			CoverHorizontal       string `json:"coverHorizontal"`
			CoverVertical         string `json:"coverVertical"`
			GalaxyBackgroundImage string `json:"galaxyBackgroundImage"`
			StoreLink             string `json:"storeLink"`
			Price                 *struct {
				Discount   string `json:"discount"`
				FinalMoney struct {
					Amount string `json:"amount"`
				} `json:"finalMoney"`
				BaseMoney struct {
					Amount string `json:"amount"`
				} `json:"baseMoney"`
			} `json:"price"`
		} `json:"products"`
	}
	if json.Unmarshal(body, &resp) != nil {
		return nil
	}

	out := make([]GameDealGroup, 0, len(resp.Products))
	for _, p := range resp.Products {
		title := strings.TrimSpace(p.Title)
		if title == "" || p.Price == nil {
			continue
		}
		finalBRL, _ := strconv.ParseFloat(strings.TrimSpace(p.Price.FinalMoney.Amount), 64)
		baseBRL, _ := strconv.ParseFloat(strings.TrimSpace(p.Price.BaseMoney.Amount), 64)
		if baseBRL <= 0 && finalBRL <= 0 {
			continue
		}
		if baseBRL <= 0 {
			baseBRL = finalBRL
		}
		disc := 0
		if baseBRL > 0 && finalBRL < baseBRL {
			disc = int(math.Round(((baseBRL - finalBRL) / baseBRL) * 100))
		}
		storeURL := strings.TrimSpace(p.StoreLink)
		if storeURL == "" && p.Slug != "" {
			storeURL = "https://www.gog.com/en/game/" + strings.TrimPrefix(p.Slug, "/")
		}
		hero := strings.TrimSpace(p.GalaxyBackgroundImage)
		if hero == "" {
			hero = strings.TrimSpace(p.CoverHorizontal)
		}
		out = append(out, GameDealGroup{
			ID:               "gog-" + normalizeKey(title),
			Title:            title,
			CoverURL:         strings.TrimSpace(p.CoverHorizontal),
			PortraitCoverURL: strings.TrimSpace(p.CoverVertical),
			HeroURL:          hero,
			Offers: []StoreOffer{{
				StoreID:          "gog",
				StoreName:        "GOG",
				PriceBRL:         finalBRL,
				OriginalPriceBRL: baseBRL,
				DiscountPercent:  disc,
				IsPromo:          disc > 0,
				PriceLabel:       formatBRL(finalBRL, false),
				OriginalLabel:    formatBRL(baseBRL, false),
				IsEstimatedBRL:   false,
				URL:              storeURL,
				Currency:         "BRL",
			}},
		})
	}
	return out
}

func fetchGOGPromosBR() []GameDealGroup {
	return fetchGOGCatalogBR("https://catalog.gog.com/v1/catalog?limit=36&discounted=eq:true&countryCode=BR&currencyCode=BRL&order=desc:bestselling")
}

func searchGOGBR(query string) []GameDealGroup {
	return fetchGOGCatalogBR("https://catalog.gog.com/v1/catalog?limit=12&countryCode=BR&currencyCode=BRL&query=like:" + url.QueryEscape(query))
}

// SearchDeals queries Steam BR, Nuuvem BR, GOG BR, and CheapShark in parallel.
func SearchDeals(query string) ([]GameDealGroup, error) {
	q := strings.TrimSpace(query)
	if q == "" {
		return GetFeaturedDeals()
	}

	usdToBRL := getUSDBRLRate()
	var (
		steamGroups  []GameDealGroup
		nuuvemGroups []GameDealGroup
		gogGroups    []GameDealGroup
		csGroups     []GameDealGroup
		wg           sync.WaitGroup
	)
	wg.Add(4)
	go func() {
		defer wg.Done()
		steamGroups = searchSteamBR(q)
	}()
	go func() {
		defer wg.Done()
		nuuvemGroups = searchNuuvemBR(q)
	}()
	go func() {
		defer wg.Done()
		gogGroups = searchGOGBR(q)
	}()
	go func() {
		defer wg.Done()
		csGroups = searchCheapShark(q, usdToBRL)
	}()
	wg.Wait()

	all := make([]GameDealGroup, 0, len(steamGroups)+len(nuuvemGroups)+len(gogGroups)+len(csGroups))
	all = append(all, steamGroups...)
	all = append(all, nuuvemGroups...)
	all = append(all, gogGroups...)
	all = append(all, csGroups...)

	merged := mergeDealGroups(all, q)
	if len(merged) > 36 {
		merged = merged[:36]
	}
	return merged, nil
}

// GetFeaturedDeals returns a balanced, rich set of live promotions from Steam BR, Nuuvem BR, Epic Games, and GOG.
func GetFeaturedDeals() ([]GameDealGroup, error) {
	featuredCacheMu.RLock()
	if len(featuredCache) > 0 && time.Since(featuredCachedAt) < 5*time.Minute {
		out := make([]GameDealGroup, len(featuredCache))
		copy(out, featuredCache)
		featuredCacheMu.RUnlock()
		return out, nil
	}
	featuredCacheMu.RUnlock()

	usdToBRL := getUSDBRLRate()
	var (
		steamGroups  []GameDealGroup
		steamExtra   []GameDealGroup
		steamRecent  []GameDealGroup
		nuuvemGroups []GameDealGroup
		epicGroups   []GameDealGroup
		epicExtra    []GameDealGroup
		gogGroups    []GameDealGroup
		wg           sync.WaitGroup
	)
	wg.Add(7)
	go func() {
		defer wg.Done()
		steamGroups = fetchSteamFeaturedBR()
	}()
	go func() {
		defer wg.Done()
		steamExtra = fetchSteamTagDeals("specials=1&sort_by=Reviews_DESC", false)
	}()
	go func() {
		defer wg.Done()
		steamRecent = fetchSteamTagDeals("specials=1&filter=topsellers", false)
	}()
	go func() {
		defer wg.Done()
		nuuvemGroups = fetchNuuvemPromosBR()
	}()
	go func() {
		defer wg.Done()
		liveFree := fetchEpicLiveFreeBR()
		promos := fetchEpicStorefrontPromosBR()
		epicGroups = append(liveFree, promos...)
	}()
	go func() {
		defer wg.Done()
		// Paid discounted Epic deals only (skipFree=true prevents stale CheapShark 100%-off items).
		epicExtra = fetchCheapSharkFeaturedStoreFiltered("25", usdToBRL, true)
	}()
	go func() {
		defer wg.Done()
		gogGroups = fetchGOGPromosBR()
		if len(gogGroups) == 0 {
			gogGroups = fetchCheapSharkFeaturedStore("7", usdToBRL)
		}
	}()
	wg.Wait()

	all := make([]GameDealGroup, 0, len(steamGroups)+len(steamExtra)+len(steamRecent)+len(nuuvemGroups)+len(epicGroups)+len(epicExtra)+len(gogGroups))
	all = append(all, steamGroups...)
	all = append(all, steamExtra...)
	all = append(all, steamRecent...)
	all = append(all, nuuvemGroups...)
	all = append(all, epicGroups...)
	all = append(all, epicExtra...)
	all = append(all, gogGroups...)

	merged := mergeDealGroups(all, "")
	// Enrich Steam items with exact hashed CDN asset URLs (16:9 + portrait + hero) and drop mismatched SteamAppIDs.
	enrichDealsWithSteamAssets(merged)
	// Prioritize discounted titles first while preserving rich Steam + Nuuvem + Epic + GOG counts.
	sort.SliceStable(merged, func(i, j int) bool {
		if merged[i].HasDiscount != merged[j].HasDiscount {
			return merged[i].HasDiscount
		}
		if merged[i].MaxDiscountPercent != merged[j].MaxDiscountPercent {
			return merged[i].MaxDiscountPercent > merged[j].MaxDiscountPercent
		}
		return merged[i].BestPriceBRL < merged[j].BestPriceBRL
	})
	if len(merged) > 120 {
		merged = merged[:120]
	}
	if len(merged) > 0 {
		featuredCacheMu.Lock()
		copied := make([]GameDealGroup, len(merged))
		copy(copied, merged)
		featuredCache = copied
		featuredCachedAt = time.Now()
		featuredCacheMu.Unlock()
	}
	return merged, nil
}

func fetchCheapSharkFeaturedStore(csStoreID string, usdToBRL float64) []GameDealGroup {
	return fetchCheapSharkFeaturedStoreFiltered(csStoreID, usdToBRL, false)
}

func fetchCheapSharkFeaturedStoreFiltered(csStoreID string, usdToBRL float64, skipFree bool) []GameDealGroup {
	sid, sname := cheapSharkStoreMeta(csStoreID)
	if sid == "" {
		return nil
	}
	endpoint := fmt.Sprintf(
		"https://www.cheapshark.com/api/1.0/deals?storeID=%s&onSale=1&sortBy=DealRating&pageSize=24",
		url.QueryEscape(csStoreID),
	)
	body, err := httpGetBytes(endpoint)
	if err != nil {
		return nil
	}
	var items []struct {
		Title       string `json:"title"`
		DealID      string `json:"dealID"`
		SalePrice   string `json:"salePrice"`
		NormalPrice string `json:"normalPrice"`
		Savings     string `json:"savings"`
		SteamAppID  string `json:"steamAppID"`
		Thumb       string `json:"thumb"`
	}
	if json.Unmarshal(body, &items) != nil {
		return nil
	}
	out := make([]GameDealGroup, 0, len(items))
	for _, it := range items {
		title := strings.TrimSpace(it.Title)
		if title == "" || it.DealID == "" {
			continue
		}
		saleUSD, _ := strconv.ParseFloat(it.SalePrice, 64)
		normUSD, _ := strconv.ParseFloat(it.NormalPrice, 64)
		savings, _ := strconv.ParseFloat(it.Savings, 64)
		if saleUSD < 0 || normUSD <= 0 {
			continue
		}
		if skipFree && saleUSD <= 0 {
			continue
		}
		saleBRL := saleUSD * usdToBRL
		origBRL := normUSD * usdToBRL
		disc := int(math.Round(savings))
		if disc == 0 && origBRL > 0 && saleBRL < origBRL {
			disc = int(math.Round(((origBRL - saleBRL) / origBRL) * 100))
		}
		appID, _ := strconv.Atoi(strings.TrimSpace(it.SteamAppID))
		origThumb := strings.TrimSpace(it.Thumb)
		cover := origThumb
		hero := origThumb
		fallback := origThumb
		if appID > 0 {
			cover = steamCoverURL(appID)
			hero = steamHeroURL(appID)
		}
		out = append(out, GameDealGroup{
			ID:               fmt.Sprintf("%s-%s", sid, normalizeKey(title)),
			Title:            title,
			CoverURL:         cover,
			FallbackCoverURL: fallback,
			HeroURL:          hero,
			SteamAppID:       appID,
			Offers: []StoreOffer{{
				StoreID:          sid,
				StoreName:        sname,
				PriceBRL:         saleBRL,
				OriginalPriceBRL: origBRL,
				DiscountPercent:  disc,
				IsPromo:          disc > 0,
				PriceLabel:       fmt.Sprintf("%s (US$ %.2f)", formatBRL(saleBRL, true), saleUSD),
				OriginalLabel:    formatBRL(origBRL, true),
				IsEstimatedBRL:   true,
				URL:              fmt.Sprintf("https://www.cheapshark.com/redirect?dealID=%s", url.QueryEscape(it.DealID)),
				Currency:         "USD",
			}},
		})
	}
	return out
}

func searchSteamBR(query string) []GameDealGroup {
	endpoint := fmt.Sprintf(
		"https://store.steampowered.com/api/storesearch/?term=%s&l=brazilian&cc=br",
		url.QueryEscape(query),
	)
	body, err := httpGetBytes(endpoint)
	if err != nil {
		return nil
	}
	var resp struct {
		Items []struct {
			ID        int    `json:"id"`
			Name      string `json:"name"`
			TinyImage string `json:"tiny_image"`
			Price     *struct {
				Currency string `json:"currency"`
				Initial  int    `json:"initial"`
				Final    int    `json:"final"`
			} `json:"price"`
		} `json:"items"`
	}
	if json.Unmarshal(body, &resp) != nil {
		return nil
	}

	out := make([]GameDealGroup, 0, len(resp.Items))
	for _, it := range resp.Items {
		if it.ID <= 0 || strings.TrimSpace(it.Name) == "" {
			continue
		}
		if it.Price == nil {
			continue
		}
		orig := float64(it.Price.Initial) / 100.0
		fin := float64(it.Price.Final) / 100.0
		disc := 0
		if orig > 0 && fin < orig {
			disc = int(math.Round(((orig - fin) / orig) * 100))
		}
		cover := steamCoverURL(it.ID)
		if it.TinyImage != "" && strings.Contains(it.TinyImage, "steamstatic.com") && !strings.Contains(it.TinyImage, "header") {
			// Prefer higher-res capsule_616x353.jpg from Steam CDN.
		}
		offer := StoreOffer{
			StoreID:          "steam",
			StoreName:        "Steam",
			PriceBRL:         fin,
			OriginalPriceBRL: orig,
			DiscountPercent:  disc,
			IsPromo:          disc > 0,
			PriceLabel:       formatBRL(fin, false),
			OriginalLabel:    formatBRL(orig, false),
			IsEstimatedBRL:   false,
			URL:              fmt.Sprintf("https://store.steampowered.com/app/%d/", it.ID),
			Currency:         "BRL",
		}
		out = append(out, GameDealGroup{
			ID:         fmt.Sprintf("steam-%d", it.ID),
			Title:      strings.TrimSpace(it.Name),
			CoverURL:   cover,
			HeroURL:    steamHeroURL(it.ID),
			SteamAppID: it.ID,
			Offers:     []StoreOffer{offer},
		})
	}
	return out
}

func fetchSteamFeaturedBR() []GameDealGroup {
	body, err := httpGetBytes("https://store.steampowered.com/api/featuredcategories/?l=brazilian&cc=br")
	if err != nil {
		return nil
	}
	type steamFeatItem struct {
		ID              int    `json:"id"`
		Name            string `json:"name"`
		Discounted      bool   `json:"discounted"`
		DiscountPercent int    `json:"discount_percent"`
		OriginalPrice   int    `json:"original_price"`
		FinalPrice      int    `json:"final_price"`
		HeaderImage     string `json:"header_image"`
		LargeCapsule    string `json:"large_capsule_image"`
	}
	var resp struct {
		Specials struct {
			Items []steamFeatItem `json:"items"`
		} `json:"specials"`
		TopSellers struct {
			Items []steamFeatItem `json:"items"`
		} `json:"top_sellers"`
	}
	if json.Unmarshal(body, &resp) != nil {
		return nil
	}

	seen := map[int]bool{}
	raw := append(resp.Specials.Items, resp.TopSellers.Items...)
	out := make([]GameDealGroup, 0, len(raw))
	for _, it := range raw {
		if it.ID <= 0 || seen[it.ID] || strings.TrimSpace(it.Name) == "" || it.FinalPrice < 0 {
			continue
		}
		seen[it.ID] = true
		orig := float64(it.OriginalPrice) / 100.0
		fin := float64(it.FinalPrice) / 100.0
		disc := it.DiscountPercent
		if disc == 0 && orig > 0 && fin < orig {
			disc = int(math.Round(((orig - fin) / orig) * 100))
		}
		cover := steamCoverURL(it.ID)
		if cover == "" {
			cover = strings.TrimSpace(it.HeaderImage)
		}
		if cover == "" {
			cover = strings.TrimSpace(it.LargeCapsule)
		}
		out = append(out, GameDealGroup{
			ID:         fmt.Sprintf("steam-%d", it.ID),
			Title:      strings.TrimSpace(it.Name),
			CoverURL:   cover,
			HeroURL:    steamHeroURL(it.ID),
			SteamAppID: it.ID,
			Offers: []StoreOffer{{
				StoreID:          "steam",
				StoreName:        "Steam",
				PriceBRL:         fin,
				OriginalPriceBRL: orig,
				DiscountPercent:  disc,
				IsPromo:          disc > 0 || it.Discounted,
				PriceLabel:       formatBRL(fin, false),
				OriginalLabel:    formatBRL(orig, false),
				IsEstimatedBRL:   false,
				URL:              fmt.Sprintf("https://store.steampowered.com/app/%d/", it.ID),
				Currency:         "BRL",
			}},
		})
	}
	return out
}

func searchNuuvemBR(query string) []GameDealGroup {
	endpoint := fmt.Sprintf("https://www.nuuvem.com/br-pt/catalog/page/1/search/%s", url.PathEscape(query))
	body, err := httpGetBytes(endpoint)
	if err != nil {
		return nil
	}
	return ParseNuuvemCatalogHTML(string(body))
}

func fetchNuuvemPromosBR() []GameDealGroup {
	var (
		p1, p2 []GameDealGroup
		wg     sync.WaitGroup
	)
	wg.Add(2)
	go func() {
		defer wg.Done()
		if body, err := httpGetBytes("https://www.nuuvem.com/br-pt/catalog/price/promo/sort/bestselling/sort-mode/desc"); err == nil {
			p1 = ParseNuuvemCatalogHTML(string(body))
		}
	}()
	go func() {
		defer wg.Done()
		if body, err := httpGetBytes("https://www.nuuvem.com/br-pt/catalog/page/2/price/promo/sort/bestselling/sort-mode/desc"); err == nil {
			p2 = ParseNuuvemCatalogHTML(string(body))
		}
	}()
	wg.Wait()
	return append(p1, p2...)
}

type nuuvemTrackItem struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Price    float64 `json:"price"`
	URL      string  `json:"url"`
	ImageURL string  `json:"image_url"`
	Currency string  `json:"currency"`
}

// ParseNuuvemCatalogHTML extracts game prices and URLs embedded in Nuuvem BR catalog HTML.
func ParseNuuvemCatalogHTML(rawHTML string) []GameDealGroup {
	if strings.TrimSpace(rawHTML) == "" {
		return nil
	}

	origMatches := nuuvemAttrRe.FindAllStringSubmatch(rawHTML, -1)
	gaMatches := nuuvemGAAttr.FindAllStringSubmatch(rawHTML, -1)

	gaByURL := map[string]float64{}
	for _, m := range gaMatches {
		if len(m) < 2 {
			continue
		}
		var item nuuvemTrackItem
		if json.Unmarshal([]byte(html.UnescapeString(m[1])), &item) == nil && item.URL != "" && item.Price > 0 {
			gaByURL[item.URL] = item.Price
		}
	}

	seen := map[string]bool{}
	out := make([]GameDealGroup, 0, len(origMatches))
	for _, m := range origMatches {
		if len(m) < 2 {
			continue
		}
		var item nuuvemTrackItem
		if json.Unmarshal([]byte(html.UnescapeString(m[1])), &item) != nil {
			continue
		}
		if item.Name == "" || item.URL == "" || seen[item.URL] || item.Price <= 0 {
			continue
		}
		if item.Currency != "" && !strings.EqualFold(item.Currency, "BRL") {
			continue
		}
		seen[item.URL] = true

		// Some Nuuvem cards store the base price in tracker data and discounted price in GA event data.
		finalPrice := item.Price
		origPrice := item.Price
		if gaPrice, ok := gaByURL[item.URL]; ok && gaPrice > 0 {
			if gaPrice < item.Price {
				finalPrice = gaPrice
				origPrice = item.Price
			} else if gaPrice > item.Price {
				finalPrice = item.Price
				origPrice = gaPrice
			}
		}

		disc := 0
		if origPrice > 0 && finalPrice < origPrice {
			disc = int(math.Round(((origPrice - finalPrice) / origPrice) * 100))
		}

		out = append(out, GameDealGroup{
			ID:       "nuuvem-" + normalizeKey(item.Name),
			Title:    strings.TrimSpace(item.Name),
			CoverURL: strings.TrimSpace(item.ImageURL),
			Offers: []StoreOffer{{
				StoreID:          "nuuvem",
				StoreName:        "Nuuvem",
				PriceBRL:         finalPrice,
				OriginalPriceBRL: origPrice,
				DiscountPercent:  disc,
				IsPromo:          disc > 0,
				PriceLabel:       formatBRL(finalPrice, false),
				OriginalLabel:    formatBRL(origPrice, false),
				IsEstimatedBRL:   false,
				URL:              strings.TrimSpace(item.URL),
				Currency:         "BRL",
			}},
		})
		if len(out) >= 24 {
			break
		}
	}
	return out
}

func searchCheapShark(query string, usdToBRL float64) []GameDealGroup {
	endpoint := fmt.Sprintf("https://www.cheapshark.com/api/1.0/games?title=%s&limit=6", url.QueryEscape(query))
	body, err := httpGetBytes(endpoint)
	if err != nil {
		return nil
	}
	var hits []struct {
		GameID     string `json:"gameID"`
		SteamAppID string `json:"steamAppID"`
		External   string `json:"external"`
		Thumb      string `json:"thumb"`
	}
	if json.Unmarshal(body, &hits) != nil || len(hits) == 0 {
		return nil
	}

	limit := 4
	if len(hits) < limit {
		limit = len(hits)
	}

	results := make([]*GameDealGroup, limit)
	var wg sync.WaitGroup
	for i := 0; i < limit; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			h := hits[idx]
			detailURL := fmt.Sprintf("https://www.cheapshark.com/api/1.0/games?id=%s", url.QueryEscape(h.GameID))
			db, err := httpGetBytes(detailURL)
			if err != nil {
				return
			}
			var detail struct {
				Info struct {
					Title      string `json:"title"`
					SteamAppID string `json:"steamAppID"`
					Thumb      string `json:"thumb"`
				} `json:"info"`
				Deals []struct {
					StoreID     string `json:"storeID"`
					DealID      string `json:"dealID"`
					Price       string `json:"price"`
					RetailPrice string `json:"retailPrice"`
					Savings     string `json:"savings"`
				} `json:"deals"`
			}
			if json.Unmarshal(db, &detail) != nil {
				return
			}

			appID, _ := strconv.Atoi(strings.TrimSpace(detail.Info.SteamAppID))
			if appID == 0 {
				appID, _ = strconv.Atoi(strings.TrimSpace(h.SteamAppID))
			}
			offers := make([]StoreOffer, 0, len(detail.Deals))
			seenStore := map[string]bool{}
			for _, d := range detail.Deals {
				sid, sname := cheapSharkStoreMeta(d.StoreID)
				if sid == "" || seenStore[sid] {
					continue
				}
				priceUSD, _ := strconv.ParseFloat(d.Price, 64)
				retailUSD, _ := strconv.ParseFloat(d.RetailPrice, 64)
				savings, _ := strconv.ParseFloat(d.Savings, 64)
				if priceUSD <= 0 && retailUSD <= 0 {
					continue
				}
				seenStore[sid] = true
				priceBRL := priceUSD * usdToBRL
				origBRL := retailUSD * usdToBRL
				disc := int(math.Round(savings))
				if disc == 0 && origBRL > 0 && priceBRL < origBRL {
					disc = int(math.Round(((origBRL - priceBRL) / origBRL) * 100))
				}
				offers = append(offers, StoreOffer{
					StoreID:          sid,
					StoreName:        sname,
					PriceBRL:         priceBRL,
					OriginalPriceBRL: origBRL,
					DiscountPercent:  disc,
					IsPromo:          disc > 0,
					PriceLabel:       fmt.Sprintf("%s (US$ %.2f)", formatBRL(priceBRL, true), priceUSD),
					OriginalLabel:    formatBRL(origBRL, true),
					IsEstimatedBRL:   true,
					URL:              fmt.Sprintf("https://www.cheapshark.com/redirect?dealID=%s", url.QueryEscape(d.DealID)),
					Currency:         "USD",
				})
			}
			if len(offers) == 0 {
				return
			}
			title := strings.TrimSpace(detail.Info.Title)
			if title == "" {
				title = strings.TrimSpace(h.External)
			}
			origThumb := strings.TrimSpace(detail.Info.Thumb)
			if origThumb == "" {
				origThumb = strings.TrimSpace(h.Thumb)
			}
			cover := origThumb
			hero := ""
			if appID > 0 {
				cover = steamCoverURL(appID)
				hero = steamHeroURL(appID)
			}
			results[idx] = &GameDealGroup{
				ID:               "cs-" + h.GameID,
				Title:            title,
				CoverURL:         cover,
				FallbackCoverURL: origThumb,
				HeroURL:          hero,
				SteamAppID:       appID,
				Offers:           offers,
			}
		}(i)
	}
	wg.Wait()

	out := make([]GameDealGroup, 0, limit)
	for _, r := range results {
		if r != nil {
			out = append(out, *r)
		}
	}
	return out
}

func mergeDealGroups(raw []GameDealGroup, query string) []GameDealGroup {
	type bucket struct {
		group  GameDealGroup
		offers map[string]StoreOffer // keyed by storeId
	}
	byAppID := map[int]*bucket{}
	byTitle := map[string]*bucket{}
	order := []*bucket{}

	for _, g := range raw {
		norm := normalizeKey(g.Title)
		if norm == "" || len(g.Offers) == 0 {
			continue
		}
		var b *bucket
		if g.SteamAppID > 0 {
			b = byAppID[g.SteamAppID]
		}
		if b == nil {
			b = byTitle[norm]
		}
		if b == nil {
			b = &bucket{
				group: GameDealGroup{
					ID:               g.ID,
					Title:            g.Title,
					CoverURL:         g.CoverURL,
					PortraitCoverURL: g.PortraitCoverURL,
					FallbackCoverURL: g.FallbackCoverURL,
					HeroURL:          g.HeroURL,
					SteamAppID:       g.SteamAppID,
				},
				offers: map[string]StoreOffer{},
			}
			if g.SteamAppID > 0 {
				byAppID[g.SteamAppID] = b
			}
			byTitle[norm] = b
			order = append(order, b)
		} else {
			if b.group.SteamAppID == 0 && g.SteamAppID > 0 {
				b.group.SteamAppID = g.SteamAppID
				byAppID[g.SteamAppID] = b
			}
			if b.group.CoverURL == "" && g.CoverURL != "" {
				b.group.CoverURL = g.CoverURL
			}
			if b.group.PortraitCoverURL == "" && g.PortraitCoverURL != "" {
				b.group.PortraitCoverURL = g.PortraitCoverURL
			}
			if b.group.FallbackCoverURL == "" && g.FallbackCoverURL != "" {
				b.group.FallbackCoverURL = g.FallbackCoverURL
			}
			if b.group.HeroURL == "" && g.HeroURL != "" {
				b.group.HeroURL = g.HeroURL
			}
		}

		for _, off := range g.Offers {
			existing, exists := b.offers[off.StoreID]
			if !exists {
				b.offers[off.StoreID] = off
				continue
			}
			// Always prefer exact native BRL offer over estimated USD conversion for the same store.
			if existing.IsEstimatedBRL && !off.IsEstimatedBRL {
				b.offers[off.StoreID] = off
			} else if existing.IsEstimatedBRL == off.IsEstimatedBRL && off.PriceBRL < existing.PriceBRL {
				b.offers[off.StoreID] = off
			}
		}
	}

	normQ := normalizeKey(query)
	out := make([]GameDealGroup, 0, len(order))
	for _, b := range order {
		offers := make([]StoreOffer, 0, len(b.offers))
		for _, off := range b.offers {
			offers = append(offers, off)
		}
		sort.SliceStable(offers, func(i, j int) bool {
			if offers[i].PriceBRL != offers[j].PriceBRL {
				return offers[i].PriceBRL < offers[j].PriceBRL
			}
			return !offers[i].IsEstimatedBRL && offers[j].IsEstimatedBRL
		})
		g := b.group
		if g.HeroURL == "" && g.SteamAppID > 0 {
			g.HeroURL = steamHeroURL(g.SteamAppID)
		}
		if g.HeroURL == "" {
			g.HeroURL = g.CoverURL
		}
		g.Offers = offers
		g.BestPriceBRL = offers[0].PriceBRL
		g.BestPriceLabel = offers[0].PriceLabel
		g.BestStoreName = offers[0].StoreName
		maxDisc := 0
		for _, off := range offers {
			if off.DiscountPercent > maxDisc {
				maxDisc = off.DiscountPercent
			}
		}
		g.MaxDiscountPercent = maxDisc
		g.HasDiscount = maxDisc > 0
		out = append(out, g)
	}

	if normQ != "" {
		sort.SliceStable(out, func(i, j int) bool {
			ti := normalizeKey(out[i].Title)
			tj := normalizeKey(out[j].Title)
			iExact := ti == normQ
			jExact := tj == normQ
			if iExact != jExact {
				return iExact
			}
			iPref := strings.HasPrefix(ti, normQ)
			jPref := strings.HasPrefix(tj, normQ)
			if iPref != jPref {
				return iPref
			}
			if len(out[i].Offers) != len(out[j].Offers) {
				return len(out[i].Offers) > len(out[j].Offers)
			}
			return out[i].BestPriceBRL < out[j].BestPriceBRL
		})
	}
	return out
}
