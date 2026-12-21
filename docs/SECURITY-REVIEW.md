# Dependency security review — 012j.3

**Historical evidence:** since 013b, vulnerability findings and reported fixes are advisory in the automated release process, regardless of severity. Evidence must still be present and valid. Historic recommendations and decisions below describe the first 1.0.0 launch, not additional gates for subsequent releases. See [RELEASE.md](RELEASE.md).

**Status: development evidence only; not release approval.** Reviewed 2026-12-18.
This review documents the findings of the native 012j.2-fix1 test, not a future
image. Do not suppress these findings in CI or equate a green run with security
clearance. At the time of this review, publication required a separate
maintainer decision; the current tag-triggered process is described in
[RELEASE.md](RELEASE.md).

## Exact evidence

- Git revision: `f45cdcaadf7cbbc1dfb10f7d56807f2c789db38f`.
- [Native CI run 50303275253](https://github.com/raffe1234/ipfire-threatmap/actions/runs/50303275253)
  passed for linux/amd64 and linux/arm64. The embedded project archive matched
  all 114 tracked files on each architecture.
- AMD64 evidence ZIP SHA-256:
  `0393b4cec21fadb7769fdbc2181a031bbec551bc6ae025701f6fc506ecd0c21c`.
- ARM64 evidence ZIP SHA-256:
  `75237931a68d97bebef2646f2b42bc92d4ec8b5ec214164cfebbe13ac789130b`.
- Scanner database SHA-256:
  `6e5e24f6085fd612f1af2cbd996c32e260d39c1b60a56ba36ef2b1cf29be5eb8`.
- Each inventory lists 82 installed binary packages and 57 distinct source
  package/version pairs. All 56 Debian source versions were indexed; the exact
  rebuilt libloc source was retained and verified. This is not a full download.
- Both architectures report identical source-package/ID findings: 199 OS
  scanner records, 99 distinct IDs across 23 source packages; no Go findings
  reported, and no scanner-reported available fixed version for any record.

| Severity | Records per architecture | Unique IDs |
| --- | ---: | ---: |
| Critical | 0 | 0 |
| High | 48 | 13 |
| Medium | 66 | 38 |
| Low | 67 | 35 |
| Unknown | 18 | 13 |
| Total | 199 | 99 |

The counts are scanner classifications, not exploitability assessments.
A single flaw can appear for multiple binary packages from the same Debian
source (for example 36 HIGH util-linux records represent four IDs). The base
distribution is Debian 13 stable; fixes in unstable/new upstream releases
are not necessarily available through stable signed APT. Do not infer that
`no-dsa` means fixed or that a reported lack of fixes applies indefinitely.
Consult the linked tracker entries and fresh scanner evidence for the actual
release candidate.

## Application exposure and limitations

Inspection of the saved, NAS-tested 012j.2 amd64 runtime (image configuration
SHA-256 `3a2a1a0cf5eb854385c9787f2f028573a4c63457562ea9d963b63c8d18fec006`)
using ELF dynamic dependency metadata showed:

- `/threatmap` needs libloc, libsqlite3 and libc. libloc needs libcrypto and
  libc; libcrypto needs zlib, zstd and libc; SQLite needs libm and libc.
- `xz` needs liblzma and libc, and is the only external command invoked by
  normal application code. The app does not load libstdc++ or libseccomp
  through this inspected dependency chain.
- dpkg-source, the sqlite3 CLI, bzip2recover, ACL/xattr CLI tools, systemd-homed,
  systemd-oomd and Perl Archive/Tar.pm were not present in the inspected
  image layers. infocmp, mount, nsenter, login, tar and perl were present.
  The local amd64 image inventory and libloc source manifest also match the
  CI amd64 evidence exactly; both CI architectures have the same source
  package/version pairs and libloc source manifest. ARM64 binary linkage was
  not separately inspected locally; native CI passed on both architectures.

The runtime runs as UID/GID 65532, with a read-only root filesystem, all
capabilities dropped and no-new-privileges in the supplied Compose setup.
Only the history and GeoIP data volumes require writes. Authenticated admin
functions do not expose shell, SQL, file upload or OS administration.
Restrict HTTP and UDP to intended networks/firewall sources. Use a strong
administrator secret; test credentials are not production credentials.
Host compromise, Docker control, malicious images or writable volume access
are separate trust boundaries. Host Docker/kernel vulnerabilities are not
covered by this image scan. Do not weaken seccomp/capabilities or mount
untrusted data as a workaround.

SQLite remains an active native dependency. Patch 012j.1 enables defensive
mode, disables trusted schemas and limits attached databases to zero before
queries. Fixed SQL/bound parameters and normal tables (no FTS/R-tree,
session, extension or arbitrary query API) reduce exposure. These controls
do not patch SQLite or make corrupt files safe. The installed 3.46.1 package
still has open Debian findings, including the WAL issue
[CVE-2026-119375](https://security-tracker.debian.org/tracker/CVE-2026-119375).
Use private volumes, never import history databases from untrusted sources,
and retain a verified backup and recovery procedure. Consider a stable
security update or separately tested source build if residual exposure cannot
be accepted. Do not introduce a new native dependency pipeline merely to
reduce scanner counts.

The libc resolver issue
[CVE-2026-148716](https://security-tracker.debian.org/tracker/CVE-2026-148716)
requires a compromised DNS service and RES_NOAAAA. The current build permits
CGO DNS resolution; no claim is made that every host configuration avoids
that path. Use trusted DNS and do not enable no-aaaa unnecessarily. Review
whether the Go-only resolver is appropriate separately rather than silently
changing resolution behavior. OpenSSL is used indirectly by libloc for
database signature verification, not as the network TLS stack.

The GeoIP updater performs HTTPS downloads, allows only HTTPS redirects,
caps compressed input at 32 MiB and expanded data at 128 MiB, uses a five
minute update context and runs xz in single-threaded decompression mode with
a 128 MiB decompression memory cap. Database signature verification precedes
activation, but follows decompression: it does not authenticate bytes before
the decoder handles them. Two xz advisories concern encoding; the third
concerns the x86 BCJ filter and unusually large buffers
([Debian tracker](https://security-tracker.debian.org/tracker/TEMP-0000000-6EAC3E)).
The bounds and trusted upstream reduce exposure; no independent proof of
decoder non-reachability was obtained. Recheck the stable package before
publication. Disabling automatic updates is an optional operational tradeoff,
not a substitute for updates.

The installed custom libloc source revision is 0.9.20-1+threatmap1.
[IPFire's upstream update record](https://lists.ipfire.org/ipfire-scm/4jD0lR4GcDz2xVw%40people01.haj.ipfire.org/T/)
documents 0.9.20. No independent exhaustive audit or verified scanner
coverage for this local rebuild was established. Check IPFire advisories and
releases separately before publication. Go 1.26.12 is recorded in both
build reports; zero Go findings is not a guarantee of no defects.

## Disposition of all recorded IDs

**N** = no identified normal runtime path to the reported operation under
the documented configuration and input model. **R** = residual exposure or
uncertainty involving an active dependency, malicious stored data, or
additional exploitation prerequisites. Neither means the package was fixed.
This is source-level usage and amd64 linkage triage, not a formal call-graph
analysis, exploit test or assertion of non-exploitability. For N findings
associated with host/build/maintenance commands, their safe operation remains
a separate concern. Each ID links to Debian's tracker (including temporary
IDs); the source package name links to the package's security status.

### [acl](https://security-tracker.debian.org/tracker/source-package/acl)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2026-54369](https://security-tracker.debian.org/tracker/CVE-2026-54369) | HIGH | 1 | **N** — No ACL-management operation or privileged pathname-changing caller in the application; libacl is not in the inspected executable dependency chain. |
| [CVE-2026-54370](https://security-tracker.debian.org/tracker/CVE-2026-54370) | MEDIUM | 1 | **N** — No ACL-management operation or privileged pathname-changing caller in the application; libacl is not in the inspected executable dependency chain. |

### [apt](https://security-tracker.debian.org/tracker/source-package/apt)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2011-3374](https://security-tracker.debian.org/tracker/CVE-2011-3374) | LOW | 2 | **N** — APT and apt-key are maintenance/build tools, not called by the service. |

### [attr](https://security-tracker.debian.org/tracker/source-package/attr)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2026-54371](https://security-tracker.debian.org/tracker/CVE-2026-54371) | MEDIUM | 1 | **N** — No xattr administration or getfattr/setfattr invocation by the service. |

### [bash](https://security-tracker.debian.org/tracker/source-package/bash)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [TEMP-0841856-B18BAF](https://security-tracker.debian.org/tracker/TEMP-0841856-B18BAF) | LOW | 1 | **N** — No shell evaluation of network input; application runs directly as PID 1. |

### [bzip2](https://security-tracker.debian.org/tracker/source-package/bzip2)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2026-42250](https://security-tracker.debian.org/tracker/CVE-2026-42250) | MEDIUM | 1 | **N** — bzip2recover is absent from the inspected runtime; not used by the service. |

### [coreutils](https://security-tracker.debian.org/tracker/source-package/coreutils)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2017-18018](https://security-tracker.debian.org/tracker/CVE-2017-18018) | LOW | 1 | **N** — No runtime invocation of the affected ownership, sorting, uniq or unexpand tools. |
| [CVE-2025-5278](https://security-tracker.debian.org/tracker/CVE-2025-5278) | LOW | 1 | **N** — No runtime invocation of the affected ownership, sorting, uniq or unexpand tools. |
| [CVE-2026-56391](https://security-tracker.debian.org/tracker/CVE-2026-56391) | LOW | 1 | **N** — No runtime invocation of the affected ownership, sorting, uniq or unexpand tools. |
| [CVE-2026-56392](https://security-tracker.debian.org/tracker/CVE-2026-56392) | LOW | 1 | **N** — No runtime invocation of the affected ownership, sorting, uniq or unexpand tools. |

### [dash](https://security-tracker.debian.org/tracker/source-package/dash)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2026-102473](https://security-tracker.debian.org/tracker/CVE-2026-102473) | LOW | 1 | **N** — No runtime shell evaluation of request, log or database data. |
| [CVE-2026-102474](https://security-tracker.debian.org/tracker/CVE-2026-102474) | LOW | 1 | **N** — No runtime shell evaluation of request, log or database data. |

### [diffutils](https://security-tracker.debian.org/tracker/source-package/diffutils)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2026-53910](https://security-tracker.debian.org/tracker/CVE-2026-53910) | LOW | 1 | **N** — No runtime diff of attacker-supplied files. |

### [dpkg](https://security-tracker.debian.org/tracker/source-package/dpkg)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2026-91094](https://security-tracker.debian.org/tracker/CVE-2026-91094) | HIGH | 1 | **N** — dpkg-source/quilt processing is absent from the runtime; trusted package build/collection is a separate exposure. |

### [gcc-14](https://security-tracker.debian.org/tracker/source-package/gcc-14)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2026-102010](https://security-tracker.debian.org/tracker/CVE-2026-102010) | MEDIUM | 3 | **N** — Reported C++ library code paths are not in the inspected ThreatMap or xz dependency chain; no C++ application code. |
| [CVE-2026-114690](https://security-tracker.debian.org/tracker/CVE-2026-114690) | MEDIUM | 3 | **N** — Reported C++ library code paths are not in the inspected ThreatMap or xz dependency chain; no C++ application code. |
| [CVE-2026-114691](https://security-tracker.debian.org/tracker/CVE-2026-114691) | MEDIUM | 3 | **N** — Reported C++ library code paths are not in the inspected ThreatMap or xz dependency chain; no C++ application code. |
| [CVE-2026-115455](https://security-tracker.debian.org/tracker/CVE-2026-115455) | MEDIUM | 3 | **N** — Reported C++ library code paths are not in the inspected ThreatMap or xz dependency chain; no C++ application code. |
| [CVE-2026-115456](https://security-tracker.debian.org/tracker/CVE-2026-115456) | LOW | 3 | **N** — Reported C++ library code paths are not in the inspected ThreatMap or xz dependency chain; no C++ application code. |
| [CVE-2026-125709](https://security-tracker.debian.org/tracker/CVE-2026-125709) | MEDIUM | 3 | **N** — Reported C++ library code paths are not in the inspected ThreatMap or xz dependency chain; no C++ application code. |
| [CVE-2026-95619](https://security-tracker.debian.org/tracker/CVE-2026-95619) | MEDIUM | 3 | **N** — Reported C++ library code paths are not in the inspected ThreatMap or xz dependency chain; no C++ application code. |

### [glibc](https://security-tracker.debian.org/tracker/source-package/glibc)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2010-4756](https://security-tracker.debian.org/tracker/CVE-2010-4756) | LOW | 2 | **N** — No identified libc glob or POSIX regex path taking external patterns; application uses Go string/regexp processing. |
| [CVE-2018-20796](https://security-tracker.debian.org/tracker/CVE-2018-20796) | LOW | 2 | **N** — No identified libc glob or POSIX regex path taking external patterns; application uses Go string/regexp processing. |
| [CVE-2019-1010022](https://security-tracker.debian.org/tracker/CVE-2019-1010022) | LOW | 2 | **R** — Mitigation-bypass/heap-address concerns depend on additional exploitation primitives; libc is linked. Not a claim that memory exploitation is impossible. |
| [CVE-2019-1010023](https://security-tracker.debian.org/tracker/CVE-2019-1010023) | LOW | 2 | **N** — No ldd invocation on external executables. |
| [CVE-2019-1010024](https://security-tracker.debian.org/tracker/CVE-2019-1010024) | LOW | 2 | **R** — Mitigation-bypass/heap-address concerns depend on additional exploitation primitives; libc is linked. Not a claim that memory exploitation is impossible. |
| [CVE-2019-1010025](https://security-tracker.debian.org/tracker/CVE-2019-1010025) | LOW | 2 | **R** — Mitigation-bypass/heap-address concerns depend on additional exploitation primitives; libc is linked. Not a claim that memory exploitation is impossible. |
| [CVE-2019-9192](https://security-tracker.debian.org/tracker/CVE-2019-9192) | LOW | 2 | **N** — No identified libc glob or POSIX regex path taking external patterns; application uses Go string/regexp processing. |
| [CVE-2026-145112](https://security-tracker.debian.org/tracker/CVE-2026-145112) | MEDIUM | 2 | **N** — No identified libc glob or POSIX regex path taking external patterns; application uses Go string/regexp processing. |
| [CVE-2026-146837](https://security-tracker.debian.org/tracker/CVE-2026-146837) | UNKNOWN | 2 | **N** — No external LANG selection or message-catalog upload; no identified catopen path. |
| [CVE-2026-146838](https://security-tracker.debian.org/tracker/CVE-2026-146838) | UNKNOWN | 2 | **N** — No configured CP1255/CP1258 conversion of network input. |
| [CVE-2026-148716](https://security-tracker.debian.org/tracker/CVE-2026-148716) | MEDIUM | 2 | **R** — Potential libc resolver crash requires a compromised DNS server and RES_NOAAAA; configured DNS remains trusted infrastructure. CGO resolver is possible. |

### [libseccomp](https://security-tracker.debian.org/tracker/source-package/libseccomp)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [TEMP-0000000-402D17](https://security-tracker.debian.org/tracker/TEMP-0000000-402D17) | UNKNOWN | 1 | **N** — In-image libseccomp is not linked by the application or xz and no filter-construction API is invoked. Host Docker/runtime libseccomp must be reviewed separately. |
| [TEMP-0000000-414660](https://security-tracker.debian.org/tracker/TEMP-0000000-414660) | UNKNOWN | 1 | **N** — In-image libseccomp is not linked by the application or xz and no filter-construction API is invoked. Host Docker/runtime libseccomp must be reviewed separately. |
| [TEMP-0000000-43231F](https://security-tracker.debian.org/tracker/TEMP-0000000-43231F) | UNKNOWN | 1 | **N** — In-image libseccomp is not linked by the application or xz and no filter-construction API is invoked. Host Docker/runtime libseccomp must be reviewed separately. |
| [TEMP-0000000-AE2C66](https://security-tracker.debian.org/tracker/TEMP-0000000-AE2C66) | UNKNOWN | 1 | **N** — In-image libseccomp is not linked by the application or xz and no filter-construction API is invoked. Host Docker/runtime libseccomp must be reviewed separately. |
| [TEMP-0000000-ED49F3](https://security-tracker.debian.org/tracker/TEMP-0000000-ED49F3) | UNKNOWN | 1 | **N** — In-image libseccomp is not linked by the application or xz and no filter-construction API is invoked. Host Docker/runtime libseccomp must be reviewed separately. |
| [TEMP-0000000-F88C7E](https://security-tracker.debian.org/tracker/TEMP-0000000-F88C7E) | UNKNOWN | 1 | **N** — In-image libseccomp is not linked by the application or xz and no filter-construction API is invoked. Host Docker/runtime libseccomp must be reviewed separately. |
| [TEMP-0000000-FCA4C0](https://security-tracker.debian.org/tracker/TEMP-0000000-FCA4C0) | UNKNOWN | 1 | **N** — In-image libseccomp is not linked by the application or xz and no filter-construction API is invoked. Host Docker/runtime libseccomp must be reviewed separately. |

### [ncurses](https://security-tracker.debian.org/tracker/source-package/ncurses)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2025-6141](https://security-tracker.debian.org/tracker/CVE-2025-6141) | LOW | 3 | **N** — No terminfo/termcap file input or terminal utility invocation; infocmp is present but not called. TUI is not an application feature. |
| [CVE-2025-69720](https://security-tracker.debian.org/tracker/CVE-2025-69720) | HIGH | 3 | **N** — No terminfo/termcap file input or terminal utility invocation; infocmp is present but not called. TUI is not an application feature. |

### [openssl](https://security-tracker.debian.org/tracker/source-package/openssl)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2026-121481](https://security-tracker.debian.org/tracker/CVE-2026-121481) | LOW | 3 | **N** — The native library is used for GeoIP verification, not the reported OpenSSL DTLS or giant EVP_EncodeBlock inputs; application HTTP/TLS is Go. |
| [CVE-2026-95690](https://security-tracker.debian.org/tracker/CVE-2026-95690) | MEDIUM | 3 | **N** — The native library is used for GeoIP verification, not the reported OpenSSL DTLS or giant EVP_EncodeBlock inputs; application HTTP/TLS is Go. |

### [pam](https://security-tracker.debian.org/tracker/source-package/pam)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2026-137898](https://security-tracker.debian.org/tracker/CVE-2026-137898) | LOW | 4 | **N** — No PAM authentication, pam_userdb or pam_econf use; application has its own admin authentication. |
| [CVE-2026-54411](https://security-tracker.debian.org/tracker/CVE-2026-54411) | MEDIUM | 4 | **N** — No PAM authentication, pam_userdb or pam_econf use; application has its own admin authentication. |

### [perl](https://security-tracker.debian.org/tracker/source-package/perl)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2011-4116](https://security-tracker.debian.org/tracker/CVE-2011-4116) | LOW | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-139841](https://security-tracker.debian.org/tracker/CVE-2026-139841) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-139842](https://security-tracker.debian.org/tracker/CVE-2026-139842) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-139843](https://security-tracker.debian.org/tracker/CVE-2026-139843) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-139845](https://security-tracker.debian.org/tracker/CVE-2026-139845) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-148636](https://security-tracker.debian.org/tracker/CVE-2026-148636) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-151128](https://security-tracker.debian.org/tracker/CVE-2026-151128) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-151129](https://security-tracker.debian.org/tracker/CVE-2026-151129) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-15534](https://security-tracker.debian.org/tracker/CVE-2026-15534) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-40558](https://security-tracker.debian.org/tracker/CVE-2026-40558) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-82560](https://security-tracker.debian.org/tracker/CVE-2026-82560) | MEDIUM | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |
| [CVE-2026-9538](https://security-tracker.debian.org/tracker/CVE-2026-9538) | HIGH | 1 | **N** — No Perl evaluation, module loading, FTP or archive processing by the application. Runtime has perl-base only; Archive/Tar.pm absent in inspected image. |

### [shadow](https://security-tracker.debian.org/tracker/source-package/shadow)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2007-5686](https://security-tracker.debian.org/tracker/CVE-2007-5686) | LOW | 2 | **N** — No runtime account management, subordinate-ID allocation or host login setup. |
| [CVE-2024-56433](https://security-tracker.debian.org/tracker/CVE-2024-56433) | LOW | 2 | **N** — No runtime account management, subordinate-ID allocation or host login setup. |
| [TEMP-0628843-DBAD28](https://security-tracker.debian.org/tracker/TEMP-0628843-DBAD28) | LOW | 2 | **N** — No runtime account management, subordinate-ID allocation or host login setup. |

### [sqlite3](https://security-tracker.debian.org/tracker/source-package/sqlite3)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2021-45346](https://security-tracker.debian.org/tracker/CVE-2021-45346) | LOW | 1 | **R** — Corrupt or attacker-replaced database/WAL may reach SQLite through normal history reads. Private volumes and no upload reduce access, not parser risk. |
| [CVE-2025-70873](https://security-tracker.debian.org/tracker/CVE-2025-70873) | LOW | 1 | **N** — ZIP virtual-table extension not used; no ZIP import or extension loading. |
| [CVE-2026-119371](https://security-tracker.debian.org/tracker/CVE-2026-119371) | MEDIUM | 1 | **R** — Crafted SQL expression/view path; no user SQL, but an altered on-disk schema is a separate trust boundary. |
| [CVE-2026-119372](https://security-tracker.debian.org/tracker/CVE-2026-119372) | MEDIUM | 1 | **R** — FTS/FTS5 not created or queried by normal application SQL. Do not treat a maliciously substituted database/schema as trustworthy. |
| [CVE-2026-119373](https://security-tracker.debian.org/tracker/CVE-2026-119373) | HIGH | 1 | **R** — FTS/FTS5 not created or queried by normal application SQL. Do not treat a maliciously substituted database/schema as trustworthy. |
| [CVE-2026-119374](https://security-tracker.debian.org/tracker/CVE-2026-119374) | HIGH | 1 | **R** — FTS/FTS5 not created or queried by normal application SQL. Do not treat a maliciously substituted database/schema as trustworthy. |
| [CVE-2026-119375](https://security-tracker.debian.org/tracker/CVE-2026-119375) | MEDIUM | 1 | **R** — Corrupt or attacker-replaced database/WAL may reach SQLite through normal history reads. Private volumes and no upload reduce access, not parser risk. |
| [CVE-2026-119376](https://security-tracker.debian.org/tracker/CVE-2026-119376) | MEDIUM | 1 | **N** — No untrusted SQL interface, extension loading or affected extension calls; history uses fixed statements and bound values. |
| [CVE-2026-119377](https://security-tracker.debian.org/tracker/CVE-2026-119377) | LOW | 1 | **N** — No untrusted SQL interface, extension loading or affected extension calls; history uses fixed statements and bound values. |
| [CVE-2026-119378](https://security-tracker.debian.org/tracker/CVE-2026-119378) | MEDIUM | 1 | **R** — R-tree unused; a substituted database/schema remains outside the normal input model. |
| [CVE-2026-119379](https://security-tracker.debian.org/tracker/CVE-2026-119379) | HIGH | 1 | **N** — No session/changeset API or changeset import. |
| [CVE-2026-119586](https://security-tracker.debian.org/tracker/CVE-2026-119586) | HIGH | 1 | **N** — SQLite CLI and .recover absent; never pipe recovery output from an untrusted database into a shell. |
| [CVE-2026-119591](https://security-tracker.debian.org/tracker/CVE-2026-119591) | MEDIUM | 1 | **R** — Crafted SQL expression/view path; no user SQL, but an altered on-disk schema is a separate trust boundary. |
| [CVE-2026-145576](https://security-tracker.debian.org/tracker/CVE-2026-145576) | MEDIUM | 1 | **N** — ZIP virtual-table extension not used; no ZIP import or extension loading. |
| [CVE-2026-145577](https://security-tracker.debian.org/tracker/CVE-2026-145577) | MEDIUM | 1 | **N** — No untrusted INSERT-SELECT interface or user-defined authorizer policy. |
| [CVE-2026-152923](https://security-tracker.debian.org/tracker/CVE-2026-152923) | UNKNOWN | 1 | **R** — FTS/FTS5 not created or queried by normal application SQL. Do not treat a maliciously substituted database/schema as trustworthy. |
| [CVE-2026-50812](https://security-tracker.debian.org/tracker/CVE-2026-50812) | MEDIUM | 1 | **N** — No session/changeset API or changeset import. |
| [CVE-2026-50813](https://security-tracker.debian.org/tracker/CVE-2026-50813) | MEDIUM | 1 | **N** — No session/changeset API or changeset import. |

### [systemd](https://security-tracker.debian.org/tracker/source-package/systemd)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2013-4392](https://security-tracker.debian.org/tracker/CVE-2013-4392) | LOW | 2 | **N** — Only client libraries installed, not homed, oomd or journald services; ThreatMap is PID 1. |
| [CVE-2023-31437](https://security-tracker.debian.org/tracker/CVE-2023-31437) | LOW | 2 | **N** — Only client libraries installed, not homed, oomd or journald services; ThreatMap is PID 1. |
| [CVE-2023-31438](https://security-tracker.debian.org/tracker/CVE-2023-31438) | LOW | 2 | **N** — Only client libraries installed, not homed, oomd or journald services; ThreatMap is PID 1. |
| [CVE-2023-31439](https://security-tracker.debian.org/tracker/CVE-2023-31439) | LOW | 2 | **N** — Only client libraries installed, not homed, oomd or journald services; ThreatMap is PID 1. |
| [CVE-2026-15059](https://security-tracker.debian.org/tracker/CVE-2026-15059) | MEDIUM | 2 | **N** — Only client libraries installed, not homed, oomd or journald services; ThreatMap is PID 1. |
| [CVE-2026-16742](https://security-tracker.debian.org/tracker/CVE-2026-16742) | HIGH | 2 | **N** — Only client libraries installed, not homed, oomd or journald services; ThreatMap is PID 1. |

### [sysvinit](https://security-tracker.debian.org/tracker/source-package/sysvinit)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [TEMP-0517018-A83CE6](https://security-tracker.debian.org/tracker/TEMP-0517018-A83CE6) | LOW | 1 | **N** — No host installer or init scripts invoked by the application. |

### [tar](https://security-tracker.debian.org/tracker/source-package/tar)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2005-2541](https://security-tracker.debian.org/tracker/CVE-2005-2541) | LOW | 1 | **N** — Tar is not invoked during normal service operation. Build and source-retention archive handling are separate trusted maintainer tasks. |
| [CVE-2026-18477](https://security-tracker.debian.org/tracker/CVE-2026-18477) | MEDIUM | 1 | **N** — Tar is not invoked during normal service operation. Build and source-retention archive handling are separate trusted maintainer tasks. |
| [CVE-2026-18508](https://security-tracker.debian.org/tracker/CVE-2026-18508) | MEDIUM | 1 | **N** — Tar is not invoked during normal service operation. Build and source-retention archive handling are separate trusted maintainer tasks. |
| [CVE-2026-5704](https://security-tracker.debian.org/tracker/CVE-2026-5704) | MEDIUM | 1 | **N** — Tar is not invoked during normal service operation. Build and source-retention archive handling are separate trusted maintainer tasks. |
| [TEMP-0290435-0B57B5](https://security-tracker.debian.org/tracker/TEMP-0290435-0B57B5) | LOW | 1 | **N** — Tar is not invoked during normal service operation. Build and source-retention archive handling are separate trusted maintainer tasks. |

### [util-linux](https://security-tracker.debian.org/tracker/source-package/util-linux)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [CVE-2022-0563](https://security-tracker.debian.org/tracker/CVE-2022-0563) | LOW | 9 | **N** — No login/PAM, mount, namespace entry or privileged filesystem operation invoked at runtime; container capabilities dropped and no-new-privileges enabled. |
| [CVE-2026-3184](https://security-tracker.debian.org/tracker/CVE-2026-3184) | MEDIUM | 9 | **N** — No login/PAM, mount, namespace entry or privileged filesystem operation invoked at runtime; container capabilities dropped and no-new-privileges enabled. |
| [CVE-2026-76642](https://security-tracker.debian.org/tracker/CVE-2026-76642) | HIGH | 9 | **N** — No login/PAM, mount, namespace entry or privileged filesystem operation invoked at runtime; container capabilities dropped and no-new-privileges enabled. |
| [CVE-2026-78408](https://security-tracker.debian.org/tracker/CVE-2026-78408) | HIGH | 9 | **N** — No login/PAM, mount, namespace entry or privileged filesystem operation invoked at runtime; container capabilities dropped and no-new-privileges enabled. |
| [CVE-2026-78409](https://security-tracker.debian.org/tracker/CVE-2026-78409) | HIGH | 9 | **N** — No login/PAM, mount, namespace entry or privileged filesystem operation invoked at runtime; container capabilities dropped and no-new-privileges enabled. |
| [CVE-2026-78410](https://security-tracker.debian.org/tracker/CVE-2026-78410) | HIGH | 9 | **N** — No login/PAM, mount, namespace entry or privileged filesystem operation invoked at runtime; container capabilities dropped and no-new-privileges enabled. |

### [xz-utils](https://security-tracker.debian.org/tracker/source-package/xz-utils)

| ID | Severity | Records | Disposition and rationale |
| --- | --- | ---: | --- |
| [TEMP-0000000-071C74](https://security-tracker.debian.org/tracker/TEMP-0000000-071C74) | UNKNOWN | 2 | **N** — Application uses decompression only; the two reported encoder issues do not match that use. |
| [TEMP-0000000-6EAC3E](https://security-tracker.debian.org/tracker/TEMP-0000000-6EAC3E) | UNKNOWN | 2 | **R** — Reported x86 filter condition involves a very large buffer; input/output and memory limits greatly constrain the path, but decoder behavior was not independently audited. |
| [TEMP-0000000-BA0480](https://security-tracker.debian.org/tracker/TEMP-0000000-BA0480) | UNKNOWN | 2 | **N** — Application uses decompression only; the two reported encoder issues do not match that use. |

All 99 IDs are represented: 85 N and 14 R. In particular, the
13 HIGH IDs include 11 with no identified normal application path and two
FTS findings retained as residual because database/schema substitution is
outside the normal input model. No CRITICAL findings were reported.

## Release decision for this evidence

- Continue development on the current stable base; do not mix unstable
  packages into stable solely to achieve a clean scanner report. The findings
  above have not been independently reproduced. Refresh packages and rerun
  native CI for the exact candidate; review any new/changed findings and
  upstream security fixes, including Go, libloc, SQLite, libc and xz.
- Maintain the runtime isolation, trusted DNS/GeoIP and private volumes
  specified above. A public release requires an explicit maintainer decision
  on the residual risks after candidate verification, not a permanent
  exception or scanner ignore rule. The current tests do not establish remote
  exploitability or prove the absence of it.
- Retain and verify all applicable source/build materials, including Go and
  exact runtime sources; complete the build-input and asset/license review.
  Preserve these separately from transient CI artifacts. See
  [DISTRIBUTION.md](DISTRIBUTION.md).
- Complete clean-install/rollback testing and authorize a separate publication
  workflow and release. No registry push is authorized by this review.

## 012l preflight delta

Reviewed 2026-12-18 against the downloaded, hash-verified
[registry rehearsal run 50320859124](https://github.com/raffe1234/ipfire-threatmap/actions/runs/50320859124)
at revision `79ea58209636e83d60b60e3b5d2cd7a91a25ea32`. The original
012j.3 table remains an historical review; the following is its delta,
not a new blanket vulnerability acceptance. See [DISTRIBUTION.md](DISTRIBUTION.md#verified-development-rehearsal-012l)
for artifact identities and practical verification.

The two architectures report the same package/ID findings. The runtime
source/version inventories and libloc source manifest still match the
verified retained collection (57 source/version pairs). The scanner
database SHA-256 was
`3e29090531c325ec46429200b8e695920a84c0843037e0853ad7bc9c84768b53`.
There were 203 OS records and 103 distinct IDs, no Go findings reported
and no scanner-reported available fixed version.

| Severity | Previous records | 012l records | 012l distinct IDs |
| --- | ---: | ---: | ---: |
| Critical | 0 | 0 | 0 |
| High | 48 | 50 | 14 |
| Medium | 66 | 66 | 38 |
| Low | 67 | 67 | 35 |
| Unknown | 18 | 20 | 16 |
| Total | 199 | 203 | 103 |

No previously reported package/ID finding was removed. One previously
reviewed ID changed classification from UNKNOWN to HIGH (two binary
package records, glibc). Four new IDs affect the installed SQLite package
and are reported as UNKNOWN. On review, Debian 13 stable's tracker still
listed these installed library versions as vulnerable. The absence of a
reported fix is not a permanent status.

| ID | 012l severity | Records | Updated disposition |
| --- | --- | ---: | --- |
| [CVE-2026-146838](https://security-tracker.debian.org/tracker/CVE-2026-146838) | HIGH | 2 | **N**, unchanged rationale: no identified CP1255/CP1258 conversion of network input. Severity changed, not the underlying flaw. |
| [CVE-2026-154739](https://security-tracker.debian.org/tracker/CVE-2026-154739) | UNKNOWN | 1 | **R** — FTS5 query memory-safety issue; no FTS5 queries or externally supplied SQL in normal operation. |
| [CVE-2026-154740](https://security-tracker.debian.org/tracker/CVE-2026-154740) | UNKNOWN | 1 | **R** — FTS5 index memory-safety issue; normal schema uses no FTS5 tables. Malicious database replacement is a separate risk. |
| [CVE-2026-154741](https://security-tracker.debian.org/tracker/CVE-2026-154741) | UNKNOWN | 1 | **R** — FTS5 auxiliary function memory-safety issue; normal history queries use neither FTS5 nor supplied views. Do not import untrusted databases. |
| [CVE-2026-154742](https://security-tracker.debian.org/tracker/CVE-2026-154742) | UNKNOWN | 1 | **R** — FTS5 index/data handling issue; application does not create FTS5 indexes or expose arbitrary SQL. Private volumes remain necessary. |

The combined review therefore accounts for all 103 IDs (85 N, 18 R).
The added FTS5 findings are conservatively retained as residual risks,
not considered patched or excluded by an ignore rule. The clean-install,
backup/restore and compatible rollback tests have passed, but they are
functional tests, not exploitability tests. Refresh the actual intended
release candidate and repeat the source, vulnerability and image-identity
review; explicit maintainer approval and a matching durable source-delivery
and publication mechanism remain required.

## 012p rehearsal scan delta

The reports downloaded from [run 50478980295](https://github.com/raffe1234/ipfire-threatmap/actions/runs/50478980295)
list the same package/version/ID tuples as the preceding 012l rehearsal
and the same severity classifications on amd64 and arm64. The captured
scanner classifications changed as follows (per architecture):

| Severity | 012p records | 012p distinct IDs | Reported fixes |
| --- | ---: | ---: | ---: |
| Critical | 0 | 0 | 0 |
| High | 50 | 15 | 0 |
| Medium | 72 | 42 | 0 |
| Low | 67 | 35 | 0 |
| Unknown | 14 | 11 | 0 |
| Total | 203 | 103 | 0 |

Compared with 012l, both records for CVE-2026-146838 became MEDIUM rather
than HIGH; both records for CVE-2026-146837 became MEDIUM rather than
UNKNOWN. The previously recorded SQLite findings CVE-2026-154739 and
CVE-2026-154740 became HIGH, and CVE-2026-154741 and CVE-2026-154742
became MEDIUM rather than UNKNOWN. These are scanner classification changes
to already-listed findings, not new security dispositions, fixes or
exploitability evidence. Repeat the material risk and fix-availability
review on the exact retained release images before approval.

## 012r review gate

The last independently inspected scanner evidence is the 012p
rehearsal above. A newer development CI result alone is not a review
of an exact retained candidate. Patch 012r adds a bundle verifier and a
record-level comparison tool; it does not reduce the scanner count,
change library versions, add vulnerability exceptions or approve risks.

For the next native preflight, compare each architecture against its
verified 012p evidence using `tools/release-review.cjs` (see
[DISTRIBUTION.md](DISTRIBUTION.md#compare-scanner-and-package-evidence)).
Inspect all added, removed and unchanged material records and the
runtime/build inventory deltas. Review fix availability against Debian's
security tracker and Go and IPFire upstream advisories for the actual
versions; check that third-party scanner coverage is not assumed.
Treat missing reports, a changed/missing bundle receipt, missing required
source versions, available material fixes not evaluated, or unreviewed
residual risks as release blockers. Recheck the previously recorded
SQLite, libc, xz and libloc uncertainties even if the scanner records
are unchanged. No final release decision is recorded until the exact
retained image/index and corresponding complete source materials can
be inspected and the maintainer explicitly approves them.

## 012s preflight evidence delta (reviewed 2026-12-19)

The downloaded preflight reports identify revision
`f7bf965b6232a9f2ed912d24aea0a0b991e37743`, version `1.0.0-rc.1`,
development patch 012r (012s changed documentation only).
The offline comparison via `tools/release-review.cjs` against the
previous 012p artifacts found 203 unchanged vulnerability records,
0 added, 0 removed, and no package inventory changes on either
architecture (82 runtime packages each; 302/303 build packages).
The 012p severity table and 103 distinct IDs therefore still apply;
the scanner reports no available fixed versions. These are historical
scan results, not a current upstream fix-availability determination or
risk acceptance. Both runtime and build source audits were
`indexed-or-retained`. The two native retention receipts and exact
offline index were independently checked; the disposable runners no
longer retain the actual image bytes.

The 012t staging process only retains the exact future tested
candidate. Repeat the material upstream advisory, fix and residual
risk review for that candidate before any publication.

## 012t privately retained RC1 (reviewed 2026-12-19)

[Run 50517571215](https://github.com/raffe1234/ipfire-threatmap/actions/runs/50517571215)
retained version `1.0.0-rc.1`, revision
`af73f06dec820b741c9c0d80436d4b21c3915f64`, for both native
architectures. The downloaded evidence and original native bundles
matched the independently recorded receipts. The exact two-platform
index digest is
`sha256:4309ba49d5312f3a53a82927cc729bbd18b2b2d905d59d629ed72c45fadd7ef7`.
The original source archive SHA-256 is
`9cb08e31310ccf443f588d5a605c34fba64a2a73f984f876c6bfe4d37e7cd287`.

Both architectures retain the same 203 scanner records (103 distinct
IDs, 15 HIGH IDs, no CRITICAL records) and package/source versions as
012s. No fix is reported by the scanner. The observed installed package
versions and linked libraries were compared against the retained evidence;
direct or transitive SQLite, libc, OpenSSL, zlib, zstd and xz library
use must not be dismissed on the assumption that all findings are in
unused utilities. In particular four HIGH SQLite IDs remain residual
uncertainties, not accepted or proven unreachable vulnerabilities.
The prior detailed review and release gate continue to apply.
The owner confirmed functional Live/Demo operation on the retained
amd64 RC image on QNAP. A green run and operational test are not a
security clearance. Repeat upstream fix review and the explicit residual
risk decision on the actual stable candidate before publication.


## 012w — RC1 upstream and exposure review (2026-12-20)

This review applies only to the retained RC1 from run 50517571215 and its
recorded manifests, not to the subsequent development build or a future
1.0.0 image. The exact original bundles and 012v delivery were retained
and independently verified; the latter has seal
`sha256:c1b19302b480d9d2eecd70a31186fb9a2160408189e9f03287f73d9692a63e28`.
The original reports, not a rescan of a rebuilt binary, are the inputs.

The 012w source-package grouping was run against the 012s and retained
012t native evidence on each architecture. All 203 original records and
103 source/version/ID groups are unchanged on each platform. Every
Debian record maps uniquely to an installed runtime binary/version;
the same 23 Debian source/version pairs and advisory IDs occur on both
architectures. No Go findings were reported. The previous disposition
tables account for every one of the 103 IDs (85 N, 18 R), including all
15 HIGH IDs (11 N, 4 R). These are review categories, not an ignore list
or a claim that the affected libraries are patched.

### Stable fixes and current upstream information

On 2026-12-20, the Debian Security Tracker's available-version tables
for all 23 affected source packages were compared with the RC1
inventory. The newest listed trixie or trixie-security versions match
the retained versions. This is a point-in-time tracker check, not an
independent live APT mirror audit. All 15 HIGH advisory entries still
identify the installed stable versions as affected; none identifies an
available fixed trixie version. The tracker links for each ID above
remain the detailed references. In particular:

| Source package (installed source version) | HIGH IDs | HIGH records | Prior N / R |
| --- | ---: | ---: | ---: |
| [acl](https://security-tracker.debian.org/tracker/source-package/acl) (2.3.2-2) | 1 | 1 | 1 / 0 |
| [dpkg](https://security-tracker.debian.org/tracker/source-package/dpkg) (1.22.22) | 1 | 1 | 1 / 0 |
| [ncurses](https://security-tracker.debian.org/tracker/source-package/ncurses) (6.5+20250216-2) | 1 | 3 | 1 / 0 |
| [perl](https://security-tracker.debian.org/tracker/source-package/perl) (5.40.1-6+deb13u1) | 1 | 1 | 1 / 0 |
| [sqlite3](https://security-tracker.debian.org/tracker/source-package/sqlite3) (3.46.1-7+deb13u2) | 6 | 6 | 2 / 4 |
| [systemd](https://security-tracker.debian.org/tracker/source-package/systemd) (257.13-1~deb13u1) | 1 | 2 | 1 / 0 |
| [util-linux](https://security-tracker.debian.org/tracker/source-package/util-linux) (2.41.5-0+deb13u1) | 4 | 36 | 4 / 0 |
| Total per architecture | 15 | 50 | 11 / 4 |

The SQLite HIGH residual IDs are CVE-2026-119373, CVE-2026-119374,
CVE-2026-154739 and CVE-2026-154740. The last two remain open even in
the tracker entries for newer SQLite releases. The tracker also still
lists the stable WAL and libc resolver issues discussed above, and all
three recorded xz issues. The four glibc, thirteen SQLite and one xz
residual IDs in the earlier tables remain subject to the same trust
boundaries and limitations. A newer upstream SQLite release alone is
not evidence that these risks have been eliminated.

The [Go release history](https://go.dev/doc/devel/release) lists Go
1.26.12 (2026-12-08) as the latest 1.26 patch release checked, matching
both retained native binaries. The official [downloads page](https://go.dev/dl/)
also lists the exact verified matching Go source archive hash.
IPFire's [source archive index](https://source.ipfire.org/source-2.x/)
still lists 0.9.20 as the newest libloc archive checked. No newer libloc
release or applicable published security fix was identified in the
checked upstream records; scanner coverage for the custom libloc
package and absence of undisclosed defects are not established.

The matching trixie versions for linked OpenSSL, libc, xz, zlib and
zstd were also checked. ELF dynamic dependency metadata from both
original native runtime archives confirms the same relevant dependency
chain described above. No real-world exploit test was performed.
The Debian tracker statuses and installed versions are separate from
the scanner's own severity scale. A deferred Debian security update
does not mean a vulnerability is absent.

### Recommendation and remaining release gate

Continue to use signed Debian stable/security packages and the verified
libloc source build; a separate unstable package or custom SQLite
replacement is not justified by these scanner counts alone. Keep the
existing runtime hardening, private history/data volumes, trusted LAN
exposure and verified GeoIP updates. This is a recommendation to retain
the current dependency strategy, not an approval to distribute RC1.

Build the exact intended stable version through the native private
retention workflow only after its release-facing documentation and
delivery procedure are ready. Repeat the source/package, scanner,
upstream and source-delivery checks for the new identities. Review any
changed advisory, fix, package, scanner coverage or exposure, and
record an explicit maintainer decision about the remaining risks for
the exact stable index. If a material fix becomes available or a new
reachable issue is identified, evaluate it rather than silently
carrying these conclusions forward. The 012w comparison tool preserves
all records, refuses ambiguous/missing Debian mappings and reports
`manual-review-required` even for identical evidence. No public image,
Git tag, release, or vulnerability exception is authorized here.
