// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"io"
	"os"
	"strings"
	"testing"
)

func TestBuildIdentityValidation(t *testing.T) {
	revision, hash := strings.Repeat("a", 40), strings.Repeat("b", 64)
	for _, b := range []buildIdentity{
		currentBuild(),
		{"1.0.0-dev", developmentPatch, "unknown", hash, "linux/amd64"},
		{"1.0.0-rc.1", developmentPatch, revision, hash, "linux/arm64"},
		{"1.0.0", developmentPatch, revision, hash, "linux/amd64"},
	} {
		if err := b.validate(); err != nil {
			t.Fatalf("valid build rejected: %v", err)
		}
	}
	for _, version := range []string{"", "development", "latest", "v1.0.0", "01.0.0", "1.0.0-rc.0", "1.0.0-rc.01", "1.0.0\n", "1.0.0-dev extra", "1." + strings.Repeat("1", 100) + ".0"} {
		b := buildIdentity{version, developmentPatch, revision, hash, "linux/amd64"}
		if b.validate() == nil {
			t.Errorf("accepted invalid version %q", version)
		}
	}
	for _, metadata := range [][2]string{{"unknown", hash}, {revision, "unknown"}, {revision + "\n", hash}, {revision, hash + "\n"}, {strings.Repeat("A", 40), hash}, {revision, strings.Repeat("x", 64)}} {
		b := buildIdentity{"1.0.0-rc.1", developmentPatch, metadata[0], metadata[1], "linux/amd64"}
		if b.validate() == nil {
			t.Errorf("accepted invalid release identity: %v", metadata)
		}
	}
}

func TestVersionBypassesRuntimeConfiguration(t *testing.T) {
	t.Setenv("DEMO_MODE", "not-a-boolean")
	t.Setenv("IPFIRE_IP", "invalid")
	t.Setenv("ADMIN_PASSWORD_FILE", "/nonexistent")
	t.Setenv("IMAGE_VERSION", "tampered")
	t.Setenv("SOURCE_REVISION", "tampered")
	oldArgs, oldStdout := os.Args, os.Stdout
	t.Cleanup(func() { os.Args, os.Stdout = oldArgs, oldStdout })
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	os.Args, os.Stdout = []string{"threatmap", "--version"}, w
	err = run()
	if closeErr := w.Close(); closeErr != nil {
		t.Fatal(closeErr)
	}
	os.Stdout = oldStdout
	if err != nil {
		t.Fatal(err)
	}
	got, err := io.ReadAll(r)
	if err != nil {
		t.Fatal(err)
	}
	var expected bytes.Buffer
	if err := currentBuild().writeVersion(&expected); err != nil {
		t.Fatal(err)
	}
	if string(got) != expected.String() || strings.Contains(string(got), "tampered") {
		t.Fatalf("wrong version: %s", got)
	}
	os.Args = []string{"threatmap", "--version", "extra"}
	if err := run(); err == nil || !strings.Contains(err.Error(), "without additional arguments") {
		t.Fatal("version accepted unexpected arguments:", err)
	}
}

func TestBuildIdentityHTML(t *testing.T) {
	b := currentBuild()
	html := buildIdentityHTML(b)
	for _, value := range []string{b.Version, b.Patch, b.SourceRevision, b.SourceSHA256, b.Platform} {
		if !strings.Contains(html, "<code>"+value+"</code>") {
			t.Errorf("missing build identity field: %s", value)
		}
	}
	b.Version = "<script>alert(1)</script>"
	if value := buildIdentityHTML(b); strings.Contains(value, "<script>") || !strings.Contains(value, "&lt;script&gt;") {
		t.Fatal("unescaped build metadata")
	}
}
