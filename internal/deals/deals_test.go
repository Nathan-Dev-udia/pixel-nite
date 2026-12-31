package deals

import "testing"

func TestFormatBRL(t *testing.T) {
	if got := formatBRL(0, false); got != "Grátis" {
		t.Fatalf("expected Grátis, got %q", got)
	}
	if got := formatBRL(178.42, false); got != "R$ 178,42" {
		t.Fatalf("expected R$ 178,42, got %q", got)
	}
	if got := formatBRL(1234.5, true); got != "~R$ 1.234,50" {
		t.Fatalf("expected ~R$ 1.234,50, got %q", got)
	}
}

func TestParseNuuvemCatalogHTML(t *testing.T) {
	sample := `
<div data-default-tracker-product-tracking-data-param="{&quot;id&quot;:&quot;1&quot;,&quot;name&quot;:&quot;ELDEN RING&quot;,&quot;price&quot;:274.5,&quot;url&quot;:&quot;https://www.nuuvem.com/br-pt/item/elden-ring&quot;,&quot;image_url&quot;:&quot;https://assets.nuuvem.com/elden.jpg&quot;,&quot;currency&quot;:&quot;BRL&quot;}"
     data-ga-events-product-data-param="{&quot;id&quot;:&quot;1&quot;,&quot;name&quot;:&quot;ELDEN RING&quot;,&quot;price&quot;:199.9,&quot;url&quot;:&quot;https://www.nuuvem.com/br-pt/item/elden-ring&quot;,&quot;currency&quot;:&quot;BRL&quot;}">
</div>`

	got := ParseNuuvemCatalogHTML(sample)
	if len(got) != 1 {
		t.Fatalf("expected 1 game, got %d", len(got))
	}
	off := got[0].Offers[0]
	if off.StoreID != "nuuvem" || off.PriceBRL != 199.9 || off.OriginalPriceBRL != 274.5 || !off.IsPromo {
		t.Fatalf("unexpected Nuuvem offer: %+v", off)
	}
	if off.DiscountPercent != 27 {
		t.Fatalf("expected 27%% discount, got %d%%", off.DiscountPercent)
	}
}

func TestMergeDealGroupsPrefersExactBRLAndSortsCheapest(t *testing.T) {
	raw := []GameDealGroup{
		{
			ID:         "steam-1245620",
			Title:      "ELDEN RING",
			SteamAppID: 1245620,
			Offers: []StoreOffer{{
				StoreID:          "steam",
				StoreName:        "Steam",
				PriceBRL:         178.42,
				OriginalPriceBRL: 274.50,
				DiscountPercent:  35,
				IsPromo:          true,
				PriceLabel:       "R$ 178,42",
				IsEstimatedBRL:   false,
				Currency:         "BRL",
			}},
		},
		{
			ID:         "cs-236717",
			Title:      "Elden Ring",
			SteamAppID: 1245620,
			Offers: []StoreOffer{
				{
					StoreID:          "steam",
					StoreName:        "Steam",
					PriceBRL:         150.00,
					OriginalPriceBRL: 300.00,
					DiscountPercent:  50,
					IsPromo:          true,
					PriceLabel:       "~R$ 150,00 (US$ 26.55)",
					IsEstimatedBRL:   true,
					Currency:         "USD",
				},
				{
					StoreID:          "epic",
					StoreName:        "Epic Games",
					PriceBRL:         165.00,
					OriginalPriceBRL: 270.00,
					DiscountPercent:  39,
					IsPromo:          true,
					PriceLabel:       "~R$ 165,00 (US$ 29.20)",
					IsEstimatedBRL:   true,
					Currency:         "USD",
				},
			},
		},
	}

	merged := mergeDealGroups(raw, "elden ring")
	if len(merged) != 1 {
		t.Fatalf("expected 1 merged group, got %d", len(merged))
	}
	if len(merged[0].Offers) != 2 {
		t.Fatalf("expected 2 unique store offers, got %d", len(merged[0].Offers))
	}
	if merged[0].Offers[0].StoreID != "epic" {
		t.Fatalf("expected Epic Games cheapest first, got %s", merged[0].Offers[0].StoreID)
	}
	if merged[0].Offers[1].StoreID != "steam" || merged[0].Offers[1].IsEstimatedBRL {
		t.Fatalf("expected exact BRL Steam offer kept, got %+v", merged[0].Offers[1])
	}
}

func TestCleanTitleForSearchAndParseSteamSearch(t *testing.T) {
	if got := CleanTitleForSearch("Dying Light 2 Stay Human: Reloaded Edition"); got != "Dying Light 2 Stay Human" {
		t.Fatalf("unexpected cleaned title: %q", got)
	}
	if got := CleanTitleForSearch("Dying Light 2: Stay Human Digital Extras Edition"); got != "Dying Light 2: Stay Human" {
		t.Fatalf("unexpected cleaned title: %q", got)
	}
	if got := CleanTitleForSearch("Need for Speed Heat Deluxe Edition"); got != "Need for Speed Heat" {
		t.Fatalf("unexpected cleaned title: %q", got)
	}
	sampleHTML := `<a href="https://store.steampowered.com/app/227300/" data-ds-appid="227300" class="search_result_row"><div class="responsive_search_name_combined"><div class="search_name"><span class="title">Euro Truck Simulator 2</span></div></div></a>`
	hits := parseSteamSearchResultsHTML(sampleHTML)
	if len(hits) != 1 || hits[0].AppID != 227300 || hits[0].Title != "Euro Truck Simulator 2" {
		t.Fatalf("unexpected parsed hits: %+v", hits)
	}
}

func TestTitlesMatchAndPickBestSteamMatch(t *testing.T) {
	if !titlesMatch("Dying Light 2: Stay Human Digital Extras Edition", "Dying Light 2 Stay Human: Reloaded Edition") {
		t.Fatal("expected Dying Light 2 editions to match")
	}
	if !titlesMatch("The Witcher 3: Wild Hunt - Complete Edition", "The Witcher 3: Wild Hunt") {
		t.Fatal("expected Witcher 3 editions to match")
	}
	if titlesMatch("Dying Light 2: Stay Human Digital Extras Edition", "World Express") {
		t.Fatal("did not expect Dying Light 2 to match World Express")
	}
	if titlesMatch("Dying Light 2: Stay Human Digital Extras Edition", "Wild Express") {
		t.Fatal("did not expect Dying Light 2 to match Wild Express")
	}
	if titlesMatch("Dying Light 2: Stay Human Digital Extras Edition", "Dying Light") {
		t.Fatal("did not expect Dying Light 2 to match Dying Light 1")
	}

	hits := []GameDealGroup{
		{SteamAppID: 999999, Title: "Wild Express"},
		{SteamAppID: 534380, Title: "Dying Light 2 Stay Human: Reloaded Edition"},
	}
	gotID, ok := pickBestSteamMatch("Dying Light 2: Stay Human Digital Extras Edition", hits)
	if !ok || gotID != 534380 {
		t.Fatalf("expected appID 534380, got %d (ok=%v)", gotID, ok)
	}
	if _, ok := pickBestSteamMatch("Dying Light 2: Stay Human Digital Extras Edition", []GameDealGroup{{SteamAppID: 123, Title: "Totally Different Game"}}); ok {
		t.Fatal("expected no match when no hit matches title")
	}
}

func TestParseSteamCommunityReviewsHTML(t *testing.T) {
	sample := `
<div class="apphub_CardContentMain">
	<div class="apphub_UserReviewCardContent">
		<div class="found_helpful">120 pessoas acharam esta análise útil<br></div>
		<div class="vote_header"><div class="reviewInfo"><div class="title">Recomendado</div><div class="hours">42.5 horas registradas</div></div></div>
		<div class="apphub_CardTextContent"><div class="date_posted">Publicada: 10 de maio de 2025</div>Jogo incrível!<br>Super recomendo.</div>
	</div>
	<div class="UserReviewCardContent_Footer"></div>
</div>
<div class="apphub_CardContentAuthorBlock tall"><div class="apphub_CardContentAuthorName offline"><a href="#">JogadorBR</a></div></div>
<div class="apphub_UserReviewCardStats">`

	revs := parseSteamCommunityReviewsHTML(sample)
	if len(revs) != 1 {
		t.Fatalf("expected 1 review, got %d", len(revs))
	}
	if !revs[0].Recommended || revs[0].HoursLabel != "42.5 horas registradas" || revs[0].Content == "" {
		t.Fatalf("unexpected review: %+v", revs[0])
	}
}

func TestNormalizeReviewFilter(t *testing.T) {
	cases := map[string]string{
		"positive":   "positive",
		" POSITIVE ": "positive",
		"negative":   "negative",
		"Negative":   "negative",
		"all":        "all",
		"":           "all",
		"unknown":    "all",
	}
	for in, want := range cases {
		if got := normalizeReviewFilter(in); got != want {
			t.Fatalf("normalizeReviewFilter(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestCleanEpicImageURL(t *testing.T) {
	direct := "https://cdn1.epicgames.com/salesEvent/deathloop.jpg"
	if got := cleanEpicImageURL(direct); got != direct {
		t.Fatalf("expected direct url %q, got %q", direct, got)
	}
	wrapped := "com.epicgames.video://334991ad?cover=https%3A%2F%2Fcdn1.epicgames.com%2Fspt-assets%2Fbanner.jpg"
	want := "https://cdn1.epicgames.com/spt-assets/banner.jpg"
	if got := cleanEpicImageURL(wrapped); got != want {
		t.Fatalf("expected unwrapped %q, got %q", want, got)
	}
	if got := cleanEpicImageURL("com.epicgames.video://nocover"); got != "" {
		t.Fatalf("expected empty url, got %q", got)
	}
}
