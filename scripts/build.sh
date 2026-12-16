#!/usr/bin/env bash
# Builds the WrtMax sysupgrade image with the official OpenWrt ImageBuilder.
# Uses Argon theme (patched with WrtMax logo + colors) instead of luci-theme-wrtmax.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck disable=SC1091
source "$ROOT/config/build.env"
WORK="${WORK:-$ROOT/build}"
OUT="$ROOT/output"
rm -rf "$OUT"
mkdir -p "$WORK/dl" "$OUT"
exec > >(tee "$OUT/build.log") 2>&1

step() { printf '\n==> %s\n' "$*"; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
fetch() { curl -fL --retry 5 --retry-delay 5 -o "$2" "$1"; }

step "Verifying upstream revision"
fetch "$BASE_URL/version.buildinfo" "$WORK/dl/version.buildinfo"
rev="$(tr -d '[:space:]' < "$WORK/dl/version.buildinfo")"
[ "$rev" = "$OPENWRT_REVISION" ] || die "upstream revision is '$rev', expected '$OPENWRT_REVISION'"
echo "OK: $rev"

step "Downloading ImageBuilder"
fetch "$BASE_URL/sha256sums" "$WORK/dl/sha256sums"
archive=""
for ext in tar.zst tar.xz; do
	if grep -q "[ *]$IB_NAME.$ext\$" "$WORK/dl/sha256sums"; then archive="$IB_NAME.$ext"; break; fi
done
[ -n "$archive" ] || die "ImageBuilder not listed in upstream sha256sums"
if ! (cd "$WORK/dl" && grep "[ *]$archive\$" sha256sums | sha256sum -c - >/dev/null 2>&1); then
	fetch "$BASE_URL/$archive" "$WORK/dl/$archive"
	(cd "$WORK/dl" && grep "[ *]$archive\$" sha256sums | sha256sum -c -) || die "ImageBuilder checksum mismatch"
fi
rm -rf "${WORK:?}/$IB_NAME"
tar -C "$WORK" -xf "$WORK/dl/$archive"
IB="$WORK/$IB_NAME"

step "Checking that the profile exists"
make -C "$IB" info > "$OUT/profiles.txt"
grep -q "^$PROFILE:" "$OUT/profiles.txt" || die "profile $PROFILE is not in this ImageBuilder"

step "Fetching Argon theme (jerrykuku/luci-theme-argon)"
ARGON_DIR="$WORK/luci-theme-argon"
ARGON_BRANCH="${ARGON_BRANCH:-master}"
rm -rf "$ARGON_DIR"
git clone --depth 1 -b "$ARGON_BRANCH" \
	https://github.com/jerrykuku/luci-theme-argon.git "$ARGON_DIR" \
	|| die "failed to clone luci-theme-argon (branch: $ARGON_BRANCH)"

step "Patching Argon (WrtMax logo, colors, app styles, title)"
sh "$ROOT/scripts/patch-argon.sh" "$ARGON_DIR" "$ROOT"

step "Packaging WrtMax packages"
python3 "$ROOT/scripts/make-ipk.py" "$ARGON_DIR" "$IB/packages"
python3 "$ROOT/scripts/make-ipk.py" "$ROOT/package/luci-app-wrtmax" "$IB/packages"

step "Building the image"
PACKAGES="$(grep -vE '^[[:space:]]*(#|$)' "$ROOT/config/packages.txt" | xargs)"
chmod +x "$ROOT"/files/etc/uci-defaults/* "$ROOT"/files/usr/lib/wrtmax/*.sh
make -C "$IB" image PROFILE="$PROFILE" PACKAGES="$PACKAGES" FILES="$ROOT/files"

bindir="$IB/bin/targets/$TARGET/$SUBTARGET"
img="$bindir/$IMAGE_NAME"
[ -s "$img" ] || { ls -la "$bindir" || true; die "$IMAGE_NAME was not produced (usually: image too big, see the log above)"; }

step "Validating the image"
bytes="$(stat -c %s "$img")"
printf 'image size : %s bytes\npartition  : %s bytes\nheadroom   : %s KiB\n' \
	"$bytes" "$MAX_IMAGE_BYTES" "$(( (MAX_IMAGE_BYTES - bytes) / 1024 ))"
[ "$bytes" -lt $((8 * 1024 * 1024)) ] || die "image is not smaller than 8 MiB"
[ "$bytes" -le "$MAX_IMAGE_BYTES" ] || die "image does not fit the firmware partition"
if [ $((MAX_IMAGE_BYTES - bytes)) -lt $((448 * 1024)) ]; then
	echo "WARNING: less than 448 KiB left for the writable overlay"
fi

manifest="$(ls "$bindir"/*.manifest | head -n1)"
for p in luci-theme-argon luci-app-wrtmax relayd kmod-mt7603 kmod-mt76x0e; do
	grep -q "^$p " "$manifest" || die "required package $p is missing from the image"
done
if grep -E '^luci-i18n-' "$manifest" | grep -vE '^luci-i18n-[a-z0-9-]+-en ' ; then
	die "a non-English LuCI language pack is in the image"
fi

cp "$img" "$manifest" "$OUT/"
(cd "$OUT" && sha256sum "$IMAGE_NAME" > "$IMAGE_NAME.sha256" && sha256sum -c "$IMAGE_NAME.sha256")

step "Done"
ls -la "$OUT"
