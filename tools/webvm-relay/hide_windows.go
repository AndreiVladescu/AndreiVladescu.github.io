//go:build windows

package main

import (
	"os/exec"
	"syscall"
)

// hideWindow keeps ping.exe from flashing a console window.
func hideWindow(c *exec.Cmd) { c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true} }
