FROM golang:1.26-trixie AS build
WORKDIR /src
RUN apt-get update && apt-get install -y --no-install-recommends libloc-dev location && rm -rf /var/lib/apt/lists/*
COPY go.mod *.go ./
COPY web ./web
RUN CGO_ENABLED=1 go build -tags libloc -trimpath -ldflags="-s -w" -o /threatmap .

FROM build AS test
RUN test -z "$(gofmt -l .)" && go vet -tags libloc ./... && go test -race -tags libloc ./...

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends libloc1t64 && rm -rf /var/lib/apt/lists/*
COPY --from=build /threatmap /threatmap
COPY --from=build /var/lib/location/signing-key.pem /var/lib/location/signing-key.pem
USER 65532:65532
EXPOSE 1514/udp 8098/tcp
ENTRYPOINT ["/threatmap"]
