#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "$(uname -m)" in
 aarch64|arm64) out=windnet-arm64 ;;
 x86_64|amd64) out=windnet-x64 ;;
 *) echo "Unsupported CPU" >&2; exit 1 ;;
esac
cc -std=gnu11 -O2 -Isrc -DWINDWACHT_SERVER -pthread src/coop_net.c src/windwacht.c -lm -o "$out.new"
mv "$out.new" "$out"

