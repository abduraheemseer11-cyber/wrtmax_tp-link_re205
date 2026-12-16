#!/bin/sh
# Applies the WrtMax wireless defaults. Radios are matched by their "band"
# option, not by number, because the PCIe (5 GHz) and SoC (2.4 GHz) radios
# can enumerate in either order. Returns 1 until both radios exist.

radio_for_band() {
	uci -q show wireless | sed -n "s/^wireless\.\([^.]*\)\.band='$1'\$/\1/p" | head -n1
}

r2=$(radio_for_band 2g)
r5=$(radio_for_band 5g)
if [ -z "$r2" ] || [ -z "$r5" ]; then
	command -v wifi >/dev/null && wifi config 2>/dev/null
	r2=$(radio_for_band 2g)
	r5=$(radio_for_band 5g)
fi
[ -n "$r2" ] && [ -n "$r5" ] || exit 1

while uci -q delete wireless.@wifi-iface[0]; do :; done

uci -q batch <<UCI
set wireless.$r2.disabled='0'
set wireless.$r2.country='CA'
set wireless.$r2.channel='6'
set wireless.$r2.htmode='HT20'
set wireless.$r2.txpower='23'
set wireless.$r5.disabled='0'
set wireless.$r5.country='CA'
set wireless.$r5.channel='36'
set wireless.$r5.htmode='VHT40'
set wireless.$r5.txpower='20'
set wireless.wrtmax_2g=wifi-iface
set wireless.wrtmax_2g.device='$r2'
set wireless.wrtmax_2g.network='lan'
set wireless.wrtmax_2g.mode='ap'
set wireless.wrtmax_2g.ssid='AbduRaheem_2G'
set wireless.wrtmax_2g.encryption='none'
set wireless.wrtmax_2g.hidden='0'
set wireless.wrtmax_2g.disabled='0'
set wireless.wrtmax_5g=wifi-iface
set wireless.wrtmax_5g.device='$r5'
set wireless.wrtmax_5g.network='lan'
set wireless.wrtmax_5g.mode='ap'
set wireless.wrtmax_5g.wds='1'
set wireless.wrtmax_5g.ssid='AbduRaheem_5G'
set wireless.wrtmax_5g.encryption='none'
set wireless.wrtmax_5g.hidden='0'
set wireless.wrtmax_5g.disabled='0'
UCI
uci commit wireless
touch /etc/wrtmax-wireless-done
exit 0
