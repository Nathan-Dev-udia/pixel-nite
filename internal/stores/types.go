package stores

// StoreGame represents a game detected from a local PC storefront launcher.
type StoreGame struct {
	Store          string `json:"store"`
	StoreAppID     string `json:"storeAppId"`
	Title          string `json:"title"`
	LaunchURI      string `json:"launchUri"`
	ExecutablePath string `json:"executablePath"`
	WorkingDir     string `json:"workingDir"`
	InstallDir     string `json:"installDir"`
	AlreadyAdded   bool   `json:"alreadyAdded"`
}

// StoreInfo summarizes a supported storefront and detected installed games.
type StoreInfo struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	Installed     bool   `json:"installed"`
	DetectedCount int    `json:"detectedCount"`
	Description   string `json:"description"`
}

// ImportResult reports how many store games were added/updated.
type ImportResult struct {
	Store           string `json:"store"`
	Added           int    `json:"added"`
	Updated         int    `json:"updated"`
	MetadataFetched int    `json:"metadataFetched"`
	Message         string `json:"message"`
}
