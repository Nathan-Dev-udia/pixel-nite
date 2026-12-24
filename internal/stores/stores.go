package stores

import (
	"errors"
	"sort"
	"strings"
	"sync"
)

// NormalizeTitle strips punctuation and spaces for duplicate matching across stores.
func NormalizeTitle(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func markAlreadyAdded(games []StoreGame, existingTitles map[string]bool, existingExecs map[string]bool) []StoreGame {
	for i := range games {
		norm := NormalizeTitle(games[i].Title)
		execLower := strings.ToLower(strings.TrimSpace(games[i].ExecutablePath))
		uriLower := strings.ToLower(strings.TrimSpace(games[i].LaunchURI))
		if (norm != "" && existingTitles[norm]) ||
			(execLower != "" && existingExecs[execLower]) ||
			(uriLower != "" && existingExecs[uriLower]) {
			games[i].AlreadyAdded = true
		}
	}
	sort.Slice(games, func(i, j int) bool {
		return strings.ToLower(games[i].Title) < strings.ToLower(games[j].Title)
	})
	return games
}

// ListStores returns overview metadata and installed game counts for all supported non-Steam stores.
func ListStores(existingTitles map[string]bool, existingExecs map[string]bool) []StoreInfo {
	var (
		epicGames, gogGames, xboxGames, ubiGames, eaGames []StoreGame
		epicInst, gogInst, xboxInst, ubiInst, eaInst      bool
		wg                                                sync.WaitGroup
	)
	wg.Add(5)
	go func() { defer wg.Done(); epicGames, epicInst = ScanEpicGames() }()
	go func() { defer wg.Done(); gogGames, gogInst = ScanGOGGames() }()
	go func() { defer wg.Done(); xboxGames, xboxInst = ScanXboxGames() }()
	go func() { defer wg.Done(); ubiGames, ubiInst = ScanUbisoftGames() }()
	go func() { defer wg.Done(); eaGames, eaInst = ScanEAGames() }()
	wg.Wait()

	return []StoreInfo{
		{
			ID:            "epic",
			Name:          "Epic Games",
			Installed:     epicInst,
			DetectedCount: len(markAlreadyAdded(epicGames, existingTitles, existingExecs)),
			Description:   "Importar jogos instalados pelo Epic Games Launcher",
		},
		{
			ID:            "gog",
			Name:          "GOG Galaxy",
			Installed:     gogInst,
			DetectedCount: len(markAlreadyAdded(gogGames, existingTitles, existingExecs)),
			Description:   "Importar jogos DRM-free instalados via GOG",
		},
		{
			ID:            "xbox",
			Name:          "Xbox / Game Pass",
			Installed:     xboxInst,
			DetectedCount: len(markAlreadyAdded(xboxGames, existingTitles, existingExecs)),
			Description:   "Importar jogos instalados da pasta XboxGames",
		},
		{
			ID:            "ubisoft",
			Name:          "Ubisoft Connect",
			Installed:     ubiInst,
			DetectedCount: len(markAlreadyAdded(ubiGames, existingTitles, existingExecs)),
			Description:   "Importar jogos instalados via Ubisoft Connect",
		},
		{
			ID:            "ea",
			Name:          "EA App",
			Installed:     eaInst,
			DetectedCount: len(markAlreadyAdded(eaGames, existingTitles, existingExecs)),
			Description:   "Importar jogos Electronic Arts instalados no PC",
		},
	}
}

// ScanStore scans a single storefront by ID and marks games already present in the library.
func ScanStore(storeID string, existingTitles map[string]bool, existingExecs map[string]bool) ([]StoreGame, error) {
	var games []StoreGame
	switch strings.ToLower(strings.TrimSpace(storeID)) {
	case "epic":
		games, _ = ScanEpicGames()
	case "gog":
		games, _ = ScanGOGGames()
	case "xbox":
		games, _ = ScanXboxGames()
	case "ubisoft":
		games, _ = ScanUbisoftGames()
	case "ea":
		games, _ = ScanEAGames()
	default:
		return nil, errors.New("loja não suportada: " + storeID)
	}
	return markAlreadyAdded(games, existingTitles, existingExecs), nil
}
