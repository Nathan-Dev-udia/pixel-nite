//go:build !windows

package launcher

func isSteamAppActive(appID int) (running bool, updating bool) {
	return false, false
}

func findProcessInDir(dir string) uint32 {
	return 0
}

func isProcessAlive(pid uint32) bool {
	return false
}

func terminateProcessByPID(pid uint32) error {
	return nil
}
