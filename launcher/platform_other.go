//go:build !windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"runtime"
)

// messageBox 在非 Windows 平台退化为标准错误输出（本启动器主要面向 Windows）。
func messageBox(title, text string) {
	_, _ = fmt.Fprintf(os.Stderr, "%s: %s\n", title, text)
}

// openBrowser 在 macOS / Linux 上调用系统默认浏览器。
func openBrowser(url string) {
	command := "xdg-open"
	if runtime.GOOS == "darwin" {
		command = "open"
	}
	_ = exec.Command(command, url).Start()
}
