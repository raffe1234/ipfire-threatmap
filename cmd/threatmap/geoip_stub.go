// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build !libloc || !cgo

package main

import "fmt"

func openGeoIP(path string) (geoDatabase, error) {
	return nil, fmt.Errorf("GeoIP requires a build with CGO_ENABLED=1 and -tags libloc")
}
