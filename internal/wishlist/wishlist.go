package wishlist

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"pixelnite/internal/deals"
)

var nonAlphaNumRe = regexp.MustCompile(`[^a-z0-9]+`)

func normalizeKey(s string) string {
	return nonAlphaNumRe.ReplaceAllString(strings.ToLower(strings.TrimSpace(s)), "")
}

func steamHeroURL(appID int) string {
	if appID <= 0 {
		return ""
	}
	return fmt.Sprintf("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/%d/library_hero.jpg", appID)
}

// WishlistItem stores a wishlisted game and its latest tracked price/promo snapshot.
type WishlistItem struct {
	ID                   string  `json:"id"`
	Title                string  `json:"title"`
	CoverURL             string  `json:"coverUrl"`
	HeroURL              string  `json:"heroUrl"`
	SteamAppID           int     `json:"steamAppId"`
	AddedAt              string  `json:"addedAt"`
	PriceBRL             float64 `json:"priceBrl"`
	OriginalPriceBRL     float64 `json:"originalPriceBrl"`
	DiscountPercent      int     `json:"discountPercent"`
	IsPromo              bool    `json:"isPromo"`
	PriceLabel           string  `json:"priceLabel"`
	OriginalLabel        string  `json:"originalLabel"`
	StoreName            string  `json:"storeName"`
	OfferURL             string  `json:"offerUrl"`
	LastCheckedAt        string  `json:"lastCheckedAt"`
	AcknowledgedDiscount int     `json:"acknowledgedDiscount"`
	AcknowledgedPriceBRL float64 `json:"acknowledgedPriceBrl"`
}

// WishlistInput represents the game data sent from the UI when toggling a wishlist item.
type WishlistInput struct {
	ID               string  `json:"id"`
	Title            string  `json:"title"`
	CoverURL         string  `json:"coverUrl"`
	HeroURL          string  `json:"heroUrl"`
	SteamAppID       int     `json:"steamAppId"`
	PriceBRL         float64 `json:"priceBrl"`
	OriginalPriceBRL float64 `json:"originalPriceBrl"`
	DiscountPercent  int     `json:"discountPercent"`
	IsPromo          bool    `json:"isPromo"`
	PriceLabel       string  `json:"priceLabel"`
	OriginalLabel    string  `json:"originalLabel"`
	StoreName        string  `json:"storeName"`
	OfferURL         string  `json:"offerUrl"`
}

// PromoNotification represents a wishlist promotion alert shown in the Notification Center.
type PromoNotification struct {
	ID              string `json:"id"`
	WishlistID      string `json:"wishlistId"`
	Title           string `json:"title"`
	CoverURL        string `json:"coverUrl"`
	StoreName       string `json:"storeName"`
	PriceLabel      string `json:"priceLabel"`
	OriginalLabel   string `json:"originalLabel"`
	DiscountPercent int    `json:"discountPercent"`
	OfferURL        string `json:"offerUrl"`
	SteamAppID      int    `json:"steamAppId"`
	CreatedAt       string `json:"createdAt"`
}

// ToggleResult is returned after adding or removing a game from the wishlist.
type ToggleResult struct {
	Added bool           `json:"added"`
	Item  WishlistItem   `json:"item"`
	Items []WishlistItem `json:"items"`
}

// PromoCheckResult is returned after checking current prices for wishlisted items.
type PromoCheckResult struct {
	Items            []WishlistItem      `json:"items"`
	Notifications    []PromoNotification `json:"notifications"`
	NewNotifications []PromoNotification `json:"newNotifications"`
}

type persistedData struct {
	Items         []WishlistItem      `json:"items"`
	Notifications []PromoNotification `json:"notifications"`
}

// Store persists the wishlist and promo notifications to disk.
type Store struct {
	mu            sync.RWMutex
	path          string
	items         []WishlistItem
	notifications []PromoNotification
}

// NewStore opens or creates %APPDATA%\pixelnite\wishlist.json.
func NewStore() (*Store, error) {
	cfgDir, err := os.UserConfigDir()
	if err != nil {
		return nil, err
	}
	dir := filepath.Join(cfgDir, "pixelnite")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	return NewStoreAt(filepath.Join(dir, "wishlist.json"))
}

// NewStoreAt opens or creates a wishlist store at a specific path.
func NewStoreAt(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	s := &Store{
		path:          path,
		items:         []WishlistItem{},
		notifications: []PromoNotification{},
	}
	data, err := os.ReadFile(path)
	if err == nil && len(strings.TrimSpace(string(data))) > 0 {
		var p persistedData
		if uErr := json.Unmarshal(data, &p); uErr == nil {
			if p.Items != nil {
				s.items = p.Items
			}
			if p.Notifications != nil {
				s.notifications = p.Notifications
			}
		}
	}
	return s, nil
}

func (s *Store) saveLocked() error {
	payload := persistedData{
		Items:         s.items,
		Notifications: s.notifications,
	}
	if payload.Items == nil {
		payload.Items = []WishlistItem{}
	}
	if payload.Notifications == nil {
		payload.Notifications = []PromoNotification{}
	}
	data, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

func (s *Store) sortedItemsLocked() []WishlistItem {
	out := make([]WishlistItem, len(s.items))
	copy(out, s.items)
	sort.SliceStable(out, func(i, j int) bool {
		return out[i].AddedAt > out[j].AddedAt
	})
	return out
}

func (s *Store) sortedNotificationsLocked() []PromoNotification {
	out := make([]PromoNotification, len(s.notifications))
	copy(out, s.notifications)
	sort.SliceStable(out, func(i, j int) bool {
		return out[i].CreatedAt > out[j].CreatedAt
	})
	return out
}

// List returns all wishlisted games, newest added first.
func (s *Store) List() []WishlistItem {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.sortedItemsLocked()
}

// Notifications returns all active wishlist promotion notifications, newest first.
func (s *Store) Notifications() []PromoNotification {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.sortedNotificationsLocked()
}

func (s *Store) findIndexLocked(id string, steamAppID int, title string) int {
	normTitle := normalizeKey(title)
	for i, it := range s.items {
		if id != "" && it.ID == id {
			return i
		}
		if steamAppID > 0 && it.SteamAppID == steamAppID {
			return i
		}
		if normTitle != "" && normalizeKey(it.Title) == normTitle {
			return i
		}
	}
	return -1
}

// Toggle adds the game to the wishlist if absent, or removes it if already present.
func (s *Store) Toggle(in WishlistInput) (ToggleResult, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return ToggleResult{}, fmt.Errorf("título do jogo inválido")
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	idx := s.findIndexLocked(strings.TrimSpace(in.ID), in.SteamAppID, title)
	if idx >= 0 {
		removed := s.items[idx]
		s.items = append(s.items[:idx], s.items[idx+1:]...)
		filteredNotifs := s.notifications[:0]
		for _, n := range s.notifications {
			if n.WishlistID != removed.ID {
				filteredNotifs = append(filteredNotifs, n)
			}
		}
		s.notifications = filteredNotifs
		if err := s.saveLocked(); err != nil {
			return ToggleResult{}, err
		}
		return ToggleResult{
			Added: false,
			Item:  removed,
			Items: s.sortedItemsLocked(),
		}, nil
	}

	id := strings.TrimSpace(in.ID)
	if id == "" {
		if in.SteamAppID > 0 {
			id = fmt.Sprintf("steam-%d", in.SteamAppID)
		} else {
			id = "wl-" + normalizeKey(title)
		}
	}
	hero := strings.TrimSpace(in.HeroURL)
	if hero == "" && in.SteamAppID > 0 {
		hero = steamHeroURL(in.SteamAppID)
	}
	if hero == "" {
		hero = strings.TrimSpace(in.CoverURL)
	}

	now := time.Now().UTC().Format(time.RFC3339)
	item := WishlistItem{
		ID:               id,
		Title:            title,
		CoverURL:         strings.TrimSpace(in.CoverURL),
		HeroURL:          hero,
		SteamAppID:       in.SteamAppID,
		AddedAt:          now,
		PriceBRL:         in.PriceBRL,
		OriginalPriceBRL: in.OriginalPriceBRL,
		DiscountPercent:  in.DiscountPercent,
		IsPromo:          in.IsPromo || in.DiscountPercent > 0,
		PriceLabel:       strings.TrimSpace(in.PriceLabel),
		OriginalLabel:    strings.TrimSpace(in.OriginalLabel),
		StoreName:        strings.TrimSpace(in.StoreName),
		OfferURL:         strings.TrimSpace(in.OfferURL),
		LastCheckedAt:    now,
	}
	// If already discounted when added, acknowledge this initial discount so we only toast on future/deeper sales.
	if item.DiscountPercent > 0 {
		item.AcknowledgedDiscount = item.DiscountPercent
		item.AcknowledgedPriceBRL = item.PriceBRL
	}

	s.items = append(s.items, item)
	if err := s.saveLocked(); err != nil {
		return ToggleResult{}, err
	}
	return ToggleResult{
		Added: true,
		Item:  item,
		Items: s.sortedItemsLocked(),
	}, nil
}

// Remove deletes an item from the wishlist by ID along with its promo notifications.
func (s *Store) Remove(id string) ([]WishlistItem, error) {
	target := strings.TrimSpace(id)
	s.mu.Lock()
	defer s.mu.Unlock()

	filtered := make([]WishlistItem, 0, len(s.items))
	for _, it := range s.items {
		if it.ID != target {
			filtered = append(filtered, it)
		}
	}
	s.items = filtered

	filteredNotifs := make([]PromoNotification, 0, len(s.notifications))
	for _, n := range s.notifications {
		if n.WishlistID != target {
			filteredNotifs = append(filteredNotifs, n)
		}
	}
	s.notifications = filteredNotifs

	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	return s.sortedItemsLocked(), nil
}

// ClearNotifications clears all promo notifications and marks current discounts as acknowledged
// so they do not immediately re-notify on the next poll.
func (s *Store) ClearNotifications() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.notifications = []PromoNotification{}
	for i := range s.items {
		if s.items[i].DiscountPercent > 0 {
			s.items[i].AcknowledgedDiscount = s.items[i].DiscountPercent
			s.items[i].AcknowledgedPriceBRL = s.items[i].PriceBRL
		}
	}
	return s.saveLocked()
}

// CheckPromos refreshes prices for all wishlisted items using live Steam BR and multi-store lookups.
func (s *Store) CheckPromos() (PromoCheckResult, error) {
	return s.CheckPromosWith(deals.FetchSteamPricesBR, deals.SearchDeals)
}

// CheckPromosWith refreshes prices using injectable lookup functions (useful for deterministic testing).
func (s *Store) CheckPromosWith(
	steamLookup func(appIDs []int) map[int]deals.StoreOffer,
	searchLookup func(query string) ([]deals.GameDealGroup, error),
) (PromoCheckResult, error) {
	s.mu.RLock()
	snapshot := make([]WishlistItem, len(s.items))
	copy(snapshot, s.items)
	s.mu.RUnlock()

	if len(snapshot) == 0 {
		return PromoCheckResult{
			Items:            []WishlistItem{},
			Notifications:    s.Notifications(),
			NewNotifications: []PromoNotification{},
		}, nil
	}

	appIDs := make([]int, 0, len(snapshot))
	for _, it := range snapshot {
		if it.SteamAppID > 0 {
			appIDs = append(appIDs, it.SteamAppID)
		}
	}
	steamOffers := map[int]deals.StoreOffer{}
	if len(appIDs) > 0 && steamLookup != nil {
		steamOffers = steamLookup(appIDs)
	}

	type offerUpdate struct {
		itemID           string
		found            bool
		priceBRL         float64
		originalPriceBRL float64
		discountPercent  int
		priceLabel       string
		originalLabel    string
		storeName        string
		offerURL         string
		coverURL         string
		heroURL          string
	}

	updates := make([]offerUpdate, len(snapshot))
	sem := make(chan struct{}, 3)
	var wg sync.WaitGroup

	for i, it := range snapshot {
		if it.SteamAppID > 0 {
			if off, ok := steamOffers[it.SteamAppID]; ok {
				updates[i] = offerUpdate{
					itemID:           it.ID,
					found:            true,
					priceBRL:         off.PriceBRL,
					originalPriceBRL: off.OriginalPriceBRL,
					discountPercent:  off.DiscountPercent,
					priceLabel:       off.PriceLabel,
					originalLabel:    off.OriginalLabel,
					storeName:        off.StoreName,
					offerURL:         off.URL,
				}
				continue
			}
		}

		if searchLookup == nil {
			continue
		}
		wg.Add(1)
		go func(idx int, item WishlistItem) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			groups, err := searchLookup(item.Title)
			if err != nil || len(groups) == 0 {
				return
			}
			normTarget := normalizeKey(item.Title)
			var chosen *deals.GameDealGroup
			for gi := range groups {
				g := &groups[gi]
				if item.SteamAppID > 0 && g.SteamAppID == item.SteamAppID {
					chosen = g
					break
				}
				if normalizeKey(g.Title) == normTarget {
					chosen = g
					break
				}
			}
			if chosen == nil {
				chosen = &groups[0]
			}
			if len(chosen.Offers) == 0 {
				return
			}
			best := chosen.Offers[0]
			updates[idx] = offerUpdate{
				itemID:           item.ID,
				found:            true,
				priceBRL:         best.PriceBRL,
				originalPriceBRL: best.OriginalPriceBRL,
				discountPercent:  best.DiscountPercent,
				priceLabel:       best.PriceLabel,
				originalLabel:    best.OriginalLabel,
				storeName:        best.StoreName,
				offerURL:         best.URL,
				coverURL:         chosen.CoverURL,
				heroURL:          chosen.HeroURL,
			}
		}(i, it)
	}
	wg.Wait()

	now := time.Now().UTC().Format(time.RFC3339)
	newNotifs := []PromoNotification{}

	s.mu.Lock()
	defer s.mu.Unlock()

	updateByID := make(map[string]offerUpdate, len(updates))
	for _, u := range updates {
		if u.found && u.itemID != "" {
			updateByID[u.itemID] = u
		}
	}

	dirty := false
	for i := range s.items {
		u, ok := updateByID[s.items[i].ID]
		if !ok {
			continue
		}
		dirty = true
		it := &s.items[i]
		it.PriceBRL = u.priceBRL
		it.OriginalPriceBRL = u.originalPriceBRL
		it.DiscountPercent = u.discountPercent
		it.IsPromo = u.discountPercent > 0
		if u.priceLabel != "" {
			it.PriceLabel = u.priceLabel
		}
		if u.originalLabel != "" {
			it.OriginalLabel = u.originalLabel
		}
		if u.storeName != "" {
			it.StoreName = u.storeName
		}
		if u.offerURL != "" {
			it.OfferURL = u.offerURL
		}
		if it.CoverURL == "" && u.coverURL != "" {
			it.CoverURL = u.coverURL
		}
		if it.HeroURL == "" && u.heroURL != "" {
			it.HeroURL = u.heroURL
		}
		it.LastCheckedAt = now

		if it.DiscountPercent <= 0 {
			it.AcknowledgedDiscount = 0
			it.AcknowledgedPriceBRL = 0
			kept := make([]PromoNotification, 0, len(s.notifications))
			for _, n := range s.notifications {
				if n.WishlistID != it.ID {
					kept = append(kept, n)
				}
			}
			s.notifications = kept
			continue
		}

		isNewOrBetter := it.AcknowledgedDiscount == 0 ||
			it.DiscountPercent > it.AcknowledgedDiscount ||
			(it.AcknowledgedPriceBRL > 0 && it.PriceBRL < it.AcknowledgedPriceBRL-0.01)

		if !isNewOrBetter {
			continue
		}

		// Avoid duplicating an identical active notification.
		alreadyExists := false
		for ni := range s.notifications {
			if s.notifications[ni].WishlistID == it.ID {
				if s.notifications[ni].DiscountPercent == it.DiscountPercent && s.notifications[ni].PriceLabel == it.PriceLabel {
					alreadyExists = true
				} else {
					s.notifications[ni].DiscountPercent = it.DiscountPercent
					s.notifications[ni].PriceLabel = it.PriceLabel
					s.notifications[ni].OriginalLabel = it.OriginalLabel
					s.notifications[ni].StoreName = it.StoreName
					s.notifications[ni].OfferURL = it.OfferURL
					s.notifications[ni].CreatedAt = now
					newNotifs = append(newNotifs, s.notifications[ni])
					alreadyExists = true
				}
				break
			}
		}
		if !alreadyExists {
			n := PromoNotification{
				ID:              fmt.Sprintf("promo-%s-%d", it.ID, time.Now().UnixNano()),
				WishlistID:      it.ID,
				Title:           it.Title,
				CoverURL:        it.CoverURL,
				StoreName:       it.StoreName,
				PriceLabel:      it.PriceLabel,
				OriginalLabel:   it.OriginalLabel,
				DiscountPercent: it.DiscountPercent,
				OfferURL:        it.OfferURL,
				SteamAppID:      it.SteamAppID,
				CreatedAt:       now,
			}
			s.notifications = append(s.notifications, n)
			newNotifs = append(newNotifs, n)
		}
	}

	if dirty {
		if err := s.saveLocked(); err != nil {
			return PromoCheckResult{}, err
		}
	}

	return PromoCheckResult{
		Items:            s.sortedItemsLocked(),
		Notifications:    s.sortedNotificationsLocked(),
		NewNotifications: newNotifs,
	}, nil
}
