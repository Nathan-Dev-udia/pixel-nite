//go:build windows

package winproc

import (
	"os/exec"
	"syscall"
)

const createNoWindow = 0x08000000

// HideWindow configures a background CLI command so Windows never opens a console or Terminal tab for it.
func HideWindow(cmd *exec.Cmd) {
	if cmd == nil {
		return
	}
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.HideWindow = true
	cmd.SysProcAttr.CreationFlags |= createNoWindow
}
