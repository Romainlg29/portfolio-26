# The combat server. From the repository's root: docker build -f crates/server/Dockerfile .
FROM rust:1-slim-trixie AS builder
WORKDIR /repository
COPY Cargo.toml Cargo.lock ./
COPY crates crates
RUN cargo build --release --locked --package server
# A new volume takes over who owns the folder it is mounted on
RUN mkdir /data

# No shell and no package manager, and nobody is root in it
FROM gcr.io/distroless/cc-debian13:nonroot
COPY --from=builder /repository/target/release/server /usr/local/bin/combat
COPY --from=builder --chown=65532:65532 /data /data
ENV PORT=8080 DATA_DIR=/data
EXPOSE 8080
USER 65532:65532
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=1s CMD ["combat", "health"]
CMD ["combat"]
