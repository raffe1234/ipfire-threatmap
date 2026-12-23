// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package web

import (
	"bytes"
	"os"
	"testing"
)

// Moving the embeds into their own package must preserve each served asset
// exactly, including the HTML fragments used by both public and Admin views.
func TestEmbeddedBrowserAssets(t *testing.T) {
	assets := map[string][]byte{
		"country-flags.svg":    CountryFlags,
		"situationroom.html":   SituationRoomPage,
		"situationroom.js":     SituationRoomScript,
		"situationroom.css":    SituationRoomCSS,
		"skins.css":            SkinsCSS,
		"skins.js":             SkinsScript,
		"index.html":           DashboardPage,
		"demo-controls.html":   []byte(DemoControlsHTML),
		"demo-controls.js":     DemoControlsScript,
		"dashboard.js":         DashboardScript,
		"world-data.js":        WorldData,
		"map.js":               MapScript,
		"live.js":              LiveScript,
		"stats.js":             StatsScript,
		"overview.js":          OverviewScript,
		"activity.js":          ActivityScript,
		"ips.js":               IPSScript,
		"dns.js":               DNSScript,
		"blocklists.js":        BlocklistScript,
		"history.js":           HistoryScript,
		"settings.html":        SettingsPage,
		"preferences.js":       PreferencesScript,
		"screen-protection.js": ScreenProtectionScript,
		"display-profiles.js":  DisplayProfilesScript,
		"display-rotation.js":  DisplayRotationScript,
		"settings.js":          SettingsScript,
		"theme.css":            ThemeCSS,
		"setup.html":           []byte(SetupHTML),
		"about.html":           []byte(AboutHTML),
		"credits.html":         []byte(CreditsHTML),
	}
	for name, embedded := range assets {
		t.Run(name, func(t *testing.T) {
			source, err := os.ReadFile(name)
			if err != nil {
				t.Fatal(err)
			}
			if len(embedded) == 0 || !bytes.Equal(embedded, source) {
				t.Fatal("embedded asset does not match the project source")
			}
		})
	}
}
