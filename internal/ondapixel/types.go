package ondapixel

// Movie represents a local movie entry indexed by OndaPixel Media.
type Movie struct {
	ID          int     `json:"id"`
	Title       string  `json:"title"`
	FilePath    string  `json:"file_path"`
	Overview    string  `json:"overview"`
	PosterPath  string  `json:"poster_path"`
	CurrentTime int64   `json:"current_time"`
	Duration    int64   `json:"duration"`
	UpdatedAt   string  `json:"updated_at"`
	Cast        string  `json:"cast"`
	Rating      float64 `json:"rating"`
	ReleaseDate string  `json:"release_date"`
	Genres      string  `json:"genres"`
	Budget      int64   `json:"budget"`
	Revenue     int64   `json:"revenue"`
}

// Episode represents a local series episode entry.
type Episode struct {
	ID            int    `json:"id"`
	SeriesID      int    `json:"series_id"`
	SeasonNumber  int    `json:"season_number"`
	EpisodeNumber int    `json:"episode_number"`
	Title         string `json:"title"`
	Overview      string `json:"overview"`
	StillPath     string `json:"still_path"`
	FilePath      string `json:"file_path"`
	Duration      int64  `json:"duration"`
	CurrentTime   int64  `json:"current_time"`
	UpdatedAt     string `json:"updated_at"`
}

// Season groups episodes by season number.
type Season struct {
	SeasonNumber int       `json:"season_number"`
	Episodes     []Episode `json:"episodes"`
}

// Series represents a TV series entry with grouped seasons and episodes.
type Series struct {
	ID           int      `json:"id"`
	TMDBID       int      `json:"tmdb_id"`
	Title        string   `json:"title"`
	Overview     string   `json:"overview"`
	PosterPath   string   `json:"poster_path"`
	BackdropPath string   `json:"backdrop_path"`
	Rating       float64  `json:"rating"`
	Genres       string   `json:"genres"`
	ReleaseYear  string   `json:"release_year"`
	Cast         string   `json:"cast"`
	Seasons      []Season `json:"seasons"`
}

// TMDBSearchResult represents a candidate returned by TMDB movie search.
type TMDBSearchResult struct {
	ID            int    `json:"id"`
	Title         string `json:"title"`
	OriginalTitle string `json:"original_title"`
	ReleaseDate   string `json:"release_date"`
	PosterPath    string `json:"poster_path"`
	Overview      string `json:"overview"`
}

// AudioTrackInfo describes an embedded audio track inside an MKV/WebM container.
type AudioTrackInfo struct {
	ID          string `json:"id"`
	TrackNumber int    `json:"trackNumber"`
	AudioIndex  int    `json:"audioIndex"`
	Label       string `json:"label"`
	Language    string `json:"language"`
	Codec       string `json:"codec"`
	Channels    int    `json:"channels"`
	IsDefault   bool   `json:"isDefault"`
}

// SubtitleTrack describes an external (.srt/.vtt) or embedded MKV subtitle track.
type SubtitleTrack struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	Language    string `json:"language"`
	Path        string `json:"path"`
	TrackNumber int    `json:"trackNumber"`
	Source      string `json:"source"` // "external" | "embedded"
}

// MediaTracksInfo summarizes embedded audio, subtitles, video quality, and optional ffmpeg availability.
type MediaTracksInfo struct {
	AudioTracks     []AudioTrackInfo `json:"audioTracks"`
	Subtitles       []SubtitleTrack  `json:"subtitles"`
	VideoWidth      int              `json:"videoWidth"`
	VideoHeight     int              `json:"videoHeight"`
	VideoCodec      string           `json:"videoCodec"`
	FFmpegAvailable bool             `json:"ffmpegAvailable"`
}

// FolderEntry represents one selectable entry in the gamepad folder browser.
type FolderEntry struct {
	Name       string `json:"name"`
	Path       string `json:"path"`
	HasSubdirs bool   `json:"hasSubdirs"`
	Kind       string `json:"kind"` // "quick" | "drive" | "dir"
}

// FolderListing represents a directory snapshot for the gamepad folder browser.
type FolderListing struct {
	CurrentPath string        `json:"currentPath"`
	ParentPath  string        `json:"parentPath"`
	IsRoot      bool          `json:"isRoot"`
	Entries     []FolderEntry `json:"entries"`
}

// LibrarySnapshot returns the full OndaPixel Media library state for the UI.
type LibrarySnapshot struct {
	Movies        []Movie  `json:"movies"`
	Series        []Series `json:"series"`
	MovieFolders  []string `json:"movieFolders"`
	SeriesFolders []string `json:"seriesFolders"`
	HasTMDBKey    bool     `json:"hasTmdbKey"`
	TMDBKeySource string   `json:"tmdbKeySource"` // "settings" | "env" | "dotenv" | "builtin" | ""
	StreamBaseURL string   `json:"streamBaseUrl"`
}

// ActorData mirrors cast JSON embedded inside Movie.Cast and Series.Cast.
type ActorData struct {
	Name      string `json:"name"`
	Character string `json:"character"`
	Profile   string `json:"profile_path"`
}

// CastData mirrors the cast metadata structure used by the UI.
type CastData struct {
	Actors     []ActorData `json:"actors"`
	Director   string      `json:"director"`
	Screenplay string      `json:"screenplay"`
}
