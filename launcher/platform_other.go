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

// confirmBox 在非 Windows 平台没有原生确认框：不自动关闭旧实例，
// 由调用方退回“打开已有页面”，避免在无交互环境下误杀进程。
func confirmBox(title, text string) bool {
	messageBox(title, text+"\n\n（当前平台不支持自动确认，请手动退出旧版。）")
	return false
}

// openBrowser 在 macOS / Linux 上调用系统默认浏览器。
func openBrowser(url string) {
	command := "xdg-open"
	if runtime.GOOS == "darwin" {
		command = "open"
	}
	_ = exec.Command(command, url).Start()
}
