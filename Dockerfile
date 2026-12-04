FROM golang:1.26 AS build
WORKDIR /src
COPY go.mod main.go ./
COPY web ./web
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /threatmap .
FROM scratch
COPY --from=build /threatmap /threatmap
USER 65532:65532
EXPOSE 1514/udp 8098/tcp
ENTRYPOINT ["/threatmap"]
