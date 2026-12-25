package plugins

import (
	"os"
	"path/filepath"
	"testing"
)

func TestPluginTemplateLifecycleAndGlobalScripts(t *testing.T) {
	tmp := t.TempDir()
	mgr, err := NewManagerAt(filepath.Join(tmp, "plugins"), filepath.Join(tmp, "global.json"))
	if err != nil {
		t.Fatal(err)
	}

	info, err := mgr.InstallTemplate("custom-sample")
	if err != nil {
		t.Fatal(err)
	}
	if info.ID != "meu-plugin" {
		t.Fatalf("unexpected plugin id: %q", info.ID)
	}
	if _, err := os.Stat(filepath.Join(info.Dir, "manifest.json")); err != nil {
		t.Fatalf("manifest missing: %v", err)
	}

	list := mgr.ListPlugins()
	if len(list) != 1 || !list[0].Enabled {
		t.Fatalf("unexpected plugins list: %+v", list)
	}

	if err := mgr.SetPluginEnabled("meu-plugin", false); err != nil {
		t.Fatal(err)
	}
	if mgr.ListPlugins()[0].Enabled {
		t.Fatalf("expected plugin disabled")
	}

	saved, err := mgr.SaveGlobalScripts(GlobalScripts{
		PreLaunchScript: "Write-Output 'hi'",
		PostExitScript:  "Write-Output 'bye'",
	})
	if err != nil {
		t.Fatal(err)
	}
	if saved.PreLaunchScript != "Write-Output 'hi'" || mgr.GetGlobalScripts().PostExitScript != "Write-Output 'bye'" {
		t.Fatalf("unexpected global scripts: %+v", saved)
	}

	if err := mgr.DeletePlugin("meu-plugin"); err != nil {
		t.Fatal(err)
	}
	if len(mgr.ListPlugins()) != 0 {
		t.Fatalf("expected plugins empty after delete")
	}
}
