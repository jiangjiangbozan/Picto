// Picto 本地启动器：把前端产物（app/dist）内嵌进单个可执行文件，
// 在本机回环地址上提供静态服务，并用默认浏览器打开。
//
// 固定使用 http://127.0.0.1:17866 作为唯一 origin：学习数据全部落在该源的
// IndexedDB 中，主机名、端口或协议任一变化都会变成另一份“空库”，
// 因此这里不做端口自增，也不接受 localhost 访问（会被 302 回 127.0.0.1）。
package main

import (
	"bytes"
	"embed"
	"errors"
	"flag"
	"io"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
)

const (
	// appName 用于窗口标题与提示文案。
	appName = "Picto"
	// listenHost 固定回环地址，避免暴露到局域网。
	listenHost = "127.0.0.1"
	// listenPort 固定端口，保证 IndexedDB 的 origin 始终一致。
	listenPort = "17866"
	// pingBody 是存活探测的应答内容，用于区分“本程序”和占用同端口的其他程序。
	pingBody = "picto-launcher"
)

// appURL 是启动后交给浏览器的地址，末尾斜杠不可省略。
var appURL = "http://" + listenHost + ":" + listenPort + "/"

// errUnexpectedStatus 表示退出接口返回了非 200 状态码。
var errUnexpectedStatus = errors.New("启动器返回了非预期的状态码")

// web 是构建脚本拷入的前端产物；all: 前缀保证 . 开头的文件也被打包。
//
//go:embed all:web
var embedded embed.FS

func main() {
	stop := flag.Bool("stop", false, "关闭正在运行的 Picto 实例后退出")
	noBrowser := flag.Bool("no-browser", false, "只启动本地服务，不自动打开浏览器")
	flag.Parse()

	if *stop {
		if err := requestShutdown(); err != nil {
			messageBox(appName, "没有检测到正在运行的 Picto 实例。")
		}
		return
	}

	if alive() {
		// 单实例：重复双击只把已打开的页面调到前台。
		if !*noBrowser {
			openBrowser(appURL)
		}
		return
	}

	handler, err := newHandler()
	if err != nil {
		messageBox(appName, "启动失败：程序内置的前端资源损坏，请重新解压后运行。\n\n"+err.Error())
		return
	}

	listener, err := net.Listen("tcp", listenHost+":"+listenPort)
	if err != nil {
		messageBox(appName, "端口 "+listenPort+" 被其他程序占用，Picto 无法启动。\n\n请关闭占用该端口的程序后重试。")
		return
	}

	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}

	if !*noBrowser {
		// 已监听成功，浏览器此刻连上来必定能打开。
		openBrowser(appURL)
	}

	if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
		messageBox(appName, "本地服务异常退出：\n\n"+err.Error())
	}
}

// newHandler 装配路由：存活探测、退出接口与静态资源（含 SPA 回退）。
func newHandler() (http.Handler, error) {
	sub, err := fs.Sub(embedded, "web")
	if err != nil {
		return nil, err
	}
	registerMIMETypes()

	mux := http.NewServeMux()
	mux.HandleFunc("/__ping", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = io.WriteString(w, pingBody)
	})
	mux.HandleFunc("/__shutdown", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = io.WriteString(w, "bye")
		go func() {
			// 先让响应刷出去，再退出进程。
			time.Sleep(100 * time.Millisecond)
			os.Exit(0)
		}()
	})
	mux.Handle("/", &staticHandler{files: sub})
	return mux, nil
}

// staticHandler 提供前端静态资源，并为 history 路由做 index.html 回退。
type staticHandler struct {
	files fs.FS
}

func (h *staticHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if requestHost(r) == "localhost" {
		target := appURL + strings.TrimPrefix(r.URL.Path, "/")
		if r.URL.RawQuery != "" {
			target += "?" + r.URL.RawQuery
		}
		http.Redirect(w, r, target, http.StatusFound)
		return
	}

	name := resolveName(h.files, r.URL.Path)
	if name == "" {
		http.NotFound(w, r)
		return
	}

	// 直接读出内容再交给 ServeContent：内置的 http.FileServer 会把
	// "/index.html" 再重定向到 "./"，导致首页 301 抖动。
	data, err := fs.ReadFile(h.files, name)
	if err != nil {
		http.NotFound(w, r)
		return
	}

	setCacheHeader(w, name)
	if contentType := mime.TypeByExtension(path.Ext(name)); contentType != "" {
		w.Header().Set("Content-Type", contentType)
	}
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
}

// resolveName 把请求路径映射到内置文件；返回空串表示应当 404。
func resolveName(files fs.FS, urlPath string) string {
	name := strings.TrimPrefix(path.Clean("/"+urlPath), "/")
	if name == "" || name == "." {
		return "index.html"
	}
	if info, err := fs.Stat(files, name); err == nil && !info.IsDir() {
		return name
	}
	// 带扩展名的缺失资源必须 404，否则会把图片请求错误地回成 HTML。
	if strings.Contains(path.Base(name), ".") {
		return ""
	}
	return "index.html"
}

// setCacheHeader 让带哈希的 assets 长期缓存，入口 HTML 每次校验。
func setCacheHeader(w http.ResponseWriter, name string) {
	switch {
	case strings.HasPrefix(name, "assets/"):
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	case name == "index.html":
		w.Header().Set("Cache-Control", "no-cache")
	}
}

// requestHost 取出不带端口的主机名。
func requestHost(r *http.Request) string {
	if host, _, err := net.SplitHostPort(r.Host); err == nil {
		return host
	}
	return r.Host
}

// registerMIMETypes 显式登记类型，避免 Windows 注册表给出错误的 Content-Type
// 导致浏览器拒绝执行脚本（表现为白屏）。
func registerMIMETypes() {
	types := map[string]string{
		".css":         "text/css; charset=utf-8",
		".js":          "text/javascript; charset=utf-8",
		".mjs":         "text/javascript; charset=utf-8",
		".json":        "application/json; charset=utf-8",
		".map":         "application/json; charset=utf-8",
		".svg":         "image/svg+xml",
		".webp":        "image/webp",
		".woff2":       "font/woff2",
		".webmanifest": "application/manifest+json",
	}
	for ext, value := range types {
		// 与扩展名绑定的类型不受系统注册表影响。
		_ = mime.AddExtensionType(ext, value)
	}
}

// alive 探测本程序是否已在运行。
func alive() bool {
	client := http.Client{Timeout: 800 * time.Millisecond}
	resp, err := client.Get(appURL + "__ping")
	if err != nil {
		return false
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 64))
	if err != nil {
		return false
	}
	return resp.StatusCode == http.StatusOK && strings.TrimSpace(string(body)) == pingBody
}

// requestShutdown 通知已运行实例退出。
func requestShutdown() error {
	client := http.Client{Timeout: 2 * time.Second}
	resp, err := client.Get(appURL + "__shutdown")
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return errUnexpectedStatus
	}
	return nil
}
