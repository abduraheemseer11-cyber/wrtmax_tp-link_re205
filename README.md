# WrtMax for TP-Link RE205 v3

Custom OpenWrt 24.10.8 (`r29233-443ec4032a`) access-point firmware with the WrtMax web interface.

## Hardware

| | |
|---|---|
| Board | `tplink,re205-v3`, target `ramips/mt76x8`, profile `tplink_re205-v3` |
| SoC | MediaTek MT7628AN, 580 MHz |
| RAM / flash | 64 MB / 8 MB SPI NOR (firmware partition `0x020000-0x7c0000`) |
| 2.4 GHz | MT7628 built-in (`mt7603` driver) |
| 5 GHz | MediaTek MT7610E over PCIe (`mt76x0e` driver) |

Nothing in this project writes to `u-boot`, `config` or `radio` (calibration) partitions.

## Build on GitHub

1. Create a new repository and upload **the contents of this folder** to it (including the hidden `.github` folder).
2. Open **Actions → Build WrtMax firmware → Run workflow**.
3. When the run is green, download the **wrtmax-re205-v3-firmware** artifact. It contains the `.bin`, its `.sha256` and the package manifest.
4. If a run fails, download **wrtmax-build-logs** and read `build.log`.

## Build locally (Ubuntu x86_64)

```sh
sudo apt-get install build-essential file gawk gettext libncurses-dev python3 rsync unzip wget zstd xz-utils curl
bash scripts/build.sh      # result is in output/
```

## Flash

> Flashing can brick the device. Confirm the label on the unit says **RE205 Ver 3.x**, use a stable power source, and do not unplug it for 5 minutes.

**Already running OpenWrt**

```sh
scp -O output/openwrt-24.10.8-ramips-mt76x8-tplink_re205-v3-squashfs-sysupgrade.bin root@<router-ip>:/tmp/fw.bin
ssh root@<router-ip>
sysupgrade -T /tmp/fw.bin   # compatibility test only
sysupgrade -n /tmp/fw.bin   # flash, do not keep old settings
```

`-n` matters on the first install: the WrtMax defaults assume a clean configuration.

**Coming from TP-Link stock firmware**: a sysupgrade image is not meant for the stock web page. First install OpenWrt using the method documented for this device on <https://openwrt.org> (factory image), then flash WrtMax with the steps above. Back up all partitions first, especially `radio`.

## First login

| | |
|---|---|
| Address | `http://192.168.1.20` (or `https://`, self-signed certificate) |
| User | `root`, no password until you set one |
| 2.4 GHz | `AbduRaheem_2G`, open, CA, channel 6, HT20, 23 dBm |
| 5 GHz | `AbduRaheem_5G`, open, CA, channel 36, VHT40, 20 dBm, AP + WDS |
| DHCP | off. Your main router hands out addresses |

**Set a root password right away** (System → Administration). The Wi-Fi is open by default, so until then anyone in range can open the admin page and SSH.

## Behaviour notes

- **Firewall:** one zone (`lan`), input REJECT, allow rules only for 22/tcp, 80/tcp, 443/tcp, 69/udp. This also means the device does not answer ping.
- **TFTP** is served by dnsmasq (DNS and DHCP off), read-only, from `/tmp/tftp` (RAM).
- **Time sync / internet from the device itself** needs a gateway and DNS server: set them under Network → Interfaces → LAN if you want them.
- **Transmit power** values are requests. The driver caps them at the lower of the regulatory limit and the calibration data. The Overview page shows the value actually in use.
- **Guest SSIDs:** MT7628 supports 4 networks on the 2.4 GHz radio, so with 4 guests the last one is 5 GHz only. Guests are isolated per SSID but share the LAN (or the selected VLAN).
- **VLAN:** Quick Setup creates `br-lan.<ID>` → `Pro<ID>` → `VLAN<ID>` and attaches the SSIDs to it. Unchecking it removes all three.
- **Client / Repeater:** bridged with `relayd` (creates a `wwan` interface), or with 4-address mode if the upstream router supports WDS. These are the only modes that add an interface besides `lan`.
- **Language:** English is built into `luci-base`; OpenWrt has no separate `luci-i18n-base-en` package. No language packs are installed, and the build fails if a non-English one appears.

## Project layout

```
.github/workflows/build-firmware.yml   CI build
config/                                pinned release + package list
files/                                 uci-defaults (network, firewall, wireless)
package/luci-theme-wrtmax/             theme: login page, sidebar shell, CSS, logo
package/luci-app-wrtmax/               dashboard, Quick Setup, management views, rpcd backend
scripts/build.sh                       download + verify + build + validate
scripts/make-ipk.py                    packs the two LuCI packages for ImageBuilder
tests/test_backend.py                  tests for the defaults and the Quick Setup backend
```

The theme builds on `luci-theme-bootstrap` for LuCI's runtime template and base widget styles; the login page, shell and styling are WrtMax's own.

## Recovery

If a setting locks you out, connect by cable and use OpenWrt failsafe mode, then run `firstboot -y && reboot`. That restores the WrtMax defaults above.
