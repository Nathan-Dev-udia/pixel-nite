package media

import "testing"

func TestBuildPackageFamilyName(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"4DF9E0F8.Netflix_7.0.1.0_x64__mcm4njqhnhss8", "4DF9E0F8.Netflix_mcm4njqhnhss8"},
		{"Microsoft.Foo_1.2.3.4_neutral__8wekyb3d8bbwe", "Microsoft.Foo_8wekyb3d8bbwe"},
		{"InvalidNoUnderscore", ""},
		{"_LeadingOnly", ""},
		{"Trailing_", ""},
	}
	for _, tc := range cases {
		if got := buildPackageFamilyName(tc.in); got != tc.want {
			t.Errorf("buildPackageFamilyName(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestParseAppxAppID(t *testing.T) {
	xmlData := []byte(`<?xml version="1.0" encoding="utf-8"?>
<Package>
  <Applications>
    <Application Id="Netflix.App" Executable="Netflix.exe" />
  </Applications>
</Package>`)
	if got := parseAppxAppID(xmlData); got != "Netflix.App" {
		t.Fatalf("parseAppxAppID() = %q, want Netflix.App", got)
	}
	if got := parseAppxAppID([]byte("<invalid")); got != "" {
		t.Fatalf("expected empty string for invalid xml, got %q", got)
	}
}

func TestManagerListAppsCaching(t *testing.T) {
	calls := 0
	m := NewManager(nil)
	m.detectFunc = func(entries []AppInfo) []AppInfo {
		calls++
		out := make([]AppInfo, len(entries))
		copy(out, entries)
		return out
	}

	apps := m.ListApps(false)
	hasOnda := false
	hasNetflix := false
	for _, a := range apps {
		if a.ID == "ondapixel" {
			hasOnda = true
		}
		if a.ID == "netflix" {
			hasNetflix = true
		}
	}
	if !hasOnda || !hasNetflix {
		t.Fatalf("expected ondapixel and netflix entries in catalog, got %+v", apps)
	}
	if calls != 1 {
		t.Fatalf("expected 1 detect call, got %d", calls)
	}

	_ = m.ListApps(false)
	if calls != 1 {
		t.Fatalf("expected cached ListApps without re-detection, got %d calls", calls)
	}

	_ = m.ListApps(true)
	if calls != 2 {
		t.Fatalf("expected forceRefresh to re-run detection, got %d calls", calls)
	}
}

func TestManagerSessionTransitions(t *testing.T) {
	var events []SessionState
	m := NewManager(func(st SessionState) {
		events = append(events, st)
	})

	if m.ActiveSession().Active {
		t.Fatal("expected inactive session initially")
	}

	m.SetControllerMode(true)
	if !m.ActiveSession().ControllerMode {
		t.Fatal("expected controllerMode=true")
	}
	if len(events) != 1 {
		t.Fatalf("expected 1 event, got %d", len(events))
	}

	// Duplicate call should not emit.
	m.SetControllerMode(true)
	if len(events) != 1 {
		t.Fatalf("expected deduplicated emit, got %d", len(events))
	}

	m.mu.Lock()
	m.activeAppID = "netflix"
	m.activeAppName = "Netflix"
	m.activeLaunchMode = "edge_fullscreen"
	m.mu.Unlock()

	m.ClearActive()
	st := m.ActiveSession()
	if st.Active || st.ControllerMode || st.AppID != "" {
		t.Fatalf("expected cleared inactive session, got %+v", st)
	}
	if len(events) != 2 {
		t.Fatalf("expected 2 events after ClearActive, got %d", len(events))
	}
}
