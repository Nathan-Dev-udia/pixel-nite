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
