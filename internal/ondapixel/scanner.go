package ondapixel

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"net/http"
	"net/url"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
)

const minMovieFileSize = int64(50 * 1024 * 1024) // 50 MB

var (
	tmdbClient = &http.Client{Timeout: 10 * time.Second}
	scanMu     sync.Mutex

	supportedVideoExtensions = map[string]bool{
		".mp4":  true,
		".mkv":  true,
		".avi":  true,
		".mov":  true,
		".m4v":  true,
		".webm": true,
		".wmv":  true,
	}

	reSeasonEpisode = regexp.MustCompile(`(?i)[sS](\d+)[eE](\d+)`)
	reCrossEpisode  = regexp.MustCompile(`(?i)\b(\d+)x(\d+)\b`)
	reEpOnly        = regexp.MustCompile(`(?i)\b(?:ep|epis[oó]dio)[\s._-]*(\d+)\b`)
	reJunkMovie     = regexp.MustCompile(`(?i)\b(sample|tutorial|trailer|teaser)\b`)
	reTags          = regexp.MustCompile(`(?i)\b(1080p|720p|2160p|4k|bluray|web-dl|webrip|web|hdrip|camrip|x264|x265|hevc|dual|dublado|legendado|ac3|aac|dts|ddp5|bludv|starckfilmes|comandotorrents|www|com|compacto|nacional|acesse|original)\b`)
	reYear          = regexp.MustCompile(`[\(\[]?\b(19\d{2}|20\d{2})\b[\)\]]?`)

	accentReplacer = strings.NewReplacer(
		"á", "a", "à", "a", "ã", "a", "â", "a", "ä", "a", "å", "a",
		"é", "e", "è", "e", "ê", "e", "ë", "e",
		"í", "i", "ì", "i", "î", "i", "ï", "i",
		"ó", "o", "ò", "o", "õ", "o", "ô", "o", "ö", "o",
		"ú", "u", "ù", "u", "û", "u", "ü", "u",
		"ç", "c", "ñ", "n", "ý", "y", "ÿ", "y",
	)
)

type tmdbMovieCandidate struct {
	ID            int     `json:"id"`
	Title         string  `json:"title"`
	OriginalTitle string  `json:"original_title"`
	ReleaseDate   string  `json:"release_date"`
	PosterPath    string  `json:"poster_path"`
	Overview      string  `json:"overview"`
	Popularity    float64 `json:"popularity"`
	VoteCount     int     `json:"vote_count"`
}

type tmdbSeriesCandidate struct {
	ID           int     `json:"id"`
	Name         string  `json:"name"`
	OriginalName string  `json:"original_name"`
	FirstAirDate string  `json:"first_air_date"`
	Popularity   float64 `json:"popularity"`
	VoteCount    int     `json:"vote_count"`
}

func normalizeTitle(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = accentReplacer.Replace(s)

	var b strings.Builder
	b.Grow(len(s))
	lastSpace := true
	for _, r := range s {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
			lastSpace = false
		} else if !lastSpace {
			b.WriteByte(' ')
			lastSpace = true
		}
	}
	return strings.TrimSpace(b.String())
}

func stripLeadingArticle(norm string) string {
	for _, prefix := range []string{"o ", "a ", "os ", "as ", "the "} {
		if strings.HasPrefix(norm, prefix) {
			return strings.TrimSpace(strings.TrimPrefix(norm, prefix))
		}
	}
	return norm
}

func parseYearInt(dateOrYear string) int {
	if len(dateOrYear) < 4 {
		return 0
	}
	y, err := strconv.Atoi(dateOrYear[:4])
	if err != nil {
		return 0
	}
	return y
}

func isJunkMovieFile(filename string, fileSize int64) bool {
	if reJunkMovie.MatchString(filename) {
		return true
	}
	if fileSize > 0 && fileSize < minMovieFileSize {
		return true
	}
	return false
}

func scoreTitleMatch(candidateTitle, queryTitle string) float64 {
	if candidateTitle == "" || queryTitle == "" {
		return 0
	}
	if candidateTitle == queryTitle {
		return 100
	}
	candNoArt := stripLeadingArticle(candidateTitle)
	queryNoArt := stripLeadingArticle(queryTitle)
	if candNoArt != "" && candNoArt == queryNoArt {
		return 85
	}
	if strings.HasPrefix(candidateTitle, queryTitle+" ") || strings.HasPrefix(candNoArt, queryNoArt+" ") {
		return 40
	}
	if strings.Contains(candidateTitle, queryTitle) || strings.Contains(candNoArt, queryNoArt) {
		return 15
	}
	return 0
}

func pickBestMovieMatch(results []tmdbMovieCandidate, queryTitle, altTitle, targetYear string) (tmdbMovieCandidate, bool) {
	if len(results) == 0 {
		return tmdbMovieCandidate{}, false
	}
	normQueries := []string{}
	if n := normalizeTitle(queryTitle); n != "" {
		normQueries = append(normQueries, n)
	}
	if n := normalizeTitle(altTitle); n != "" && (len(normQueries) == 0 || n != normQueries[0]) {
		normQueries = append(normQueries, n)
	}
	tYear := parseYearInt(targetYear)

	bestIdx := 0
	bestScore := math.Inf(-1)
	for i, c := range results {
		normTitle := normalizeTitle(c.Title)
		normOrig := normalizeTitle(c.OriginalTitle)

		titleScore := 0.0
		for _, nq := range normQueries {
			if sc := scoreTitleMatch(normTitle, nq); sc > titleScore {
				titleScore = sc
			}
			if sc := scoreTitleMatch(normOrig, nq); sc > titleScore {
				titleScore = sc
			}
		}

		yearScore := 0.0
		if tYear > 0 {
			cYear := parseYearInt(c.ReleaseDate)
			if cYear > 0 {
				diff := cYear - tYear
				if diff < 0 {
					diff = -diff
				}
				switch {
				case diff == 0:
					yearScore = 60
				case diff == 1:
					yearScore = 40
				case diff == 2:
					yearScore = 10
				default:
					yearScore = -50
				}
			}
		}

		popScore := math.Log10(float64(c.VoteCount+1))*12 + math.Min(c.Popularity, 30)*0.3
		total := titleScore + yearScore + popScore
		if total > bestScore {
			bestScore = total
			bestIdx = i
		}
	}
	return results[bestIdx], true
}

func pickBestSeriesMatch(results []tmdbSeriesCandidate, primaryTitle, altTitle, targetYear string) (tmdbSeriesCandidate, bool) {
	if len(results) == 0 {
		return tmdbSeriesCandidate{}, false
	}
	normQueries := []string{}
	if n := normalizeTitle(primaryTitle); n != "" {
		normQueries = append(normQueries, n)
	}
	if n := normalizeTitle(altTitle); n != "" && (len(normQueries) == 0 || n != normQueries[0]) {
		normQueries = append(normQueries, n)
	}
	tYear := parseYearInt(targetYear)

	bestIdx := 0
	bestScore := math.Inf(-1)
	for i, c := range results {
		normName := normalizeTitle(c.Name)
		normOrig := normalizeTitle(c.OriginalName)

		titleScore := 0.0
		for _, nq := range normQueries {
			if sc := scoreTitleMatch(normName, nq); sc > titleScore {
				titleScore = sc
			}
			if sc := scoreTitleMatch(normOrig, nq); sc > titleScore {
				titleScore = sc
			}
		}

		yearScore := 0.0
		if tYear > 0 {
			cYear := parseYearInt(c.FirstAirDate)
			if cYear > 0 {
				diff := cYear - tYear
				if diff < 0 {
					diff = -diff
				}
				switch {
				case diff == 0:
					yearScore = 60
				case diff == 1:
					yearScore = 40
				case diff == 2:
					yearScore = 10
				default:
					yearScore = -50
				}
			}
		}

		popScore := math.Log10(float64(c.VoteCount+1))*12 + math.Min(c.Popularity, 30)*0.3
		total := titleScore + yearScore + popScore
		if total > bestScore {
			bestScore = total
			bestIdx = i
		}
	}
	return results[bestIdx], true
}

func parseEpisodeInfo(filename string) (int, int) {
	if matches := reSeasonEpisode.FindStringSubmatch(filename); len(matches) == 3 {
		season, _ := strconv.Atoi(matches[1])
		episode, _ := strconv.Atoi(matches[2])
		return season, episode
	}
	if matches := reCrossEpisode.FindStringSubmatch(filename); len(matches) == 3 {
		season, _ := strconv.Atoi(matches[1])
		episode, _ := strconv.Atoi(matches[2])
		return season, episode
	}
	if matches := reEpOnly.FindStringSubmatch(filename); len(matches) == 2 {
		episode, _ := strconv.Atoi(matches[1])
		return 1, episode
	}
	return 1, 1
}

func cleanMovieTitle(rawName string) (string, string) {
	name := strings.ReplaceAll(rawName, ".", " ")
	name = strings.ReplaceAll(name, "_", " ")
	parts := reTags.Split(name, 2)
	cleanName := parts[0]

	yearMatch := reYear.FindStringSubmatch(cleanName)
	year := ""
	if len(yearMatch) > 1 {
		year = yearMatch[1]
	}

	cleanName = reYear.ReplaceAllString(cleanName, "")
	cleanName = strings.TrimSpace(cleanName)
	cleanName = strings.Trim(cleanName, " -_()[]")
	return cleanName, year
}

func extractMovieSearchTerms(filePath string, rootFolders []string) (searchName, altName, year string) {
	base := filepath.Base(filePath)
	rawName := strings.TrimSuffix(base, filepath.Ext(base))
	searchName, year = cleanMovieTitle(rawName)

	dirClean := filepath.Clean(filepath.Dir(filePath))
	isRoot := false
	for _, rf := range rootFolders {
		if filepath.Clean(rf) == dirClean {
			isRoot = true
			break
		}
	}
	if !isRoot && dirClean != "." && dirClean != string(filepath.Separator) {
		parentName := filepath.Base(dirClean)
		altClean, altYear := cleanMovieTitle(parentName)
		altName = altClean
		if year == "" && altYear != "" {
			year = altYear
		}
	}
	return searchName, altName, year
}

func extractSeriesTitleFromFilename(filename string) string {
	base := strings.TrimSuffix(filename, filepath.Ext(filename))
	for _, re := range []*regexp.Regexp{reSeasonEpisode, reCrossEpisode, reEpOnly} {
		if loc := re.FindStringIndex(base); loc != nil && loc[0] > 0 {
			base = base[:loc[0]]
			break
		}
	}
	cleaned, _ := cleanMovieTitle(base)
	return cleaned
}

func extractSeriesSearchTerms(rootFolder, filePath string) (groupKey, folderName, fileName, year string) {
	fileName = extractSeriesTitleFromFilename(filepath.Base(filePath))
	rel, err := filepath.Rel(rootFolder, filePath)
	if err == nil {
		parts := strings.Split(filepath.ToSlash(rel), "/")
		if len(parts) >= 2 && parts[0] != "" && parts[0] != "." && parts[0] != ".." {
			groupKey = strings.ToLower(parts[0])
			folderName, year = cleanMovieTitle(parts[0])
			return groupKey, folderName, fileName, year
		}
	}
	groupKey = strings.ToLower(fileName)
	folderName = fileName
	return groupKey, folderName, fileName, year
}

func doTMDBGet(targetURL string, out interface{}) error {
	resp, err := tmdbClient.Get(targetURL)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("TMDB retornou status %d", resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

func searchTMDBMoviesRaw(apiKey, query, year string) ([]tmdbMovieCandidate, error) {
	searchURL := fmt.Sprintf("https://api.themoviedb.org/3/search/movie?api_key=%s&query=%s&language=pt-BR", apiKey, url.QueryEscape(query))
	if year != "" {
		searchURL += "&year=" + url.QueryEscape(year)
	}
	var res struct {
		Results []tmdbMovieCandidate `json:"results"`
	}
	if err := doTMDBGet(searchURL, &res); err != nil {
		return nil, err
	}
	if len(res.Results) == 0 && year != "" {
		fallbackURL := fmt.Sprintf("https://api.themoviedb.org/3/search/movie?api_key=%s&query=%s&language=pt-BR", apiKey, url.QueryEscape(query))
		if err := doTMDBGet(fallbackURL, &res); err != nil {
			return nil, err
		}
	}
	return res.Results, nil
}

func fetchMovieDetailsByTMDBID(apiKey string, movieID int) (string, string, string, float64, string, string, int64, int64, string, error) {
	if apiKey == "" {
		return "", "", "", 0, "", "", 0, 0, "", errors.New("TMDB_API_KEY não configurada")
	}
	detailsURL := fmt.Sprintf("https://api.themoviedb.org/3/movie/%d?api_key=%s&append_to_response=credits&language=pt-BR", movieID, apiKey)
	var d struct {
		Title       string  `json:"title"`
		Overview    string  `json:"overview"`
		PosterPath  string  `json:"poster_path"`
		VoteAverage float64 `json:"vote_average"`
		ReleaseDate string  `json:"release_date"`
		Budget      int64   `json:"budget"`
		Revenue     int64   `json:"revenue"`
		Genres      []struct {
			Name string `json:"name"`
		} `json:"genres"`
		Credits struct {
			Cast []struct {
				Name      string `json:"name"`
				Character string `json:"character"`
				Profile   string `json:"profile_path"`
			} `json:"cast"`
			Crew []struct {
				Name string `json:"name"`
				Job  string `json:"job"`
			} `json:"crew"`
		} `json:"credits"`
	}
	if err := doTMDBGet(detailsURL, &d); err != nil {
		return "", "", "", 0, "", "", 0, 0, "", err
	}

	genres := make([]string, 0, len(d.Genres))
	for _, g := range d.Genres {
		genres = append(genres, g.Name)
	}
	director := ""
	var writers []string
	for _, crew := range d.Credits.Crew {
		if crew.Job == "Director" {
			director = crew.Name
		}
		if crew.Job == "Screenplay" || crew.Job == "Writer" {
			writers = append(writers, crew.Name)
		}
	}
	limit := len(d.Credits.Cast)
	if limit > 8 {
		limit = 8
	}
	actors := make([]ActorData, 0, limit)
	for i := 0; i < limit; i++ {
		c := d.Credits.Cast[i]
		profile := ""
		if c.Profile != "" {
			profile = "https://image.tmdb.org/t/p/w185" + c.Profile
		}
		actors = append(actors, ActorData{Name: c.Name, Character: c.Character, Profile: profile})
	}
	castJSON, _ := json.Marshal(CastData{
		Actors:     actors,
		Director:   director,
		Screenplay: strings.Join(writers, ", "),
	})
	posterURL := ""
	if d.PosterPath != "" {
		posterURL = "https://image.tmdb.org/t/p/w500" + d.PosterPath
	}
	return d.Title, d.Overview, posterURL, d.VoteAverage, strings.Join(genres, ", "), d.ReleaseDate, d.Budget, d.Revenue, string(castJSON), nil
}

func searchMovieInfo(apiKey, title, altTitle, year string) (string, string, string, float64, string, string, int64, int64, string, error) {
	if apiKey == "" {
		return "", "", "", 0, "", "", 0, 0, "", errors.New("TMDB_API_KEY não configurada")
	}
	seen := make(map[int]bool)
	var merged []tmdbMovieCandidate
	addUnique := func(list []tmdbMovieCandidate) {
		for _, c := range list {
			if !seen[c.ID] {
				seen[c.ID] = true
				merged = append(merged, c)
			}
		}
	}
	if title != "" {
		if res, err := searchTMDBMoviesRaw(apiKey, title, year); err == nil {
			addUnique(res)
		}
	}
	if altTitle != "" && normalizeTitle(altTitle) != normalizeTitle(title) {
		if res, err := searchTMDBMoviesRaw(apiKey, altTitle, year); err == nil {
			addUnique(res)
		}
	}
	best, ok := pickBestMovieMatch(merged, title, altTitle, year)
	if !ok {
		return "", "", "", 0, "", "", 0, 0, "", errors.New("filme não encontrado")
	}
	return fetchMovieDetailsByTMDBID(apiKey, best.ID)
}

func searchTMDBSeriesRaw(apiKey, query, year string) ([]tmdbSeriesCandidate, error) {
	searchURL := fmt.Sprintf("https://api.themoviedb.org/3/search/tv?api_key=%s&query=%s&language=pt-BR", apiKey, url.QueryEscape(query))
	if year != "" {
		searchURL += "&first_air_date_year=" + url.QueryEscape(year)
	}
	var res struct {
		Results []tmdbSeriesCandidate `json:"results"`
	}
	if err := doTMDBGet(searchURL, &res); err != nil {
		return nil, err
	}
	if len(res.Results) == 0 && year != "" {
		fallbackURL := fmt.Sprintf("https://api.themoviedb.org/3/search/tv?api_key=%s&query=%s&language=pt-BR", apiKey, url.QueryEscape(query))
		if err := doTMDBGet(fallbackURL, &res); err != nil {
			return nil, err
		}
	}
	return res.Results, nil
}

func searchSeriesInfo(apiKey, title, altTitle, year string) (int, string, string, string, string, float64, string, string, string, error) {
	if apiKey == "" {
		return 0, "", "", "", "", 0, "", "", "", errors.New("TMDB_API_KEY não configurada")
	}
	seen := make(map[int]bool)
	var merged []tmdbSeriesCandidate
	addUnique := func(list []tmdbSeriesCandidate) {
		for _, c := range list {
			if !seen[c.ID] {
				seen[c.ID] = true
				merged = append(merged, c)
			}
		}
	}
	if title != "" {
		if res, err := searchTMDBSeriesRaw(apiKey, title, year); err == nil {
			addUnique(res)
		}
	}
	if altTitle != "" && normalizeTitle(altTitle) != normalizeTitle(title) {
		if res, err := searchTMDBSeriesRaw(apiKey, altTitle, year); err == nil {
			addUnique(res)
		}
	}
	best, ok := pickBestSeriesMatch(merged, title, altTitle, year)
	if !ok {
		return 0, "", "", "", "", 0, "", "", "", errors.New("série não encontrada")
	}

	detailsURL := fmt.Sprintf("https://api.themoviedb.org/3/tv/%d?api_key=%s&append_to_response=credits&language=pt-BR", best.ID, apiKey)
	var d struct {
		Name         string  `json:"name"`
		Overview     string  `json:"overview"`
		PosterPath   string  `json:"poster_path"`
		BackdropPath string  `json:"backdrop_path"`
		VoteAverage  float64 `json:"vote_average"`
		FirstAirDate string  `json:"first_air_date"`
		Genres       []struct {
			Name string `json:"name"`
		} `json:"genres"`
		Credits struct {
			Cast []struct {
				Name      string `json:"name"`
				Character string `json:"character"`
				Profile   string `json:"profile_path"`
			} `json:"cast"`
		} `json:"credits"`
	}
	if err := doTMDBGet(detailsURL, &d); err != nil {
		return 0, "", "", "", "", 0, "", "", "", err
	}

	genres := make([]string, 0, len(d.Genres))
	for _, g := range d.Genres {
		genres = append(genres, g.Name)
	}
	limit := len(d.Credits.Cast)
	if limit > 8 {
		limit = 8
	}
	actors := make([]ActorData, 0, limit)
	for i := 0; i < limit; i++ {
		c := d.Credits.Cast[i]
		profile := ""
		if c.Profile != "" {
			profile = "https://image.tmdb.org/t/p/w185" + c.Profile
		}
		actors = append(actors, ActorData{Name: c.Name, Character: c.Character, Profile: profile})
	}
	castJSON, _ := json.Marshal(CastData{Actors: actors})
	posterURL := ""
	if d.PosterPath != "" {
		posterURL = "https://image.tmdb.org/t/p/w500" + d.PosterPath
	}
	backdropURL := ""
	if d.BackdropPath != "" {
		backdropURL = "https://image.tmdb.org/t/p/w1280" + d.BackdropPath
	}
	return best.ID, d.Name, d.Overview, posterURL, backdropURL, d.VoteAverage, strings.Join(genres, ", "), d.FirstAirDate, string(castJSON), nil
}

func searchEpisodeInfo(apiKey string, tmdbSeriesID, season, episode int) (string, string, string, error) {
	if apiKey == "" || tmdbSeriesID <= 0 {
		return "", "", "", errors.New("dados insuficientes para buscar episódio")
	}
	epURL := fmt.Sprintf("https://api.themoviedb.org/3/tv/%d/season/%d/episode/%d?api_key=%s&language=pt-BR", tmdbSeriesID, season, episode, apiKey)
	var d struct {
		Name      string `json:"name"`
		Overview  string `json:"overview"`
		StillPath string `json:"still_path"`
	}
	if err := doTMDBGet(epURL, &d); err != nil {
		return "", "", "", err
	}
	stillURL := ""
	if d.StillPath != "" {
		stillURL = "https://image.tmdb.org/t/p/w500" + d.StillPath
	}
	return d.Name, d.Overview, stillURL, nil
}

// SearchTMDBMovieCandidates searches TMDB for manual movie correction.
func (s *Store) SearchTMDBMovieCandidates(query, year string) ([]TMDBSearchResult, error) {
	apiKey, _ := s.GetTMDBApiKey()
	if apiKey == "" {
		return nil, errors.New("chave TMDB não configurada — informe em Pastas & TMDB")
	}
	query = strings.TrimSpace(query)
	if query == "" {
		return []TMDBSearchResult{}, nil
	}
	raw, err := searchTMDBMoviesRaw(apiKey, query, strings.TrimSpace(year))
	if err != nil {
		return nil, err
	}
	out := make([]TMDBSearchResult, 0, len(raw))
	for _, c := range raw {
		poster := ""
		if c.PosterPath != "" {
			poster = "https://image.tmdb.org/t/p/w185" + c.PosterPath
		}
		out = append(out, TMDBSearchResult{
			ID:            c.ID,
			Title:         c.Title,
			OriginalTitle: c.OriginalTitle,
			ReleaseDate:   c.ReleaseDate,
			PosterPath:    poster,
			Overview:      c.Overview,
		})
	}
	return out, nil
}

// UpdateMovieMetadataByTMDBID updates a movie's metadata from an explicit TMDB movie ID.
func (s *Store) UpdateMovieMetadataByTMDBID(movieID, tmdbID int) error {
	apiKey, _ := s.GetTMDBApiKey()
	title, overview, poster, rating, genres, relDate, budget, revenue, cast, err := fetchMovieDetailsByTMDBID(apiKey, tmdbID)
	if err != nil {
		return err
	}
	return s.UpdateMovieMetadata(movieID, title, overview, poster, rating, genres, relDate, budget, revenue, cast)
}

// RescanMovieMetadata re-identifies a movie using its file name and parent folder.
func (s *Store) RescanMovieMetadata(movieID int) error {
	movie, err := s.GetMovieByID(movieID)
	if err != nil {
		return err
	}
	folders, _ := s.GetFolders("movie")
	apiKey, _ := s.GetTMDBApiKey()
	searchName, altName, year := extractMovieSearchTerms(movie.FilePath, folders)
	title, overview, poster, rating, genres, relDate, budget, revenue, cast, err := searchMovieInfo(apiKey, searchName, altName, year)
	if err != nil {
		return err
	}
	return s.UpdateMovieMetadata(movieID, title, overview, poster, rating, genres, relDate, budget, revenue, cast)
}

// ScanAll scans configured movie and series folders on demand, cleans missing files,
// and enriches entries with PT-BR TMDB metadata when an API key is available.
func (s *Store) ScanAll() (bool, error) {
	if !scanMu.TryLock() {
		return false, errors.New("um escaneamento já está em andamento")
	}
	defer scanMu.Unlock()

	apiKey, _ := s.GetTMDBApiKey()

	s.mu.Lock()
	if err := s.ensureLoadedLocked(); err != nil {
		s.mu.Unlock()
		return false, err
	}
	changed := s.cleanupMissingLocked()
	movieFolders := append([]string(nil), s.data.MovieFolders...)
	seriesFolders := append([]string(nil), s.data.SeriesFolders...)
	existingMovieByPath := make(map[string]Movie, len(s.data.Movies))
	for _, m := range s.data.Movies {
		existingMovieByPath[normalizePathKey(m.FilePath)] = m
	}
	existingEpByPath := make(map[string]Episode, len(s.data.Episodes))
	for _, ep := range s.data.Episodes {
		existingEpByPath[normalizePathKey(ep.FilePath)] = ep
	}
	seriesSnapshot := append([]seriesRecord(nil), s.data.Series...)
	s.mu.Unlock()

	// 1. Scan movies (network calls run outside s.mu).
	var newMovies []Movie
	for _, folder := range movieFolders {
		_ = filepath.WalkDir(folder, func(path string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			ext := strings.ToLower(filepath.Ext(path))
			if !supportedVideoExtensions[ext] {
				return nil
			}
			info, infoErr := d.Info()
			if infoErr != nil || isJunkMovieFile(d.Name(), info.Size()) {
				return nil
			}
			key := normalizePathKey(path)
			if existing, exists := existingMovieByPath[key]; exists {
				// Backfill missing TMDB metadata (e.g., after configuring TMDB key or first offline scan).
				if apiKey != "" && (strings.TrimSpace(existing.PosterPath) == "" || strings.TrimSpace(existing.Overview) == "" || existing.Overview == "Sinopse indisponível.") {
					searchName, altName, year := extractMovieSearchTerms(path, movieFolders)
					title, overview, poster, rating, genres, relDate, budget, revenue, cast, tErr := searchMovieInfo(apiKey, searchName, altName, year)
					if tErr == nil && (poster != "" || (overview != "" && overview != "Sinopse indisponível.")) {
						s.mu.Lock()
						for i := range s.data.Movies {
							if s.data.Movies[i].ID == existing.ID {
								if strings.TrimSpace(title) != "" {
									s.data.Movies[i].Title = title
								}
								s.data.Movies[i].Overview = overview
								s.data.Movies[i].PosterPath = poster
								s.data.Movies[i].Rating = rating
								s.data.Movies[i].Genres = genres
								s.data.Movies[i].ReleaseDate = relDate
								s.data.Movies[i].Budget = budget
								s.data.Movies[i].Revenue = revenue
								s.data.Movies[i].Cast = cast
								changed = true
								break
							}
						}
						s.mu.Unlock()
					}
				}
				return nil
			}
			existingMovieByPath[key] = Movie{FilePath: path}

			searchName, altName, year := extractMovieSearchTerms(path, movieFolders)
			title, overview, poster, rating, genres, relDate, budget, revenue, cast, tErr := searchMovieInfo(apiKey, searchName, altName, year)
			if tErr != nil {
				title = searchName
				overview = "Sinopse indisponível."
				relDate = year
			}
			newMovies = append(newMovies, Movie{
				Title:       title,
				FilePath:    path,
				Overview:    overview,
				PosterPath:  poster,
				Rating:      rating,
				Genres:      genres,
				ReleaseDate: relDate,
				Budget:      budget,
				Revenue:     revenue,
				Cast:        cast,
			})
			return nil
		})
	}

	// Commit new movies right away so progress persists cleanly.
	if len(newMovies) > 0 {
		s.mu.Lock()
		for _, m := range newMovies {
			m.ID = s.data.NextMovieID
			s.data.NextMovieID++
			s.data.Movies = append(s.data.Movies, m)
		}
		changed = true
		_ = s.saveLocked()
		s.mu.Unlock()
	}

	// 2. Scan series and episodes.
	findSeriesLocked := func(title, alt string) int {
		lt := strings.ToLower(strings.TrimSpace(title))
		la := strings.ToLower(strings.TrimSpace(alt))
		for i := range s.data.Series {
			cur := strings.ToLower(strings.TrimSpace(s.data.Series[i].Title))
			if (lt != "" && cur == lt) || (la != "" && cur == la) {
				return i
			}
		}
		return -1
	}

	type cachedSeries struct {
		id     int
		tmdbID int
	}
	seriesCache := make(map[string]cachedSeries)
	seriesByID := make(map[int]seriesRecord, len(seriesSnapshot))
	for _, sr := range seriesSnapshot {
		seriesByID[sr.ID] = sr
	}

	for _, folder := range seriesFolders {
		_ = filepath.WalkDir(folder, func(path string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			ext := strings.ToLower(filepath.Ext(path))
			if !supportedVideoExtensions[ext] {
				return nil
			}
			season, episode := parseEpisodeInfo(d.Name())
			groupKey, folderName, fileTitle, year := extractSeriesSearchTerms(folder, path)
			searchName := folderName
			if searchName == "" {
				searchName = fileTitle
			}
			altName := fileTitle

			cached, ok := seriesCache[groupKey]
			if !ok {
				s.mu.Lock()
				idx := findSeriesLocked(searchName, altName)
				var existing seriesRecord
				found := idx >= 0
				if found {
					existing = s.data.Series[idx]
				}
				s.mu.Unlock()

				if !found {
					tmdbID, tmdbTitle, overview, poster, backdrop, rating, genres, relDate, cast, tErr := searchSeriesInfo(apiKey, searchName, altName, year)
					if tErr != nil {
						tmdbTitle = searchName
						if tmdbTitle == "" {
							tmdbTitle = altName
						}
						overview = "Sinopse indisponível."
						relDate = year
					}
					s.mu.Lock()
					idx2 := findSeriesLocked(tmdbTitle, "")
					if idx2 < 0 {
						rec := seriesRecord{
							ID:           s.data.NextSeriesID,
							TMDBID:       tmdbID,
							Title:        tmdbTitle,
							Overview:     overview,
							PosterPath:   poster,
							BackdropPath: backdrop,
							Rating:       rating,
							Genres:       genres,
							ReleaseYear:  relDate,
							Cast:         cast,
							UpdatedAt:    time.Now().UTC().Format(time.RFC3339),
						}
						s.data.NextSeriesID++
						s.data.Series = append(s.data.Series, rec)
						cached = cachedSeries{id: rec.ID, tmdbID: rec.TMDBID}
						changed = true
					} else {
						cached = cachedSeries{id: s.data.Series[idx2].ID, tmdbID: s.data.Series[idx2].TMDBID}
						if (s.data.Series[idx2].TMDBID == 0 || s.data.Series[idx2].BackdropPath == "") && tmdbID > 0 {
							s.data.Series[idx2].TMDBID = tmdbID
							s.data.Series[idx2].Overview = overview
							s.data.Series[idx2].PosterPath = poster
							s.data.Series[idx2].BackdropPath = backdrop
							s.data.Series[idx2].Rating = rating
							s.data.Series[idx2].Genres = genres
							s.data.Series[idx2].ReleaseYear = relDate
							s.data.Series[idx2].Cast = cast
							s.data.Series[idx2].UpdatedAt = time.Now().UTC().Format(time.RFC3339)
							cached.tmdbID = tmdbID
							changed = true
						}
					}
					s.mu.Unlock()
				} else {
					cached = cachedSeries{id: existing.ID, tmdbID: existing.TMDBID}
					if (existing.TMDBID == 0 || existing.PosterPath == "" || existing.BackdropPath == "") && apiKey != "" {
						if tmdbID, _, overview, poster, backdrop, rating, genres, relDate, cast, tErr := searchSeriesInfo(apiKey, searchName, altName, year); tErr == nil && tmdbID > 0 {
							s.mu.Lock()
							for i := range s.data.Series {
								if s.data.Series[i].ID == existing.ID {
									s.data.Series[i].TMDBID = tmdbID
									s.data.Series[i].Overview = overview
									s.data.Series[i].PosterPath = poster
									s.data.Series[i].BackdropPath = backdrop
									s.data.Series[i].Rating = rating
									s.data.Series[i].Genres = genres
									s.data.Series[i].ReleaseYear = relDate
									s.data.Series[i].Cast = cast
									s.data.Series[i].UpdatedAt = time.Now().UTC().Format(time.RFC3339)
									cached.tmdbID = tmdbID
									changed = true
									break
								}
							}
							s.mu.Unlock()
						}
					}
				}
				seriesCache[groupKey] = cached
			}

			epKey := normalizePathKey(path)
			existingEp, epExists := existingEpByPath[epKey]
			if !epExists {
				epTitle := strings.TrimSuffix(d.Name(), ext)
				epOverview := ""
				epStill := ""
				if cached.tmdbID > 0 && apiKey != "" {
					if tTitle, tOv, tStill, eErr := searchEpisodeInfo(apiKey, cached.tmdbID, season, episode); eErr == nil {
						if tTitle != "" {
							epTitle = tTitle
						}
						epOverview = tOv
						epStill = tStill
					}
				}
				s.mu.Lock()
				ep := Episode{
					ID:            s.data.NextEpisodeID,
					SeriesID:      cached.id,
					SeasonNumber:  season,
					EpisodeNumber: episode,
					Title:         epTitle,
					Overview:      epOverview,
					StillPath:     epStill,
					FilePath:      path,
				}
				s.data.NextEpisodeID++
				s.data.Episodes = append(s.data.Episodes, ep)
				s.mu.Unlock()
				existingEpByPath[epKey] = ep
				changed = true
			} else if (existingEp.StillPath == "" || existingEp.Overview == "") && cached.tmdbID > 0 && apiKey != "" {
				if tTitle, tOv, tStill, eErr := searchEpisodeInfo(apiKey, cached.tmdbID, season, episode); eErr == nil {
					newStill := existingEp.StillPath
					if newStill == "" {
						newStill = tStill
					}
					newOv := existingEp.Overview
					if newOv == "" {
						newOv = tOv
					}
					if newStill != existingEp.StillPath || newOv != existingEp.Overview {
						s.mu.Lock()
						for i := range s.data.Episodes {
							if s.data.Episodes[i].ID == existingEp.ID {
								if tTitle != "" {
									s.data.Episodes[i].Title = tTitle
								}
								s.data.Episodes[i].Overview = newOv
								s.data.Episodes[i].StillPath = newStill
								changed = true
								break
							}
						}
						s.mu.Unlock()
					}
				}
			}

			return nil
		})
	}

	if changed {
		s.mu.Lock()
		err := s.saveLocked()
		s.mu.Unlock()
		return true, err
	}
	return false, nil
}
