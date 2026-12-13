#!/usr/bin/env bash
# Tile a spot's stills (promo/build.sh <spot> --stills ...) into one contact sheet:
#   promo/sheet.sh bb-mcp-21s-vert        -> promo/out/<spot>/sheet.png
# The sheet is sized from the counted stills (5 columns), so none are dropped.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO="$(pwd -W 2>/dev/null || pwd)"
SPOT="${1:?usage: promo/sheet.sh <spot>}"
# On Linux, write promo/out as the calling user (as build.sh does), not the
# image's non-root user, so ffmpeg can write into dirs the host user created.
AS_USER=()
[ "$(uname -s)" = Linux ] && AS_USER=(--user "$(id -u):$(id -g)" -e HOME=/tmp)
# Stills left root-owned by older images would block writing sheet.png.
# shellcheck source=promo/fix-owner.sh
. promo/fix-owner.sh
fix_promo_out_owner
MSYS_NO_PATHCONV=1 docker run --rm ${AS_USER[@]+"${AS_USER[@]}"} --entrypoint sh -v "$REPO/promo/out:/out" bb-mcp-promo -c '
set -e
cd "/out/$1/stills"
N=$(ls t*.png | wc -l)
R=$(( (N + 4) / 5 ))
ffmpeg -hide_banner -loglevel error -y -pattern_type glob -i "t*.png" \
  -vf "scale=360:-1,tile=5x$R:padding=8:color=black" -frames:v 1 ../sheet.png
' sh "$SPOT"
echo "sheet -> promo/out/$SPOT/sheet.png"
