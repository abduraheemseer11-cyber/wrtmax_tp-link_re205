#!/usr/bin/env python3
"""Pack a script-only LuCI package directory into an OpenWrt .ipk.

usage: make-ipk.py <package-dir> <output-dir>
The package Makefile is the single source of truth for version and dependencies.
"""
import gzip, io, os, re, sys, tarfile

src, out = sys.argv[1].rstrip("/"), sys.argv[2]
name = os.path.basename(src)
mk = open(f"{src}/Makefile").read()
var = lambda k: re.search(rf"^{k}:=(.*)$", mk, re.M).group(1).strip()
version = f'{var("PKG_VERSION")}-r{var("PKG_RELEASE")}'
depends = ", ".join(["libc"] + [d.lstrip("+") for d in var("LUCI_DEPENDS").split()])
layout = {"root": "", "htdocs": "www", "ucode": "usr/share/ucode/luci"}
EXEC = ("etc/init.d/", "etc/uci-defaults/", "usr/libexec/rpcd/")

def clean(info):
    info.uid = info.gid = 0
    info.uname = info.gname = "root"
    info.mtime = 0
    return info

def add_bytes(tar, path, data, mode):
    info = clean(tarfile.TarInfo(path))
    info.size, info.mode = len(data), mode
    tar.addfile(info, io.BytesIO(data))

def targz(fill):
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.GNU_FORMAT) as tar:
            fill(tar)
    return buf.getvalue()

files, size = {}, 0
for top, dest in layout.items():
    for d, _, names in os.walk(f"{src}/{top}"):
        for n in names:
            full = os.path.join(d, n)
            rel = os.path.normpath(os.path.join(dest, os.path.relpath(full, f"{src}/{top}")))
            files[rel] = open(full, "rb").read()
            size += len(files[rel])

def data(tar):
    dirs = set()
    for p in files:
        parts = p.split("/")[:-1]
        for i in range(1, len(parts) + 1):
            dirs.add("/".join(parts[:i]))
    for d in [""] + sorted(dirs):
        info = clean(tarfile.TarInfo("./" + d))
        info.type, info.mode = tarfile.DIRTYPE, 0o755
        tar.addfile(info)
    for p, b in sorted(files.items()):
        add_bytes(tar, "./" + p, b, 0o755 if p.startswith(EXEC) else 0o644)

def script(fn):
    return ("#!/bin/sh\n[ \"${IPKG_NO_SCRIPT}\" = \"1\" ] && exit 0\n"
            "[ -s ${IPKG_INSTROOT}/lib/functions.sh ] || exit 0\n"
            ". ${IPKG_INSTROOT}/lib/functions.sh\n" + fn + " $0 $@\n").encode()

def control(tar):
    text = (f"Package: {name}\nVersion: {version}\nDepends: {depends}\nSection: luci\n"
            f"Architecture: all\nInstalled-Size: {size}\nDescription: {var('LUCI_TITLE')}\n")
    add_bytes(tar, "./control", text.encode(), 0o644)
    add_bytes(tar, "./postinst", script("default_postinst"), 0o755)
    add_bytes(tar, "./prerm", script("default_prerm"), 0o755)

parts = {"debian-binary": b"2.0\n", "data.tar.gz": targz(data), "control.tar.gz": targz(control)}
def outer(tar):
    for k, v in parts.items():
        add_bytes(tar, "./" + k, v, 0o644)
os.makedirs(out, exist_ok=True)
path = f"{out}/{name}_{version}_all.ipk"
open(path, "wb").write(targz(outer))
print(path)
