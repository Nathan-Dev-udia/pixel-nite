package steam

// Profile represents a connected Steam user's public profile.
type Profile struct {
	SteamID      string `json:"steamId"`
	PersonaName  string `json:"personaName"`
	AvatarURL    string `json:"avatarUrl"`
	ProfileURL   string `json:"profileUrl"`
	PrivacyState string `json:"privacyState"`
}

// LocalAccount represents an account detected in Steam's local loginusers.vdf file.
type LocalAccount struct {
	SteamID     string `json:"steamId"`
	AccountName string `json:"accountName"`
	PersonaName string `json:"personaName"`
	MostRecent  bool   `json:"mostRecent"`
}

// InstalledApp represents a Steam game detected locally via appmanifest_*.acf.
type InstalledApp struct {
	AppID          int    `json:"appId"`
	Name           string `json:"name"`
	InstallDir     string `json:"installDir"`
	LibraryDir     string `json:"libraryDir"`
	LastPlayedUnix int64  `json:"lastPlayedUnix"`
}

// OwnedGame represents a game returned by Steam Web API or community XML.
type OwnedGame struct {
	AppID           int    `json:"appId"`
	Name            string `json:"name"`
	PlaytimeMinutes int    `json:"playtimeMinutes"`
	LastPlayedUnix  int64  `json:"lastPlayedUnix"`
	Installed       bool   `json:"installed"`
	LogoURL         string `json:"logoUrl"`
}

// LocalPlaytime holds playtime (minutes) and last-played timestamp read from Steam's localconfig.vdf.
type LocalPlaytime struct {
	AppID           int
	PlaytimeMinutes int
	LastPlayedUnix  int64
}

// SyncOptions controls how Steam library sync behaves.
type SyncOptions struct {
	Mode             string `json:"mode"` // "installed" | "all" | "update-only"
	SyncAchievements bool   `json:"syncAchievements"`
	APIKey           string `json:"apiKey"`
}

// SyncProgress reports live sync progress to the UI.
type SyncProgress struct {
	Stage   string `json:"stage"`
	Current int    `json:"current"`
	Total   int    `json:"total"`
	Message string `json:"message"`
}

// SyncSummary summarizes the outcome of a Steam sync operation.
type SyncSummary struct {
	Added              int    `json:"added"`
	Updated            int    `json:"updated"`
	AchievementsSynced int    `json:"achievementsSynced"`
	TotalSteamGames    int    `json:"totalSteamGames"`
	InstalledCount     int    `json:"installedCount"`
	Message            string `json:"message"`
}
