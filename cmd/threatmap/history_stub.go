// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build !cgo

package main

import "fmt"

func openHistoryDB(c historyConfig) (historyDB, error) {
	return nil, fmt.Errorf("history requires a CGO-enabled build with SQLite")
}
