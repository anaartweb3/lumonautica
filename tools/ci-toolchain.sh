#!/usr/bin/env bash
# Install only the tools needed by this job on a fresh Linux x86_64 runner.
set -euo pipefail
dir="$RUNNER_TEMP/lumonautica"
mkdir -p "$dir/bin"
fetch() {
  curl --proto '=https' --proto-redir '=https' -fsSL "$1" -o "$dir/$2"
  echo "$3  $dir/$2" | sha256sum -c -
}
install_node() {
  fetch https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz node.tar.xz e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17
  tar -xf "$dir/node.tar.xz" -C "$dir"
  echo "$dir/node-v24.24.0-linux-x64/bin" >> "$GITHUB_PATH"
}

case "${1:-}" in
  build)
    install_node
    fetch https://github.com/stellar/stellar-cli/releases/download/v30.1.0/stellar-cli-30.1.0-x86_64-unknown-linux-gnu.tar.gz stellar.tar.gz 3b63e324c205273d06bced9a629b8b797b39bd160c75badfc261cebf0fcba67b
    tar -xzf "$dir/stellar.tar.gz" -C "$dir/bin" stellar
    rustup toolchain install 1.99.0 --profile minimal --component rustfmt,clippy --target wasm32v1-none
    ;;
  npm)
    install_node
    ;;
  rustsec)
    rustup toolchain install 1.99.0 --profile minimal
    cargo +1.99.0 install --locked cargo-audit --version '=0.23.0' --root "$dir"
    ;;
  secrets)
    fetch https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz scan.tar.gz 551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
    tar -xzf "$dir/scan.tar.gz" -C "$dir/bin" gitleaks
    ;;
  *)
    echo "Usage: $0 {build|npm|rustsec|secrets}" >&2
    exit 2
    ;;
esac
echo "$dir/bin" >> "$GITHUB_PATH"
