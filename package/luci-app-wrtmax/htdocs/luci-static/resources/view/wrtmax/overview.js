'use strict';
'require view';
'require rpc';
'require poll';
'require fs';

var R = function(object, method, params, expect) {
	return rpc.declare({ object: object, method: method, params: params || [], expect: expect || { '': {} } });
};
var board = R('system', 'board'), info = R('system', 'info'),
    leases = R('luci-rpc', 'getDHCPLeases'), radios = R('luci-rpc', 'getWirelessDevices'),
    mounts = R('luci', 'getMountPoints', null, { result: [] }),
    lan = R('network.interface.lan', 'status'),
    assoc = R('iwinfo', 'assoclist', [ 'device' ], { results: [] });

function safe(p, fallback) { return p.catch(function() { return fallback; }); }
function size(b) {
	if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MiB';
	return (b / 1024).toFixed(0) + ' KiB';
}
function uptime(s) {
	var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
	return (d ? d + 'd ' : '') + h + 'h ' + m + 'm';
}
function row(k, v) {
	return E('div', { 'class': 'wm-row' }, [ E('span', {}, k), E('b', {}, v == null || v === '' ? '—' : String(v)) ]);
}
function bar(label, used, total) {
	var pct = total > 0 ? Math.min(100, Math.round(used * 100 / total)) : 0;
	return E('div', { 'class': 'wm-meter' }, [
		E('div', { 'class': 'wm-row' }, [ E('span', {}, label), E('b', {}, size(used) + ' / ' + size(total) + ' (' + pct + '%)') ]),
		E('div', { 'class': 'wm-bar' }, E('i', { 'style': 'width:' + pct + '%' }))
	]);
}
function card(title, body) {
	return E('section', { 'class': 'wm-card' }, [ E('h3', {}, title) ].concat(body));
}
function table(head, rows, empty) {
	if (!rows.length) return E('p', { 'class': 'wm-muted' }, empty);
	return E('div', { 'class': 'wm-scroll' }, E('table', { 'class': 'wm-table' }, [
		E('tr', {}, head.map(function(h) { return E('th', {}, h); }))
	].concat(rows.map(function(r) {
		return E('tr', {}, r.map(function(c) { return E('td', {}, c == null || c === '' ? '—' : String(c)); }));
	}))));
}

return view.extend({
	handleSaveApply: null, handleSave: null, handleReset: null,

	load: function() {
		return Promise.all([
			safe(board(), {}), safe(info(), {}), safe(leases(), {}), safe(radios(), {}),
			safe(mounts(), []), safe(lan(), {}),
			safe(fs.read('/proc/sys/net/netfilter/nf_conntrack_count'), '')
		]).then(function(d) {
			var ifs = [];
			Object.keys(d[3]).forEach(function(r) {
				(d[3][r].interfaces || []).forEach(function(i) {
					if (i.ifname) ifs.push(safe(assoc(i.ifname), []).then(function(c) {
						return { ifname: i.ifname, clients: c || [] };
					}));
				});
			});
			return Promise.all(ifs).then(function(c) { d.push(c); return d; });
		});
	},

	cards: function(d) {
		var b = d[0], s = d[1], m = s.memory || {}, fsr = s.root || {}, tmp = s.tmp || {}, load = s.load || [];
		var avail = m.available != null ? m.available : (m.free || 0);
		var wifi = [], clients = [], byIf = {};
		d[7].forEach(function(x) { byIf[x.ifname] = x.clients; });
		Object.keys(d[3]).forEach(function(r) {
			var dev = d[3][r], cfg = dev.config || {};
			(dev.interfaces || []).forEach(function(i) {
				var c = i.config || {}, iw = i.iwinfo || {}, list = byIf[i.ifname] || [];
				wifi.push([ c.ssid || iw.ssid, cfg.band || r, iw.channel || cfg.channel,
					c.encryption === 'none' || !c.encryption ? 'Open' : c.encryption,
					iw.txpower != null ? iw.txpower + ' dBm' : null,
					dev.up && i.ifname ? 'Up (' + list.length + ' clients)' : 'Down' ]);
				list.forEach(function(a) { clients.push([ a.mac, c.ssid || i.ifname, a.signal != null ? a.signal + ' dBm' : null ]); });
			});
		});
		var l4 = (d[2].dhcp_leases || []).map(function(l) { return [ l.hostname, l.ipaddr, l.macaddr, l.expires > 0 ? uptime(l.expires) : 'expired' ]; });
		var l6 = (d[2].dhcp6_leases || []).map(function(l) { return [ l.hostname, l.ip6addr || (l.ip6addrs || []).join(', '), l.duid, l.expires > 0 ? uptime(l.expires) : 'expired' ]; });
		var mnt = (d[4] || []).filter(function(x) { return x.mount === '/overlay' || x.mount === '/rom'; });
		var addr = (d[5]['ipv4-address'] || []).map(function(a) { return a.address + '/' + a.mask; }).join(', ');
		var rel = b.release || {};

		return [
			card('System', [
				row('Hostname', b.hostname), row('Model', b.model),
				row('Architecture', b.system), row('Firmware', rel.description || ((rel.distribution || '') + ' ' + (rel.version || ''))),
				row('Kernel', b.kernel), row('Uptime', s.uptime != null ? uptime(s.uptime) : null),
				row('CPU load (1 / 5 / 15 min)', load.map(function(v) { return (v / 65535).toFixed(2); }).join(' / '))
			]),
			card('Memory', [
				bar('Total Available', avail / 1, m.total || 0),
				bar('Used', (m.total || 0) - avail, m.total || 0),
				bar('Cached', m.cached || 0, m.total || 0)
			]),
			card('Storage', [
				bar('Flash (writable overlay)', ((fsr.total || 0) - (fsr.free || 0)) * 1024, (fsr.total || 0) * 1024),
				bar('Temporary storage (/tmp)', ((tmp.total || 0) - (tmp.free || 0)) * 1024, (tmp.total || 0) * 1024)
			].concat(mnt.map(function(x) { return row(x.mount + ' size', size(x.size)); }))),
			card('Network', [
				row('LAN', d[5].up ? 'Up' : 'Down'), row('IPv4 address', addr), row('Device', d[5].l3_device || d[5].device),
				row('Active connections', String(d[6] || '').trim() || null)
			]),
			E('section', { 'class': 'wm-card wm-wide' }, [ E('h3', {}, 'Wireless'),
				table([ 'SSID', 'Band', 'Channel', 'Security', 'Tx power', 'Status' ], wifi, 'No wireless interfaces reported.') ]),
			E('section', { 'class': 'wm-card wm-wide' }, [ E('h3', {}, 'Connected clients'),
				table([ 'MAC address', 'Network', 'Signal' ], clients, 'No wireless clients are connected.') ]),
			E('section', { 'class': 'wm-card wm-wide' }, [ E('h3', {}, 'Active DHCP leases'),
				table([ 'Hostname', 'IPv4 address', 'MAC address', 'Expires in' ], l4, 'No leases. The DHCP server is off by default in Access Point mode.') ]),
			E('section', { 'class': 'wm-card wm-wide' }, [ E('h3', {}, 'Active DHCPv6 leases'),
				table([ 'Hostname', 'IPv6 address', 'DUID', 'Expires in' ], l6, 'No leases. DHCPv6 is off by default.') ])
		];
	},

	render: function(d) {
		var self = this, grid = E('div', { 'class': 'wm-grid' }, this.cards(d));
		poll.add(function() {
			return self.load().then(function(n) {
				while (grid.firstChild) grid.removeChild(grid.firstChild);
				self.cards(n).forEach(function(c) { grid.appendChild(c); });
			});
		}, 10);
		return E('div', {}, [ E('h2', {}, 'Overview'), grid ]);
	}
});
