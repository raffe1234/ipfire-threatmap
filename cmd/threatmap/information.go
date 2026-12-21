// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"
	"html"
	"net/http"
	"strings"

	"github.com/raffe1234/ipfire-threatmap/web"
)

type informationSection struct {
	id, title, body, helpPath string
}

var informationSections = []informationSection{
	{"setup", "Setup Guide", web.SetupHTML, "INSTALL.md"},
	{"about", "About", strings.Replace(web.AboutHTML, "<!-- build identity -->", buildIdentityHTML(currentBuild()), 1), ""},
	{"credits", "Licenses and credits", web.CreditsHTML, ""},
}

// Only immutable build metadata is shown; escape it even though the binary
// validates its version at startup. Never include runtime configuration.
func buildIdentityHTML(b buildIdentity) string {
	var out strings.Builder
	out.WriteString(`<dl class="build-identity">`)
	for _, row := range [][2]string{
		{"Version", b.Version}, {"Development patch", b.Patch}, {"Source revision", b.SourceRevision},
		{"Source archive SHA-256", b.SourceSHA256}, {"Platform", b.Platform},
	} {
		fmt.Fprintf(&out, "<dt>%s</dt><dd><code>%s</code></dd>", row[0], html.EscapeString(row[1]))
	}
	out.WriteString("</dl>")
	return out.String()
}

// Only fixed IDs and titles are interpolated into the navigation. No request
// parameters, credentials or runtime configuration are used by these pages.
func informationNavigation(active string) string {
	var links []string
	for _, section := range informationSections {
		current := ""
		if section.id == active {
			current = ` aria-current="page"`
		}
		links = append(links, `<a href="/`+section.id+`"`+current+`>`+section.title+`</a>`)
	}
	return `<nav aria-label="Information">` + strings.Join(links, " · ") + `</nav>`
}

func insertInformationSections(page string) string {
	var nav, content strings.Builder
	for _, section := range informationSections {
		fmt.Fprintf(&nav, `<a href="#%s">%s</a>`, section.id, section.title)
		fmt.Fprintf(&content, `<section class="settings-card" id="%s"><h2>%s`, section.id, section.title)
		if section.helpPath != "" {
			fmt.Fprintf(&content, ` <a class="help-link" href="https://github.com/raffe1234/ipfire-threatmap/blob/main/docs/%s" target="_blank" rel="noopener noreferrer" aria-label="%s help (opens in a new tab)" title="%s help (opens in a new tab)">?</a>`, html.EscapeString(section.helpPath), html.EscapeString(section.title), html.EscapeString(section.title))
		}
		fmt.Fprintf(&content, `</h2>%s</section>`, section.body)
	}
	page = strings.Replace(page, "<!-- information navigation -->", nav.String(), 1)
	return strings.Replace(page, "<!-- information sections -->", content.String(), 1)
}

func registerInformationRoutes(mux *http.ServeMux) {
	for _, section := range informationSections {
		// Pre-render each fixed public page once at route registration.
		page := `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>` +
			section.title + ` · IPFire ThreatMap</title><link rel="stylesheet" href="/assets/theme.css"><script src="/assets/preferences.js"></script>
<style>body{max-width:780px;margin:2rem auto;padding:0 1rem;line-height:1.55}h1{color:var(--accent);font-size:1.75rem}h2{font-size:1.5rem}h3{font-size:1.1rem;margin-top:1.6rem}li{margin:.6rem 0}a,code{overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--panel);padding:.8rem;border-radius:.35rem}nav{margin:1rem 0}nav [aria-current=page]{font-weight:bold;color:var(--text)}</style></head>
<body><header><h1>IPFire ThreatMap</h1><p><a href="/">Back to dashboard</a> · <a href="/?view=settings">Settings / Admin login</a></p>` +
			informationNavigation(section.id) + `</header><main><h2>` + section.title + `</h2>` + section.body + `</main></body></html>`
		mux.HandleFunc("GET /"+section.id, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			fmt.Fprint(w, page)
		})
	}
}
