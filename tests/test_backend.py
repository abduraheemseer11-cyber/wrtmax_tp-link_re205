#!/usr/bin/env python3
"""Runs the real uci-defaults scripts and the real rpcd plugin under dash,
against small stand-ins for `uci` and `jsonfilter`. No router needed."""
import json, os, shutil, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UCI = r'''#!/usr/bin/env python3
import json, os, re, shlex, sys
P = os.environ["MOCK_UCI"]
db = json.load(open(P))
def resolve(c, s):
    m = re.fullmatch(r"@([\w-]+)\[(\d+)\]", s)
    if m:
        l = [k for k, v in db.get(c, {}).items() if v[".type"] == m[1]]
        return l[int(m[2])] if int(m[2]) < len(l) else None
    return s
def run(a):
    op = a[0]
    if op == "commit" or op == "revert": return 0
    if op == "show":
        for s, o in db.get(a[1], {}).items():
            print(f"{a[1]}.{s}={o['.type']}")
            for k, v in o.items():
                if k != ".type": print(f"{a[1]}.{s}.{k}='{' '.join(v) if isinstance(v, list) else v}'")
        return 0
    if op == "add":
        d = db.setdefault(a[1], {}); n = "cfg%d" % len(d); d[n] = {".type": a[2]}; print(n); return 0
    path, eq, val = a[1].partition("=")
    p = path.split(".", 2); c = p[0]; s = resolve(c, p[1]); o = p[2] if len(p) > 2 else None
    d = db.setdefault(c, {})
    if op == "get":
        if s not in d: return 1
        if o is None: print(d[s][".type"]); return 0
        if o not in d[s]: return 1
        v = d[s][o]; print(" ".join(v) if isinstance(v, list) else v); return 0
    if op == "set":
        if o is None: d.setdefault(s, {})[".type"] = val
        else:
            if s not in d: return 1
            d[s][o] = val
        return 0
    if op == "add_list":
        d[s].setdefault(o, []).append(val); return 0
    if op == "del_list":
        if s in d and val in d[s].get(o, []): d[s][o].remove(val)
        return 0
    if op == "delete":
        if s not in d: return 1
        if o is None: del d[s]; return 0
        if o not in d[s]: return 1
        del d[s][o]; return 0
    return 2
a = [x for x in sys.argv[1:] if x != "-q"]
if a[0] == "batch":
    for line in sys.stdin:
        t = shlex.split(line)
        if t: run(t)
    rc = 0
else: rc = run(a)
json.dump(db, open(P, "w"), indent=1)
sys.exit(rc)
'''
JF = r'''#!/usr/bin/env python3
import json, sys
d = json.load(sys.stdin); k = sys.argv[2][2:]
if k in d: print(d[k])
else: sys.exit(1)
'''
T = tempfile.mkdtemp()
for n, src in (("uci", UCI), ("jsonfilter", JF)):
    open(f"{T}/{n}", "w").write(src); os.chmod(f"{T}/{n}", 0o755)
os.makedirs(f"{T}/cfg"); os.makedirs(f"{T}/init")
for n in ("network", "wireless", "firewall"): open(f"{T}/cfg/{n}", "w").write("")
for n in ("network", "firewall", "dnsmasq"):
    open(f"{T}/init/{n}", "w").write("#!/bin/sh\nexit 0\n"); os.chmod(f"{T}/init/{n}", 0o755)
DB = f"{T}/db.json"
stock = {
 "system": {"s0": {".type": "system", "hostname": "OpenWrt"}},
 "network": {"globals": {".type": "globals", "ula_prefix": "fd00::/48"},
   "lan": {".type": "interface", "device": "br-lan", "proto": "static", "ipaddr": "192.168.1.1", "ip6assign": "60"},
   "wan": {".type": "interface"}, "wan6": {".type": "interface"}},
 "dhcp": {"d0": {".type": "dnsmasq"}, "lan": {".type": "dhcp"}, "wan": {".type": "dhcp"}},
 "uhttpd": {"main": {".type": "uhttpd"}}, "dropbear": {"d0": {".type": "dropbear"}},
 "firewall": {"a": {".type": "defaults"}, "z1": {".type": "zone", "name": "lan"}, "z2": {".type": "zone", "name": "wan"},
   "r1": {".type": "rule"}, "r2": {".type": "rule"}, "f1": {".type": "forwarding"}},
 # deliberately reversed: radio0 is 5 GHz here
 "wireless": {"radio0": {".type": "wifi-device", "band": "5g"}, "radio1": {".type": "wifi-device", "band": "2g"},
   "default_radio0": {".type": "wifi-iface"}, "default_radio1": {".type": "wifi-iface"}},
}
json.dump(stock, open(DB, "w"))
env = {**os.environ, "PATH": f"{T}:{os.environ['PATH']}", "MOCK_UCI": DB,
       "WRTMAX_CFG_DIR": f"{T}/cfg", "WRTMAX_INIT_DIR": f"{T}/init"}
SH = shutil.which("dash") or "sh"
def script(path):
    s = open(f"{ROOT}/files/{path}").read().replace("/etc/wrtmax-wireless-done", f"{T}/done")
    s = s.replace("/tmp/tftp\n", f"{T}/tftp\n").replace('"/etc/init.d/$s"', f'"{T}/init/$s"')
    subprocess.run([SH], input=s, text=True, env=env, check=True)
def db(): return json.load(open(DB))
def call(method, data):
    r = subprocess.run([SH, f"{ROOT}/package/luci-app-wrtmax/root/usr/libexec/rpcd/wrtmax", "call", method],
        input=json.dumps(data) + "\n", text=True, env=env, capture_output=True)
    return json.loads(r.stdout)
fails = total = 0
def check(name, cond):
    global fails, total; total += 1; fails += (not cond)
    print(("  ok  " if cond else " FAIL ") + name)

print("first-boot defaults")
script("etc/uci-defaults/90-wrtmax-network"); script("etc/uci-defaults/91-wrtmax-firewall"); script("usr/lib/wrtmax/wireless-defaults.sh")
d = db(); n, w, f = d["network"], d["wireless"], d["firewall"]
check("hostname WrtMax", d["system"]["s0"]["hostname"] == "WrtMax")
check("LAN 192.168.1.20/24", n["lan"]["ipaddr"] == "192.168.1.20" and n["lan"]["netmask"] == "255.255.255.0")
check("wan and wan6 removed", "wan" not in n and "wan6" not in n)
check("no ULA prefix", "ula_prefix" not in n["globals"])
check("DHCP, DHCPv6, RA off", d["dhcp"]["lan"]["ignore"] == "1" and d["dhcp"]["lan"]["dhcpv6"] == "disabled" and d["dhcp"]["lan"]["ra"] == "disabled")
check("DNS listener off, TFTP on", d["dhcp"]["d0"]["port"] == "0" and d["dhcp"]["d0"]["enable_tftp"] == "1")
check("only the lan zone exists", [v["name"] for v in f.values() if v[".type"] == "zone"] == ["lan"])
check("lan input is REJECT", f["lan"]["input"] == "REJECT")
rules = sorted((v["proto"], v["dest_port"], v["src"]) for v in f.values() if v[".type"] == "rule")
check("exactly 22/tcp 80/tcp 443/tcp 69/udp", rules == sorted([("tcp","22","lan"),("tcp","80","lan"),("tcp","443","lan"),("udp","69","lan")]))
check("no forwardings", not [v for v in f.values() if v[".type"] == "forwarding"])
a, b = w["wrtmax_2g"], w["wrtmax_5g"]
check("2G SSID on the 2g radio", a["ssid"] == "AbduRaheem_2G" and a["device"] == "radio1")
check("5G SSID on the 5g radio", b["ssid"] == "AbduRaheem_5G" and b["device"] == "radio0")
check("2G: CA ch6 HT20 23dBm", [w["radio1"][k] for k in ("country","channel","htmode","txpower")] == ["CA","6","HT20","23"])
check("5G: CA ch36 VHT40 20dBm", [w["radio0"][k] for k in ("country","channel","htmode","txpower")] == ["CA","36","VHT40","20"])
check("open, visible, enabled", all(x["encryption"] == "none" and x["hidden"] == "0" and x["disabled"] == "0" for x in (a, b)))
check("WDS on 5G only", b["wds"] == "1" and "wds" not in a)
check("stock wifi-ifaces removed", "default_radio0" not in w)

base = dict(ipaddr="192.168.1.20", netmask="255.255.255.0", mode="ap", ssid="", channel_2g="6", channel_5g="36",
            guests="0", vlan_enabled="0", vlan_id="", protected="0", key="", apply="0")
def save(**kw): return call("qs_save", {**base, **kw})

print("quick setup")
check("qs_get reports defaults", call("qs_get", {})["ssid_5g"] == "AbduRaheem_5G")
check("save defaults", save()["ok"]); w = db()["wireless"]
check("blank SSID keeps per-band names", w["wrtmax_2g"]["ssid"] == "AbduRaheem_2G" and w["wrtmax_5g"]["ssid"] == "AbduRaheem_5G")
before = db()
for label, kw in [("bad IP", dict(ipaddr="999.1.1.1")), ("broadcast IP", dict(ipaddr="192.168.1.255")),
    ("bad mask", dict(netmask="1.2.3.4")), ("channel 13", dict(channel_2g="13")), ("channel 120", dict(channel_5g="120")),
    ("VLAN 0", dict(vlan_enabled="1", vlan_id="0")), ("VLAN 4095", dict(vlan_enabled="1", vlan_id="4095")),
    ("VLAN text", dict(vlan_enabled="1", vlan_id="1;reboot")), ("short key", dict(protected="1", key="123")),
    ("33-byte SSID", dict(ssid="x"*33)), ("client without upstream", dict(mode="client"))]:
    r = save(**kw)
    check(f"rejects {label}, nothing written", not r["ok"] and db() == before)
check("VLAN 10 save", save(vlan_enabled="1", vlan_id="10")["ok"]); d = db(); n, w = d["network"], d["wireless"]
check("802.1q br-lan.10 on br-lan", n["wrtmax_vlandev"]["type"] == "8021q" and n["wrtmax_vlandev"]["ifname"] == "br-lan" and n["wrtmax_vlandev"]["name"] == "br-lan.10")
check("bridge Pro10, port br-lan.10, ipv6 0", n["wrtmax_vlanbr"]["name"] == "Pro10" and n["wrtmax_vlanbr"]["ports"] == ["br-lan.10"] and n["wrtmax_vlanbr"]["ipv6"] == "0")
check("interface VLAN10 proto none on Pro10", n["VLAN10"]["proto"] == "none" and n["VLAN10"]["device"] == "Pro10")
check("both SSIDs on VLAN10", w["wrtmax_2g"]["network"] == w["wrtmax_5g"]["network"] == "VLAN10")
check("qs_get reports VLAN 10", call("qs_get", {})["vlan_id"] == "10")
check("change to VLAN 20", save(vlan_enabled="1", vlan_id="20")["ok"]); n = db()["network"]
check("VLAN10 cleaned up, VLAN20 present", "VLAN10" not in n and n["wrtmax_vlanbr"]["ports"] == ["br-lan.20"])
check("uncheck VLAN", save()["ok"]); d = db()
check("no VLAN objects left, SSIDs back on lan", not [k for k in d["network"] if "vlan" in k.lower()] and d["wireless"]["wrtmax_2g"]["network"] == "lan")
check("password on", save(protected="1", key="s3cret pass")["ok"]); w = db()["wireless"]
check("psk2 on both bands", all(w[x]["encryption"] == "psk2" and w[x]["key"] == "s3cret pass" for x in ("wrtmax_2g","wrtmax_5g")))
check("blank password keeps the saved one", save(protected="1")["ok"] and db()["wireless"]["wrtmax_5g"]["key"] == "s3cret pass")
check("password off", save()["ok"] and "key" not in db()["wireless"]["wrtmax_2g"])
check("4 guests", save(guests="4", protected="1", key="12345678", guest2_ssid="Cafe", guest2_key="87654321")["ok"]); w = db()["wireless"]
check("3 guests on 2.4G (driver limit), 4 on 5G", sum(k.startswith("wrtmax_guest") and k.endswith("_2g") for k in w) == 3 and sum(k.startswith("wrtmax_guest") and k.endswith("_5g") for k in w) == 4)
check("guest inherits main password", w["wrtmax_guest1_5g"]["key"] == "12345678")
check("guest own name + password", w["wrtmax_guest2_2g"]["ssid"] == "Cafe" and w["wrtmax_guest2_2g"]["key"] == "87654321")
check("guests removed at 0", save()["ok"] and not [k for k in db()["wireless"] if "guest" in k])
check("WDS mode: both bands wds", save(mode="ap_wds")["ok"] and all(db()["wireless"][x].get("wds") == "1" for x in ("wrtmax_2g","wrtmax_5g")))
check("repeater", save(mode="repeater", up_band="2g", up_ssid="Home", up_key="homepass1")["ok"]); d = db()
check("sta on 2g radio + relay", d["wireless"]["wrtmax_sta"]["device"] == "radio1" and d["network"]["repeater_bridge"]["network"] == ["lan","wwan"])
check("wwan joined lan zone", d["firewall"]["lan"]["network"] == ["lan","wwan"])
check("client via WDS", save(mode="client", up_band="5g", up_ssid="Home", up_key="homepass1", up_wds="1")["ok"]); d = db()
check("local APs off, sta bridged to lan, no relay", d["wireless"]["wrtmax_2g"]["disabled"] == "1" and d["wireless"]["wrtmax_sta"]["network"] == "lan" and "repeater_bridge" not in d["network"])
check("back to AP removes sta", save()["ok"] and "wrtmax_sta" not in db()["wireless"] and db()["wireless"]["wrtmax_2g"]["disabled"] == "0")
x = db(); x["network"]["VLAN30"] = {".type": "interface", "proto": "static"}; json.dump(x, open(DB, "w"))
r = save(vlan_enabled="1", vlan_id="30")
check("refuses to overwrite a user's own VLAN30", not r["ok"] and "already exists" in r["error"])
check("IP change", save(ipaddr="10.0.0.2", netmask="255.255.0.0")["ok"] and db()["network"]["lan"]["ipaddr"] == "10.0.0.2")

print("other methods")
check("diag rejects injection", not call("diag", {"tool": "ping", "host": "8.8.8.8;reboot"})["ok"])
check("diag rejects option injection", not call("diag", {"tool": "ping", "host": "-f"})["ok"])
check("service_action blocks firewall stop", not call("service_action", {"name": "firewall", "action": "stop"})["ok"])
check("service_action rejects path traversal", not call("service_action", {"name": "../x", "action": "start"})["ok"])
check("services list is valid JSON", call("services", {})["ok"])
check("tftp_get is valid JSON", call("tftp_get", {})["ok"])
shutil.rmtree(T)
print(f"\n{total - fails}/{total} checks passed"); sys.exit(1 if fails else 0)
