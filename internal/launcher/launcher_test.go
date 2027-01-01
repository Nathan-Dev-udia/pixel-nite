package launcher

import (
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"pixelnite/internal/library"
	"pixelnite/internal/plugins"
)

func TestIsURILaunch(t *testing.T) {
	cases := []struct {
		path string
		want bool
	}{
		{"steam://rungameid/2208920", true},
		{"STEAM://RUN/2208920", true},
		{"com.epicgames.launcher://apps/fn", true},
		{"uplay://launch/13504/0", true},
		{"origin2://game/launch", true},
		{"goggalaxy://openGameView/123", true},
		{"shell:AppsFolder\\SomeApp", true},
		{`C:\Games\ACValhalla\ACValhalla.exe`, false},
		{"", false},
	}
	for _, tc := range cases {
		if got := isURILaunch(tc.path); got != tc.want {
			t.Errorf("isURILaunch(%q) = %v, want %v", tc.path, got, tc.want)
		}
	}
}

func TestParseSteamAppIDFromURI(t *testing.T) {
	cases := []struct {
		uri  string
		want int
	}{
		{"steam://rungameid/2208920", 2208920},
		{"steam://run/2208920", 2208920},
		{"STEAM://RUNGAMEID/1245620/extra", 1245620},
		{"steam://rungameid/abc", 0},
		{"steam://store/2208920", 0},
		{"uplay://launch/13504/0", 0},
		{"", 0},
	}
	for _, tc := range cases {
		if got := parseSteamAppIDFromURI(tc.uri); got != tc.want {
			t.Errorf("parseSteamAppIDFromURI(%q) = %d, want %d", tc.uri, got, tc.want)
		}
	}
}

func newTestManager(t *testing.T) (*Manager, *library.Store, library.Game, *[]StateEvent, *sync.Mutex) {
	t.Helper()
	store, err := library.NewStoreAt(filepath.Join(t.TempDir(), "library.json"))
	if err != nil {
		t.Fatal(err)
	}
	game, _, err := store.UpsertSteamGame(library.SteamUpsertInput{
		SteamAppID:      2208920,
		Title:           "Assassin's Creed Valhalla",
		CreateIfMissing: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	var mu sync.Mutex
	var events []StateEvent
	mgr := NewManager(store, nil, func(evt StateEvent) {
		mu.Lock()
		events = append(events, evt)
		mu.Unlock()
	})
	return mgr, store, game, &events, &mu
}

func TestWatchURISessionSteamUbisoftHandoff(t *testing.T) {
	mgr, store, game, events, eventsMu := newTestManager(t)

	// Simulate: updating -> running -> 3 ticks handoff gap -> ACValhalla.exe PID -> exit -> 8 grace ticks.
	type tickState struct {
		steamRunning  bool
		steamUpdating bool
		dirPID        uint32
	}
	script := []tickState{
		{steamUpdating: true},
		{steamRunning: true},
		{}, {}, {}, // 3-tick Ubisoft Connect handoff gap (below 8 grace ticks)
		{dirPID: 4242},
		{dirPID: 4242},
		{}, {}, {}, {}, {}, {}, {}, {}, // 8 inactive ticks -> exit
	}
	var idx atomic.Int32

	mgr.probe = uriProbe{
		pollInterval:   5 * time.Millisecond,
		startupTimeout: 200 * time.Millisecond,
		exitGraceTicks: 8,
		isSteamAppActive: func(appID int) (bool, bool) {
			i := int(idx.Load())
			if i >= len(script) {
				return false, false
			}
			return script[i].steamRunning, script[i].steamUpdating
		},
		findProcessInDir: func(dir string) uint32 {
			i := int(idx.Add(1) - 1)
			if i >= len(script) {
				return 0
			}
			return script[i].dirPID
		},
		isProcessAlive: func(pid uint32) bool { return false },
	}

	cancelCh := make(chan struct{})
	stopTrophy := make(chan struct{})
	sess := &runningSession{
		startedAt: time.Now().Add(-2 * time.Second),
		cancel:    func() {},
	}
	mgr.mu.Lock()
	mgr.sessions[game.ID] = sess
	mgr.mu.Unlock()

	done := make(chan struct{})
	go func() {
		defer close(done)
		mgr.watchURISession(game, sess, 2208920, `C:\Steam\steamapps\common\ACValhalla`, "", cancelCh, stopTrophy, map[string]bool{}, nil, plugins.HookContext{})
	}()

	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("watchURISession did not finish after exit grace ticks")
	}

	if ids := mgr.RunningIDs(); len(ids) != 0 {
		t.Fatalf("expected no running IDs after finish, got %v", ids)
	}
	if sess.trackedPID != 4242 {
		t.Fatalf("expected trackedPID=4242 from installDir probe, got %d", sess.trackedPID)
	}
	eventsMu.Lock()
	if len(*events) != 1 || (*events)[0].Running || (*events)[0].GameID != game.ID {
		t.Fatalf("unexpected state events: %+v", *events)
	}
	eventsMu.Unlock()

	updated, err := store.Get(game.ID)
	if err != nil {
		t.Fatal(err)
	}
	if updated.PlayTimeSeconds < 1 {
		t.Fatalf("expected recorded session duration >= 1s for active session, got %d", updated.PlayTimeSeconds)
	}
}

func TestWatchURISessionStartupTimeout(t *testing.T) {
	mgr, store, game, events, eventsMu := newTestManager(t)

	mgr.probe = uriProbe{
		pollInterval:     5 * time.Millisecond,
		startupTimeout:   30 * time.Millisecond,
		exitGraceTicks:   8,
		isSteamAppActive: func(appID int) (bool, bool) { return false, false },
		findProcessInDir: func(dir string) uint32 { return 0 },
		isProcessAlive:   func(pid uint32) bool { return false },
	}

	cancelCh := make(chan struct{})
	stopTrophy := make(chan struct{})
	sess := &runningSession{
		startedAt: time.Now().Add(-5 * time.Second),
		cancel:    func() {},
	}
	mgr.mu.Lock()
	mgr.sessions[game.ID] = sess
	mgr.mu.Unlock()

	done := make(chan struct{})
	go func() {
		defer close(done)
		mgr.watchURISession(game, sess, 2208920, `C:\Steam\steamapps\common\ACValhalla`, "", cancelCh, stopTrophy, map[string]bool{}, nil, plugins.HookContext{})
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("watchURISession did not time out cleanly")
	}

	if ids := mgr.RunningIDs(); len(ids) != 0 {
		t.Fatalf("expected no running IDs after timeout, got %v", ids)
	}
	eventsMu.Lock()
	if len(*events) != 1 || (*events)[0].Running {
		t.Fatalf("unexpected state events: %+v", *events)
	}
	eventsMu.Unlock()

	updated, err := store.Get(game.ID)
	if err != nil {
		t.Fatal(err)
	}
	if updated.PlayTimeSeconds != 0 {
		t.Fatalf("expected 0 recorded seconds on startup timeout, got %d", updated.PlayTimeSeconds)
	}
}

func TestStopCancelsURISession(t *testing.T) {
	mgr, _, game, events, eventsMu := newTestManager(t)

	mgr.probe = uriProbe{
		pollInterval:     10 * time.Millisecond,
		startupTimeout:   5 * time.Second,
		exitGraceTicks:   8,
		isSteamAppActive: func(appID int) (bool, bool) { return true, false },
		findProcessInDir: func(dir string) uint32 { return 0 },
		isProcessAlive:   func(pid uint32) bool { return false },
	}

	cancelCh := make(chan struct{})
	var once sync.Once
	sess := &runningSession{
		startedAt: time.Now(),
		cancel: func() {
			once.Do(func() { close(cancelCh) })
		},
	}
	mgr.mu.Lock()
	mgr.sessions[game.ID] = sess
	mgr.mu.Unlock()

	done := make(chan struct{})
	go func() {
		defer close(done)
		mgr.watchURISession(game, sess, 2208920, "", "", cancelCh, make(chan struct{}), map[string]bool{}, nil, plugins.HookContext{})
	}()

	// Wait briefly to ensure watcher entered active phase.
	time.Sleep(30 * time.Millisecond)

	if err := mgr.Stop(game.ID); err != nil {
		t.Fatalf("Stop returned error: %v", err)
	}

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("watchURISession did not stop after Stop()")
	}

	if ids := mgr.RunningIDs(); len(ids) != 0 {
		t.Fatalf("expected no running IDs after Stop, got %v", ids)
	}
	eventsMu.Lock()
	if len(*events) != 1 || (*events)[0].Running {
		t.Fatalf("expected Running=false event after Stop, got %+v", *events)
	}
	eventsMu.Unlock()
}

func TestWaitForDirectGameDescendantsBootstrapperHandoff(t *testing.T) {
	mgr, _, _, _, _ := newTestManager(t)

	// Simulate UE5 bootstrapper (MTFS.exe) exiting after 500ms:
	// first 2 polls return 0, then child PID 7777 (MTFSSteam-Win64-Shipping.exe) runs for 3 polls,
	// then exits for 3 consecutive directExitGraceTicks.
	pids := []uint32{0, 0, 7777, 7777, 7777, 0, 0, 0}
	var idx atomic.Int32

	mgr.probe = uriProbe{
		pollInterval:            5 * time.Millisecond,
		bootstrapperWaitTimeout: 200 * time.Millisecond,
		directExitGraceTicks:    3,
		findProcessInDir: func(dir string) uint32 {
			i := int(idx.Add(1) - 1)
			if i >= len(pids) {
				return 0
			}
			return pids[i]
		},
	}

	sess := &runningSession{startedAt: time.Now()}
	cancelCh := make(chan struct{})

	handedOff := mgr.waitForDirectGameDescendants(sess, `F:\Marvel Tokon Fighting Souls`, 500*time.Millisecond, cancelCh)
	if !handedOff {
		t.Fatal("expected handedOff=true for fast-exiting bootstrapper with spawned child")
	}
	if sess.trackedPID != 7777 {
		t.Fatalf("expected trackedPID=7777, got %d", sess.trackedPID)
	}
	if got := idx.Load(); int(got) < len(pids) {
		t.Fatalf("expected watcher to wait for child exit + grace ticks (%d polls), got %d", len(pids), got)
	}
}

func TestWaitForDirectGameDescendantsNormalExit(t *testing.T) {
	mgr, _, _, _, _ := newTestManager(t)

	var calls atomic.Int32
	mgr.probe = uriProbe{
		pollInterval:            5 * time.Millisecond,
		bootstrapperWaitTimeout: 200 * time.Millisecond,
		directExitGraceTicks:    3,
		findProcessInDir: func(dir string) uint32 {
			calls.Add(1)
			return 0
		},
	}

	sess := &runningSession{startedAt: time.Now().Add(-30 * time.Second)}
	cancelCh := make(chan struct{})

	handedOff := mgr.waitForDirectGameDescendants(sess, `F:\SomeGame`, 30*time.Second, cancelCh)
	if handedOff {
		t.Fatal("expected handedOff=false for normal long-running game exit")
	}
	if calls.Load() != 1 {
		t.Fatalf("expected immediate return after 1 probe, got %d", calls.Load())
	}
}
