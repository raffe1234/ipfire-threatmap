// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"
	"io"
	"regexp"
	"runtime"
	"strings"
)

// The patch is our development milestone, independent of the product version.
// Docker supplies the version and source identity at link time, not at runtime.
const developmentPatch = "019c-fix4.1"
const developmentVersion = "1.20.7-dev"

var (
	buildVersion      = developmentVersion
	buildRevision     = "unknown"
	buildSourceSHA256 = "unknown"
)

type buildIdentity struct {
	Version        string `json:"version"`
	Patch          string `json:"patch"`
	SourceRevision string `json:"source_revision"`
	SourceSHA256   string `json:"source_sha256"`
	Platform       string `json:"platform"`
}

func currentBuild() buildIdentity {
	return buildIdentity{buildVersion, developmentPatch, buildRevision, buildSourceSHA256, runtime.GOOS + "/" + runtime.GOARCH}
}

var (
	versionPattern  = regexp.MustCompile(`\A(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-dev|-rc\.[1-9][0-9]*)?\z`)
	revisionPattern = regexp.MustCompile(`\A[0-9a-f]{40}\z`)
	hashPattern     = regexp.MustCompile(`\A[0-9a-f]{64}\z`)
)

func (b buildIdentity) validate() error {
	if len(b.Version) > 100 || !versionPattern.MatchString(b.Version) {
		return fmt.Errorf("invalid build version")
	}
	if b.SourceRevision != "unknown" && !revisionPattern.MatchString(b.SourceRevision) {
		return fmt.Errorf("invalid build source revision")
	}
	if b.SourceSHA256 != "unknown" && !hashPattern.MatchString(b.SourceSHA256) {
		return fmt.Errorf("invalid build source SHA-256")
	}
	if !strings.HasSuffix(b.Version, "-dev") && (b.SourceRevision == "unknown" || b.SourceSHA256 == "unknown") {
		return fmt.Errorf("release-labelled build requires a source revision and archive SHA-256")
	}
	return nil
}

func (b buildIdentity) writeVersion(w io.Writer) error {
	_, err := fmt.Fprintf(w, "IPFire ThreatMap %s\nDevelopment patch: %s\nSource revision: %s\nSource archive SHA-256: %s\nPlatform: %s\n",
		b.Version, b.Patch, b.SourceRevision, b.SourceSHA256, b.Platform)
	return err
}
