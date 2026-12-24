package updater

import "testing"

func TestIsNewerVersion(t *testing.T) {
	cases := []struct {
		latest  string
		current string
		want    bool
	}{
		{"v1.1.0", "1.0.0", true},
		{"v2.0.0", "v1.9.9", true},
		{"1.0.1", "1.0.0", true},
		{"v1.0.0", "1.0.0", false},
		{"0.9.9", "1.0.0", false},
		{"v1.2.0-beta.1", "1.1.9", true},
	}
	for _, tc := range cases {
		if got := IsNewerVersion(tc.latest, tc.current); got != tc.want {
			t.Errorf("IsNewerVersion(%q, %q) = %v, want %v", tc.latest, tc.current, got, tc.want)
		}
	}
}
