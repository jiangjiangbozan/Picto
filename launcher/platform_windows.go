//go:build windows

package main

import (
	"os/exec"
	"syscall"
	"unsafe"
)

var (
	user32          = syscall.NewLazyDLL("user32.dll")
	procMessageBoxW = user32.NewProc("MessageBoxW")
)

// mbIconError 对应 MessageBox 的红色错误图标。
const mbIconError = 0x00000010

const (
	mbYesNo         = 0x00000004
	mbIconQuestion  = 0x00000020
	mbDefButton2    = 0x00000100
	mbSetForeground = 0x00010000
	mbTopMost       = 0x00040000
	idYes           = 6
)

// messageBox 用系统原生对话框提示错误：本程序以 -H=windowsgui 构建，
// 没有控制台可以打印，出错时必须能让用户看见。
func messageBox(title, text string) {
	body, err := syscall.UTF16PtrFromString(text)
	if err != nil {
		return
	}
	caption, err := syscall.UTF16PtrFromString(title)
	if err != nil {
		return
	}
	_, _, _ = procMessageBoxW.Call(0, uintptr(unsafe.Pointer(body)), uintptr(unsafe.Pointer(caption)), mbIconError)
}

// confirmBox 显示是/否确认框；返回 true 表示用户选择“是”。
func confirmBox(title, text string) bool {
	body, err := syscall.UTF16PtrFromString(text)
	if err != nil {
		return false
	}
	caption, err := syscall.UTF16PtrFromString(title)
	if err != nil {
		return false
	}
	result, _, _ := procMessageBoxW.Call(
		0,
		uintptr(unsafe.Pointer(body)),
		uintptr(unsafe.Pointer(caption)),
		uintptr(mbYesNo|mbIconQuestion|mbDefButton2|mbSetForeground|mbTopMost),
	)
	return result == idYes
}

// openBrowser 交给 shell 打开默认浏览器，避免闪出控制台窗口。
func openBrowser(url string) {
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}
