// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import "time"

const locationKey = "/var/lib/location/signing-key.pem"

type locationInfo struct {
	Country     string `json:"country,omitempty"`
	CountryName string `json:"country_name,omitempty"`
	ASN         uint32 `json:"asn,omitempty"`
	Org         string `json:"organization,omitempty"`
	Network     string `json:"network,omitempty"`
	Hostile     bool   `json:"hostile"`
	Anycast     bool   `json:"anycast"`
	Proxy       bool   `json:"anonymous_proxy"`
}

type geoStatus struct {
	Enabled  bool          `json:"enabled"`
	Provider string        `json:"provider,omitempty"`
	Created  string        `json:"created,omitempty"`
	Verified bool          `json:"verified"`
	Updates  *updateStatus `json:"updates,omitempty"`
}

type geoDatabase interface {
	Lookup(string) *locationInfo
	Status() geoStatus
	Close()
}

func locationStatus(created time.Time) geoStatus {
	return geoStatus{Enabled: true, Provider: "IPFire Location", Created: created.UTC().Format(time.RFC3339), Verified: true}
}
