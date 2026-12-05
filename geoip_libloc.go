// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build libloc && cgo

package main

/*
#cgo LDFLAGS: -lloc
#include <stdio.h>
#include <stdlib.h>
#include <libloc/libloc.h>
#include <libloc/database.h>
#include <libloc/network.h>
#include <libloc/as.h>
#include <libloc/country.h>

// Keep the verified file mapped via libloc, not a Go copy of its contents.
static int threatmap_open(const char *path, const char *keypath, struct loc_database **out) {
    struct loc_ctx *ctx = NULL;
    struct loc_database *db = NULL;
    FILE *f = fopen(path, "rb");
    if (!f) return 1;
    if (loc_new(&ctx) != 0) { fclose(f); return 2; }
    int rc = loc_database_new(ctx, &db, f);
    fclose(f);
    loc_unref(ctx);
    if (rc != 0 || !db) return 3;
    FILE *key = fopen(keypath, "rb");
    if (!key) { loc_database_unref(db); return 4; }
    rc = loc_database_verify(db, key);
    fclose(key);
    if (rc != 0) { loc_database_unref(db); return 5; }
    *out = db;
    return 0;
}
*/
import "C"

import (
	"fmt"
	"net/netip"
	"os"
	"sync"
	"time"
	"unsafe"
)

type nativeGeo struct {
	mu     sync.Mutex // libloc uses internal reference counts; serialize access and close.
	db     *C.struct_loc_database
	status geoStatus
}

func openGeoIP(path string) (geoDatabase, error) {
	return openNativeGeo(path, locationKey)
}

func openNativeGeo(path, key string) (*nativeGeo, error) {
	// Reject missing/non-regular/obviously truncated files before entering C.
	info, err := os.Stat(path)
	if err != nil {
		return nil, fmt.Errorf("GeoIP database: %w", err)
	}
	if !info.Mode().IsRegular() || info.Size() < 4096 {
		return nil, fmt.Errorf("GeoIP database is not a valid regular file")
	}
	p, k := C.CString(path), C.CString(key)
	defer C.free(unsafe.Pointer(p))
	defer C.free(unsafe.Pointer(k))
	var db *C.struct_loc_database
	if rc := C.threatmap_open(p, k, &db); rc != 0 {
		return nil, fmt.Errorf("GeoIP open/verification failed (code %d: 1=file, 2=context, 3=format, 4=key, 5=signature)", int(rc))
	}
	return &nativeGeo{db: db, status: locationStatus(time.Unix(int64(C.loc_database_created_at(db)), 0))}, nil
}

func (g *nativeGeo) Status() geoStatus { return g.status }

func (g *nativeGeo) Close() {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.db != nil {
		C.loc_database_unref(g.db)
		g.db = nil
	}
}

func (g *nativeGeo) Lookup(ip string) *locationInfo {
	addr, err := netip.ParseAddr(ip)
	if err != nil || addr.Zone() != "" {
		return nil
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.db == nil {
		return nil
	}
	p := C.CString(addr.Unmap().String())
	defer C.free(unsafe.Pointer(p))
	var n *C.struct_loc_network
	if C.loc_database_lookup_from_string(g.db, p, &n) != 0 || n == nil {
		return nil
	}
	defer C.loc_network_unref(n)
	cc := C.loc_network_get_country_code(n)
	out := &locationInfo{
		Country: C.GoString(cc),
		ASN:     uint32(C.loc_network_get_asn(n)),
		Network: C.GoString(C.loc_network_str(n)),
		Hostile: C.loc_network_has_flag(n, C.LOC_NETWORK_FLAG_DROP) > 0,
		Anycast: C.loc_network_has_flag(n, C.LOC_NETWORK_FLAG_ANYCAST) > 0,
		Proxy:   C.loc_network_has_flag(n, C.LOC_NETWORK_FLAG_ANONYMOUS_PROXY) > 0,
	}
	// Special/unknown codes must not be presented as actual countries.
	if len(out.Country) != 2 || out.Country[0] < 'A' || out.Country[0] > 'Z' || out.Country[1] < 'A' || out.Country[1] > 'Z' || out.Country == "XX" || out.Country == "ZZ" || out.Country == "XD" {
		out.Country = ""
	}
	if out.Country != "" {
		var country *C.struct_loc_country
		if C.loc_database_get_country(g.db, &country, cc) == 0 && country != nil {
			out.CountryName = C.GoString(C.loc_country_get_name(country))
			C.loc_country_unref(country)
		}
	}
	if out.ASN != 0 {
		var as *C.struct_loc_as
		if C.loc_database_get_as(g.db, &as, C.uint32_t(out.ASN)) == 0 && as != nil {
			out.Org = C.GoString(C.loc_as_get_name(as))
			C.loc_as_unref(as)
		}
	}
	return out
}
