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
	httpClient = &http.Client{Timeout: 8 * time.Second}

	rateMu        sync.Mutex
	cachedUSDBRL  float64
	cachedRateAt  time.Time
	nonAlphaNumRe = regexp.MustCompile(`[^a-z0-9]+`)
	nuuvemAttrRe  = regexp.MustCompile(`data-default-tracker-product-tracking-data-param="([^"]+)"`)
	nuuvemGAAttr  = regexp.MustCompile(`data-ga-events-product-data-param="([^"]+)"`)
)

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

// SearchDeals queries Steam BR, Nuuvem BR, and CheapShark (Epic, GOG, GMG, Fanatical, Ubisoft, etc.) in parallel.
func SearchDeals(query string) ([]GameDealGroup, error) {
	q := strings.TrimSpace(query)
	if q == "" {
		return GetFeaturedDeals()
	}

	usdToBRL := getUSDBRLRate()
	var (
		steamGroups  []GameDealGroup
		nuuvemGroups []GameDealGroup
		csGroups     []GameDealGroup
		wg           sync.WaitGroup
	)
	wg.Add(3)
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
		csGroups = searchCheapShark(q, usdToBRL)
	}()
	wg.Wait()

	merged := mergeDealGroups(append(append(steamGroups, nuuvemGroups...), csGroups...), q)
	if len(merged) > 24 {
		merged = merged[:24]
	}
	return merged, nil
}

// GetFeaturedDeals returns current live BR promotions from Steam BR and Nuuvem BR.
func GetFeaturedDeals() ([]GameDealGroup, error) {
	var (
		steamGroups  []GameDealGroup
		nuuvemGroups []GameDealGroup
		wg           sync.WaitGroup
	)
	wg.Add(2)
	go func() {
		defer wg.Done()
		steamGroups = fetchSteamFeaturedBR()
	}()
	go func() {
		defer wg.Done()
		nuuvemGroups = fetchNuuvemPromosBR()
	}()
	wg.Wait()

	merged := mergeDealGroups(append(steamGroups, nuuvemGroups...), "")
	// Prioritize discounted titles first in featured view.
	sort.SliceStable(merged, func(i, j int) bool {
		if merged[i].HasDiscount != merged[j].HasDiscount {
			return merged[i].HasDiscount
		}
		if merged[i].MaxDiscountPercent != merged[j].MaxDiscountPercent {
			return merged[i].MaxDiscountPercent > merged[j].MaxDiscountPercent
		}
		return merged[i].BestPriceBRL < merged[j].BestPriceBRL
	})
	if len(merged) > 24 {
		merged = merged[:24]
	}
	return merged, nil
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
		cover := fmt.Sprintf("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/%d/header.jpg", it.ID)
		if it.TinyImage != "" && strings.Contains(it.TinyImage, "steamstatic.com") && !strings.Contains(it.TinyImage, "header") {
			// Prefer higher-res header.jpg from Steam CDN.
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
		cover := strings.TrimSpace(it.HeaderImage)
		if cover == "" {
			cover = strings.TrimSpace(it.LargeCapsule)
		}
		if cover == "" {
			cover = fmt.Sprintf("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/%d/header.jpg", it.ID)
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
	body, err := httpGetBytes("https://www.nuuvem.com/br-pt/catalog/price/promo/sort/bestselling/sort-mode/desc")
	if err != nil {
		return nil
	}
	return ParseNuuvemCatalogHTML(string(body))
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
		if len(out) >= 16 {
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
			cover := strings.TrimSpace(detail.Info.Thumb)
			if cover == "" {
				cover = strings.TrimSpace(h.Thumb)
			}
			hero := ""
			if appID > 0 {
				cover = fmt.Sprintf("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/%d/header.jpg", appID)
				hero = steamHeroURL(appID)
			}
			results[idx] = &GameDealGroup{
				ID:         "cs-" + h.GameID,
				Title:      title,
				CoverURL:   cover,
				HeroURL:    hero,
				SteamAppID: appID,
				Offers:     offers,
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
					ID:         g.ID,
					Title:      g.Title,
					CoverURL:   g.CoverURL,
					HeroURL:    g.HeroURL,
					SteamAppID: g.SteamAppID,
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
