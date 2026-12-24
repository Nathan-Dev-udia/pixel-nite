package wishlist

import (
	"path/filepath"
	"testing"

	"pixelnite/internal/deals"
)

func TestToggleAndPersistence(t *testing.T) {
	path := filepath.Join(t.TempDir(), "wishlist.json")
	store, err := NewStoreAt(path)
	if err != nil {
		t.Fatalf("NewStoreAt failed: %v", err)
	}

	res, err := store.Toggle(WishlistInput{
		Title:      "Elden Ring",
		SteamAppID: 1245620,
		CoverURL:   "https://example.com/elden.jpg",
		PriceBRL:   229.90,
		PriceLabel: "R$ 229,90",
		StoreName:  "Steam",
	})
	if err != nil {
		t.Fatalf("Toggle add failed: %v", err)
	}
	if !res.Added || len(res.Items) != 1 {
		t.Fatalf("expected added=true and 1 item, got added=%v len=%d", res.Added, len(res.Items))
	}

	reloaded, err := NewStoreAt(path)
	if err != nil {
		t.Fatalf("reload failed: %v", err)
	}
	if len(reloaded.List()) != 1 || reloaded.List()[0].Title != "Elden Ring" {
		t.Fatalf("expected persisted Elden Ring, got %+v", reloaded.List())
	}

	res2, err := reloaded.Toggle(WishlistInput{
		Title:      "elden ring",
		SteamAppID: 1245620,
	})
	if err != nil {
		t.Fatalf("Toggle remove failed: %v", err)
	}
	if res2.Added || len(res2.Items) != 0 {
		t.Fatalf("expected removed and 0 items, got added=%v len=%d", res2.Added, len(res2.Items))
	}
}

func TestPromoDetectionClearAndDeeperSale(t *testing.T) {
	path := filepath.Join(t.TempDir(), "wishlist.json")
	store, err := NewStoreAt(path)
	if err != nil {
		t.Fatalf("NewStoreAt failed: %v", err)
	}

	_, err = store.Toggle(WishlistInput{
		Title:      "Cyberpunk 2077",
		SteamAppID: 1091500,
		PriceBRL:   199.90,
		PriceLabel: "R$ 199,90",
		StoreName:  "Steam",
	})
	if err != nil {
		t.Fatalf("Toggle failed: %v", err)
	}

	// 1. Price drops to 50% off -> generates notification.
	res1, err := store.CheckPromosWith(func(appIDs []int) map[int]deals.StoreOffer {
		return map[int]deals.StoreOffer{
			1091500: {
				StoreID:          "steam",
				StoreName:        "Steam",
				PriceBRL:         99.95,
				OriginalPriceBRL: 199.90,
				DiscountPercent:  50,
				IsPromo:          true,
				PriceLabel:       "R$ 99,95",
				OriginalLabel:    "R$ 199,90",
				URL:              "https://store.steampowered.com/app/1091500/",
			},
		}
	}, nil)
	if err != nil {
		t.Fatalf("CheckPromosWith failed: %v", err)
	}
	if len(res1.Notifications) != 1 || len(res1.NewNotifications) != 1 {
		t.Fatalf("expected 1 new notification, got %d/%d", len(res1.Notifications), len(res1.NewNotifications))
	}

	// 2. Clear notifications -> acknowledged at 50% / R$ 99,95.
	if err := store.ClearNotifications(); err != nil {
		t.Fatalf("ClearNotifications failed: %v", err)
	}
	if len(store.Notifications()) != 0 {
		t.Fatalf("expected 0 notifications after clear")
	}

	// 3. Same 50% sale checked again -> should NOT re-notify.
	res2, err := store.CheckPromosWith(func(appIDs []int) map[int]deals.StoreOffer {
		return map[int]deals.StoreOffer{
			1091500: {
				StoreID:          "steam",
				StoreName:        "Steam",
				PriceBRL:         99.95,
				OriginalPriceBRL: 199.90,
				DiscountPercent:  50,
				IsPromo:          true,
				PriceLabel:       "R$ 99,95",
				OriginalLabel:    "R$ 199,90",
				URL:              "https://store.steampowered.com/app/1091500/",
			},
		}
	}, nil)
	if err != nil {
		t.Fatalf("CheckPromosWith 2 failed: %v", err)
	}
	if len(res2.Notifications) != 0 {
		t.Fatalf("expected 0 notifications for already acknowledged sale, got %d", len(res2.Notifications))
	}

	// 4. Deeper sale (65% off) -> SHOULD notify again!
	res3, err := store.CheckPromosWith(func(appIDs []int) map[int]deals.StoreOffer {
		return map[int]deals.StoreOffer{
			1091500: {
				StoreID:          "steam",
				StoreName:        "Steam",
				PriceBRL:         69.96,
				OriginalPriceBRL: 199.90,
				DiscountPercent:  65,
				IsPromo:          true,
				PriceLabel:       "R$ 69,96",
				OriginalLabel:    "R$ 199,90",
				URL:              "https://store.steampowered.com/app/1091500/",
			},
		}
	}, nil)
	if err != nil {
		t.Fatalf("CheckPromosWith 3 failed: %v", err)
	}
	if len(res3.Notifications) != 1 || res3.Notifications[0].DiscountPercent != 65 {
		t.Fatalf("expected 1 notification for 65%% deeper sale, got %+v", res3.Notifications)
	}

	// 5. Sale ends -> clears stale notification and resets acknowledgement.
	res4, err := store.CheckPromosWith(func(appIDs []int) map[int]deals.StoreOffer {
		return map[int]deals.StoreOffer{
			1091500: {
				StoreID:          "steam",
				StoreName:        "Steam",
				PriceBRL:         199.90,
				OriginalPriceBRL: 199.90,
				DiscountPercent:  0,
				IsPromo:          false,
				PriceLabel:       "R$ 199,90",
				OriginalLabel:    "R$ 199,90",
				URL:              "https://store.steampowered.com/app/1091500/",
			},
		}
	}, nil)
	if err != nil {
		t.Fatalf("CheckPromosWith 4 failed: %v", err)
	}
	if len(res4.Notifications) != 0 {
		t.Fatalf("expected 0 notifications after sale ended, got %d", len(res4.Notifications))
	}
}
