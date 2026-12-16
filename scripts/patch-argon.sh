#!/bin/sh
set -eu

SRC="$1"
REPO="$2"

LOGO="$REPO/package/luci-app-wrtmax/htdocs/luci-static/wrtmax/logo.png"
APPCSS="$REPO/package/luci-app-wrtmax/htdocs/luci-static/wrtmax/app.css"

# 1) Replace Argon logo with WrtMax logo (PNG + SVG wrapper)
mkdir -p "$SRC/htdocs/luci-static/argon/img"
cp "$LOGO" "$SRC/htdocs/luci-static/argon/img/logo.png"

python3 - "$LOGO" "$SRC/htdocs/luci-static/argon/img/logo.svg" <<'PY'
import base64, sys
png, out = sys.argv[1], sys.argv[2]
data = base64.b64encode(open(png, 'rb').read()).decode()
svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">'
       '<image width="512" height="512" href="data:image/png;base64,' + data + '"/></svg>')
open(out, 'w').write(svg)
PY

# 2) Replace Argon primary colors with WrtMax purple
for css in "$SRC"/htdocs/luci-static/argon/css/*.css; do
	[ -f "$css" ] || continue
	sed -i \
		-e 's/#5e72e4/#7c3aed/gI' \
		-e 's/#825ee4/#8b5cf6/gI' \
		-e 's/#4c61c9/#6d28d9/gI' \
		"$css"
done

# 3) Merge WrtMax app.css (wm-* classes for luci-app-wrtmax views)
if [ -f "$APPCSS" ]; then
	cat "$APPCSS" >> "$SRC/htdocs/luci-static/argon/css/cascade.css"
fi

# 4) Replace visible "Argon" branding in templates
for f in "$SRC"/ucode/template/themes/argon/*.ut; do
	[ -f "$f" ] || continue
	sed -i \
		-e 's/Argon Theme/WrtMax/g' \
		-e 's/Argon 主题/WrtMax/g' \
		-e 's/>Argon</>WrtMax</g' \
		"$f"
done

# 5) Rebrand Makefile title for our make-ipk.py
MK="$SRC/Makefile"
if [ -f "$MK" ]; then
	sed -i 's|^LUCI_TITLE:=.*|LUCI_TITLE:=WrtMax theme for LuCI (Argon-based)|' "$MK"
fi
