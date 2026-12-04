# Development preview

This is an initial receiver, not yet a geographic threat map. It has no external Go dependencies, no persistence, and only retains the last 100 matching packets. Its counters reset on restart. It accepts UDP syslog only from the configured firewall LAN IP (source address filtering is not authentication). It currently matches kernel/klogd DROP_INPUT, DROP_FORWARD and DROP_HOSTILE records on the configured WAN interface (default red0). Both timestamped legacy syslog and compact forwarded messages such as `<4>kernel: DROP_INPUT ...` are accepted. Full RFC5424 parsing, other block types and Suricata alerts are not yet supported. Private/local IPs are filtered, but not every special-purpose IP range is excluded yet.

## Run on a trusted LAN

Install Docker with Compose. In the repository directory, set the actual addresses:

```sh
export NAS_IP=192.168.1.10
export IPFIRE_IP=192.168.1.1
docker compose up -d --build
```

Open `http://192.168.1.10:8098`. In IPFire, enable remote logging under Logs > Log Settings and use the NAS LAN address. IPFire sends UDP syslog on port 514. Enable firewall logging for dropped input/forward packets if required. If port 514 is already occupied on the NAS, stop and resolve the conflict before proceeding. The host must preserve the UDP sender address through Docker networking. This has not yet been verified on QNAP.

Keep both ports restricted to trusted LAN hosts; restrict UDP 514 to IPFire at the network firewall as well. The development web interface is unauthenticated and must not be exposed to the internet or untrusted clients. Do not publish actual firewall logs. No raw syslog or destination addresses are stored.

## Tests

CI runs gofmt, go vet, Go tests with the race detector, and a Docker build. Actual IPFire and QNAP integration must be tested separately.
