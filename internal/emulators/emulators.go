package emulators

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
)

// EmulatorPreset defines a built-in template for popular emulators.
type EmulatorPreset struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Platform     string   `json:"platform"`
	ArgsTemplate string   `json:"argsTemplate"`
	Extensions   []string `json:"extensions"`
	ExeHints     []string `json:"exeHints"`
}

// EmulatorProfile stores a user-configured emulator profile in emulators.json.
type EmulatorProfile struct {
	ID             string   `json:"id"`
	Name           string   `json:"name"`
	Platform       string   `json:"platform"`
	ExecutablePath string   `json:"executablePath"`
	ArgsTemplate   string   `json:"argsTemplate"`
	RomsFolder     string   `json:"romsFolder"`
	Extensions     []string `json:"extensions"`
	EmulateXInput  bool     `json:"emulateXInput"`
}

// RomCandidate represents a discovered ROM file ready to import into the library.
type RomCandidate struct {
	Title        string `json:"title"`
	RomPath      string `json:"romPath"`
	FileName     string `json:"fileName"`
	SizeBytes    int64  `json:"sizeBytes"`
	AlreadyAdded bool   `json:"alreadyAdded"`
}

var (
	parenTagRe   = regexp.MustCompile(`\s*\([^)]*\)`)
	bracketTagRe = regexp.MustCompile(`\s*\[[^\]]*\]`)
	multiSpaceRe = regexp.MustCompile(`\s{2,}`)
)

// ListPresets returns built-in presets for popular Windows emulators.
func ListPresets() []EmulatorPreset {
	return []EmulatorPreset{
		{
			ID:           "retroarch",
			Name:         "RetroArch",
			Platform:     "RetroArch",
			ArgsTemplate: `-f -L "cores\SEU_CORE_libretro.dll" {rom}`,
			Extensions:   []string{".sfc", ".smc", ".nes", ".gba", ".gbc", ".gb", ".md", ".gen", ".n64", ".z64", ".v64", ".chd", ".iso", ".cue", ".zip"},
			ExeHints:     []string{`C:\RetroArch-Win64\retroarch.exe`},
		},
		{
			ID:           "pcsx2",
			Name:         "PCSX2 (PS2)",
			Platform:     "PlayStation 2",
			ArgsTemplate: "-fullscreen -batch -- {rom}",
			Extensions:   []string{".iso", ".chd", ".cso", ".gz", ".bin"},
			ExeHints:     []string{`C:\Program Files\PCSX2\pcsx2-qt.exe`},
		},
		{
			ID:           "rpcs3",
			Name:         "RPCS3 (PS3)",
			Platform:     "PlayStation 3",
			ArgsTemplate: "--no-gui {rom}",
			Extensions:   []string{".bin", ".iso", ".pkg"},
			ExeHints:     []string{`C:\RPCS3\rpcs3.exe`},
		},
		{
			ID:           "dolphin",
			Name:         "Dolphin (GC / Wii)",
			Platform:     "GameCube / Wii",
			ArgsTemplate: "-b -e {rom}",
			Extensions:   []string{".iso", ".rvz", ".gcz", ".wbfs", ".gcm", ".ciso"},
			ExeHints:     []string{`C:\Program Files\Dolphin\Dolphin.exe`},
		},
		{
			ID:           "ppsspp",
			Name:         "PPSSPP (PSP)",
			Platform:     "PSP",
			ArgsTemplate: "--fullscreen {rom}",
			Extensions:   []string{".iso", ".cso", ".chd", ".pbp"},
			ExeHints:     []string{`C:\Program Files\PPSSPP\PPSSPPWindows64.exe`},
		},
		{
			ID:           "duckstation",
			Name:         "DuckStation (PS1)",
			Platform:     "PlayStation 1",
			ArgsTemplate: "-fullscreen -batch -- {rom}",
			Extensions:   []string{".chd", ".cue", ".bin", ".iso", ".pbp", ".m3u"},
			ExeHints:     []string{`C:\DuckStation\duckstation-qt-x64-ReleaseLTCG.exe`},
		},
		{
			ID:           "cemu",
			Name:         "Cemu (Wii U)",
			Platform:     "Wii U",
			ArgsTemplate: "-f -g {rom}",
			Extensions:   []string{".wua", ".wux", ".wud", ".rpx"},
			ExeHints:     []string{`C:\Cemu\Cemu.exe`},
		},
		{
			ID:           "ryujinx",
			Name:         "Ryujinx (Switch)",
			Platform:     "Nintendo Switch",
			ArgsTemplate: "--fullscreen {rom}",
			Extensions:   []string{".nsp", ".xci", ".nca"},
			ExeHints:     []string{`C:\Ryujinx\Ryujinx.exe`},
		},
		{
			ID:           "custom",
			Name:         "Personalizado",
			Platform:     "Emulador",
			ArgsTemplate: "{rom}",
			Extensions:   []string{".iso", ".rom", ".chd", ".zip", ".bin"},
			ExeHints:     []string{},
		},
	}
}

// Store persists emulator profiles under %AppData%/pixelnite/emulators.json.
type Store struct {
	mu       sync.RWMutex
	filePath string
	items    []EmulatorProfile
}

// NewStore opens or creates the default emulator profile store.
func NewStore() (*Store, error) {
	cfgDir, err := os.UserConfigDir()
	if err != nil {
		cfgDir = "."
	}
	dir := filepath.Join(cfgDir, "pixelnite")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	return NewStoreAt(filepath.Join(dir, "emulators.json"))
}

// NewStoreAt opens or creates an emulator store at a specific path (useful for tests).
func NewStoreAt(filePath string) (*Store, error) {
	s := &Store{
		filePath: filePath,
		items:    []EmulatorProfile{},
	}
	if err := s.load(); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) load() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	raw, err := os.ReadFile(s.filePath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		return nil
	}
	return json.Unmarshal(raw, &s.items)
}

func (s *Store) saveLocked() error {
	data, err := json.MarshalIndent(s.items, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.filePath + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.filePath)
}

// List returns all saved emulator profiles sorted by name.
func (s *Store) List() []EmulatorProfile {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]EmulatorProfile, len(s.items))
	copy(out, s.items)
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out
}

// Get returns a single emulator profile by ID.
func (s *Store) Get(id string) (EmulatorProfile, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, p := range s.items {
		if p.ID == id {
			return p, nil
		}
	}
	return EmulatorProfile{}, errors.New("emulador não encontrado")
}

// Save creates or updates an emulator profile.
func (s *Store) Save(p EmulatorProfile) (EmulatorProfile, error) {
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" {
		return EmulatorProfile{}, errors.New("informe o nome do emulador")
	}
	p.Platform = strings.TrimSpace(p.Platform)
	if p.Platform == "" {
		p.Platform = p.Name
	}
	p.ExecutablePath = strings.TrimSpace(p.ExecutablePath)
	p.ArgsTemplate = strings.TrimSpace(p.ArgsTemplate)
	if p.ArgsTemplate == "" {
		p.ArgsTemplate = "{rom}"
	}
	p.RomsFolder = strings.TrimSpace(p.RomsFolder)
	p.Extensions = normalizeExtensions(p.Extensions)

	s.mu.Lock()
	defer s.mu.Unlock()
	if strings.TrimSpace(p.ID) != "" {
		for i := range s.items {
			if s.items[i].ID == p.ID {
				s.items[i] = p
				if err := s.saveLocked(); err != nil {
					return EmulatorProfile{}, err
				}
				return p, nil
			}
		}
	}

	p.ID = newID()
	s.items = append(s.items, p)
	if err := s.saveLocked(); err != nil {
		return EmulatorProfile{}, err
	}
	return p, nil
}

// Delete removes an emulator profile by ID.
func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if s.items[i].ID == id {
			s.items = append(s.items[:i], s.items[i+1:]...)
			return s.saveLocked()
		}
	}
	return errors.New("emulador não encontrado")
}

// ScanRoms recursively scans the configured ROMs folder for matching extensions.
func (s *Store) ScanRoms(emulatorID string, existingRomPaths map[string]bool) ([]RomCandidate, error) {
	prof, err := s.Get(emulatorID)
	if err != nil {
		return nil, err
	}
	folder := strings.TrimSpace(prof.RomsFolder)
	if folder == "" {
		return nil, errors.New("defina a pasta de ROMs do emulador primeiro")
	}
	if _, err := os.Stat(folder); err != nil {
		return nil, errors.New("pasta de ROMs não encontrada: " + folder)
	}

	extSet := make(map[string]bool, len(prof.Extensions))
	for _, ext := range normalizeExtensions(prof.Extensions) {
		extSet[ext] = true
	}

	out := []RomCandidate{}
	walkErr := filepath.WalkDir(folder, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		ext := strings.ToLower(filepath.Ext(d.Name()))
		if len(extSet) > 0 && !extSet[ext] {
			return nil
		}
		info, iErr := d.Info()
		size := int64(0)
		if iErr == nil {
			size = info.Size()
		}
		cleanPath := filepath.Clean(path)
		already := existingRomPaths[strings.ToLower(cleanPath)]
		out = append(out, RomCandidate{
			Title:        CleanRomTitle(d.Name()),
			RomPath:      cleanPath,
			FileName:     d.Name(),
			SizeBytes:    size,
			AlreadyAdded: already,
		})
		return nil
	})
	if walkErr != nil {
		return nil, walkErr
	}

	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Title) < strings.ToLower(out[j].Title)
	})
	return out, nil
}

// CleanRomTitle strips extension, region tags (USA), revisions (Rev 1), and bracket flags [!].
func CleanRomTitle(filename string) string {
	base := strings.TrimSuffix(filename, filepath.Ext(filename))
	base = parenTagRe.ReplaceAllString(base, "")
	base = bracketTagRe.ReplaceAllString(base, "")
	base = strings.ReplaceAll(base, "_", " ")
	base = multiSpaceRe.ReplaceAllString(base, " ")
	return strings.TrimSpace(base)
}

// BuildLaunchArgs substitutes {rom} in argsTemplate with a safely quoted ROM path.
func BuildLaunchArgs(argsTemplate, romPath string) string {
	tpl := strings.TrimSpace(argsTemplate)
	rom := strings.TrimSpace(romPath)
	if tpl == "" {
		tpl = "{rom}"
	}
	quoted := `"` + strings.ReplaceAll(rom, `"`, "") + `"`
	if strings.Contains(tpl, "{rom}") {
		return strings.ReplaceAll(tpl, "{rom}", quoted)
	}
	return tpl + " " + quoted
}

func normalizeExtensions(exts []string) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(exts))
	for _, raw := range exts {
		for _, part := range strings.FieldsFunc(raw, func(r rune) bool {
			return r == ',' || r == ';' || r == ' ' || r == '\t'
		}) {
			e := strings.ToLower(strings.TrimSpace(part))
			if e == "" {
				continue
			}
			if !strings.HasPrefix(e, ".") {
				e = "." + e
			}
			if !seen[e] {
				seen[e] = true
				out = append(out, e)
			}
		}
	}
	return out
}

func newID() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return "emu-" + hex.EncodeToString(b[:])
}
