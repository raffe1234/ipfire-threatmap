# Security policy

IPFire ThreatMap is an independent open-source project intended for
trusted LANs or management networks, not public internet exposure. Stable
versioned releases are available, but there is no guaranteed security response
time. Dependency scanner findings and reported fixes are advisory; a release
is not a security certification. Keep your installation up to date. UDP syslog is unauthenticated; default any-sender reception is for trusted networks and can accept fabricated records. Set `SYSLOG_ACCEPT_ANY_SENDER=false` with configured transport addresses for strict reception; never expose the syslog port to the internet.

## Reporting a vulnerability

Use the repository's [Security advisories](https://github.com/raffe1234/ipfire-threatmap/security/advisories)
page and choose **Report a vulnerability** if available. GitHub private
vulnerability reporting must be enabled by the repository owner. If that
option is unavailable, request a private reporting channel in an ordinary
issue without including the vulnerability details. Do not post exploits,
credentials, private logs, databases or real network addresses in public
issues or discussions.

In the private report, include the affected version, development patch,
source revision and platform (see About), a concise description, impact
and reproducible steps using a test installation and synthetic data.
For dependency findings, include the affected package and version and,
if known, the relevant application exposure. Coordinate disclosure with
the maintainer rather than publishing sensitive details immediately.

For deployment guidance, see [scope and safety](README.md#scope-and-safety)
and [access configuration](docs/INSTALL.md#access). For normal bugs, see
[Support and contributing](README.md#support-and-contributing).
