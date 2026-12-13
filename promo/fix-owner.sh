# Sourced by promo/build.sh and promo/sheet.sh (expects $REPO and cwd at the repo root).
# One-time migration: older images rendered as root, leaving root-owned files
# in promo/out that a non-root run can't remove or write into. On Linux, hand
# them back to the calling user with a one-shot root run of the image.
fix_promo_out_owner() {
  [ "$(uname -s)" = Linux ] || return 0
  [ -d promo/out ] || return 0
  if [ -n "$(find promo/out ! -user "$(id -u)" -print -quit)" ]; then
    echo "promo/out has files not owned by $(id -u); fixing ownership once…"
    MSYS_NO_PATHCONV=1 docker run --rm --user 0 --entrypoint chown -v "$REPO/promo/out:/out" bb-mcp-promo -R "$(id -u):$(id -g)" /out
  fi
}
