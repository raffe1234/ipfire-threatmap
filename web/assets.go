// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

// Package web contains the explicitly embedded, project-owned browser assets.
// The server treats all values as read-only. No files need to be installed
// beside the executable and no arbitrary filesystem paths are served.
package web

import "embed"

//go:embed country-flags.svg
var CountryFlags []byte

//go:embed situationroom.html
var SituationRoomPage []byte

//go:embed situationroom.js
var SituationRoomScript []byte

//go:embed situationroom.css
var SituationRoomCSS []byte

//go:embed skins.css
var SkinsCSS []byte

//go:embed skins.js
var SkinsScript []byte

//go:embed index.html
var DashboardPage []byte

//go:embed demo-controls.html
var DemoControlsHTML string

//go:embed demo-controls.js
var DemoControlsScript []byte

//go:embed dashboard.js
var DashboardScript []byte

//go:embed world-data.js
var WorldData []byte

//go:embed map.js
var MapScript []byte

//go:embed live.js
var LiveScript []byte

//go:embed stats.js
var StatsScript []byte

//go:embed overview.js
var OverviewScript []byte

//go:embed activity.js
var ActivityScript []byte

//go:embed ips.js
var IPSScript []byte

//go:embed dns.js
var DNSScript []byte

//go:embed blocklists.js
var BlocklistScript []byte

//go:embed history.js
var HistoryScript []byte

//go:embed settings.html
var SettingsPage []byte

//go:embed preferences.js
var PreferencesScript []byte

//go:embed screen-protection.js
var ScreenProtectionScript []byte

//go:embed display-profiles.js
var DisplayProfilesScript []byte

//go:embed display-rotation.js
var DisplayRotationScript []byte

//go:embed settings.js
var SettingsScript []byte

//go:embed theme.css
var ThemeCSS []byte

//go:embed satellite/manifest.json satellite/atlantic-day.webp satellite/atlantic-night.webp satellite/atlantic-cloud.webp satellite/americas-day.webp satellite/americas-night.webp satellite/americas-cloud.webp satellite/asia-pacific-day.webp satellite/asia-pacific-night.webp satellite/asia-pacific-cloud.webp
var SatelliteAssets embed.FS

//go:embed skin-art/aurora.webp skin-art/winter.webp skin-art/christmas.webp
var SkinAssets embed.FS

// These are static, project-owned fragments, not filesystem templates or
// instance configuration. Render the same content in public and Admin views.
//
//go:embed setup.html
var SetupHTML string

//go:embed about.html
var AboutHTML string

//go:embed credits.html
var CreditsHTML string
