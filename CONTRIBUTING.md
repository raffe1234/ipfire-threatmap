# Contributing to IPFire ThreatMap

Ideas, bug reports and small, focused contributions are welcome.
Start with a [GitHub Issue](https://github.com/raffe1234/ipfire-threatmap/issues)
to discuss the problem or proposed change; check existing issues first.
For vulnerabilities, follow the [security policy](SECURITY.md).

## Development guidelines

- Keep the application self-hosted and independent of IPFire configuration:
  one container, read-only log observation, separate Live and Demo data,
  bounded CPU, memory, queues and storage.
- Prefer existing components and avoid new dependencies, cloud services,
  external frontend assets or telemetry unless a clear need is agreed.
- Use English for source code, UI, documentation and commit messages.
  Follow the existing coding style and AGPL-3.0-or-later project license.
  Preserve third-party license notices and document new asset provenance.
- Add focused regression tests and update the changelog and relevant docs.
  Update the [user guide](docs/USER-GUIDE.md) when changing visible settings
  or display behavior; preserve its contextual help anchors.
  Use synthetic data for tests and images. Do not commit credentials,
  private configuration, real syslog records, databases or other user data.
- Run the applicable checks and report what actually ran, including any
  environment limits.

## Local checks

See [development notes](docs/DEVELOPMENT.md) for prerequisites and native
libloc builds. From the repository directory:

```sh
go vet ./...
go test -race ./...
node --test tests/*.test.cjs
docker build --target test -t threatmap-native-test .
```

Practical IPFire/NAS integration and the native CI matrix complement these
checks. A green check does not by itself approve a public release.
