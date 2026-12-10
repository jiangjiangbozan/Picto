package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// 旧版没有 /__version 时，SPA 回退会返回 200 + HTML；解析必须把这种情况
// 判为“无法读取版本”，而不是把首页源码当版本号。
func TestParseVersionBody(t *testing.T) {
	cases := []struct {
		name       string
		statusCode int
		body       string
		want       string
	}{
		{name: "正常版本", statusCode: 200, body: "picto-version:v0.2.0-20261209\n", want: "v0.2.0-20261209"},
		{name: "旧版HTML回退", statusCode: 200, body: "<!DOCTYPE html><html></html>", want: ""},
		{name: "非200", statusCode: 404, body: "picto-version:v0.2.0", want: ""},
		{name: "空响应", statusCode: 200, body: "", want: ""},
	}

	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			got := parseVersionBody(testCase.statusCode, []byte(testCase.body))
			if got != testCase.want {
				t.Fatalf("parseVersionBody() = %q, want %q", got, testCase.want)
			}
		})
	}
}

// 新的启动器必须能把自己的版本暴露给下一次启动；否则新版永远无法判断旧版。
func TestVersionEndpoint(t *testing.T) {
	previous := buildVersion
	buildVersion = "test-version"
	t.Cleanup(func() { buildVersion = previous })

	handler, err := newHandler()
	if err != nil {
		t.Fatalf("newHandler() error = %v", err)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/__version", nil))

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	if got, want := recorder.Body.String(), versionPrefix+"test-version"; got != want {
		t.Fatalf("body = %q, want %q", got, want)
	}
	if got := recorder.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("Cache-Control = %q, want no-store", got)
	}
}
