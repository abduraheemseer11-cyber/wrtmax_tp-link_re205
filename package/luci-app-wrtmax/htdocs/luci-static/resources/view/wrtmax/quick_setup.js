'use strict';
'require view';
'require rpc';
'require ui';

var qsGet = rpc.declare({ object: 'wrtmax', method: 'qs_get' });
var FIELDS = [ 'ipaddr', 'netmask', 'mode', 'ssid', 'channel_2g', 'channel_5g', 'guests',
	'guest1_ssid', 'guest1_key', 'guest2_ssid', 'guest2_key', 'guest3_ssid', 'guest3_key', 'guest4_ssid', 'guest4_key',
	'vlan_enabled', 'vlan_id', 'protected', 'key', 'up_band', 'up_ssid', 'up_key', 'up_open', 'up_wds', 'apply' ];
var qsSave = rpc.declare({ object: 'wrtmax', method: 'qs_save', params: FIELDS });

var MASKS = [ '255.0.0.0', '255.255.0.0', '255.255.240.0', '255.255.248.0', '255.255.252.0', '255.255.254.0', '255.255.255.0', '255.255.255.128', '255.255.255.192', '255.255.255.224', '255.255.255.240' ];
var CH2 = [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 ].map(function(c) { return [ String(c), c + ' (' + (2407 + 5 * c) + ' MHz)' ]; });
var CH5 = [ 36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 132, 136, 140, 144, 149, 153, 157, 161, 165 ].map(function(c) {
	return [ String(c), c + ' (' + (5000 + 5 * c) + ' MHz)' + (c >= 52 && c <= 144 ? ' DFS' : '') + (c == 165 ? ' 20 MHz only' : '') ];
});
var DEFAULTS = { ipaddr: '192.168.1.20', netmask: '255.255.255.0', mode: 'ap', channel_2g: '6', channel_5g: '36', guests: '0' };

function select(opts, value) {
	var s = E('select', { 'class': 'cbi-input-select' }, opts.map(function(o) {
		return E('option', { 'value': o[0] }, o[1]);
	}));
	if (opts.some(function(o) { return o[0] === value; })) s.value = value;
	return s;
}
function text(value, ph) {
	var i = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': ph || '', 'autocomplete': 'off' });
	i.value = value || '';
	return i;
}
function password(ph) {
	var i = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'placeholder': ph || '', 'autocomplete': 'new-password', 'maxlength': 63 });
	var b = E('button', { 'type': 'button', 'class': 'wm-eye', 'aria-label': 'Show or hide password', 'click': function(ev) {
		ev.preventDefault();
		i.type = i.type === 'password' ? 'text' : 'password';
		b.textContent = i.type === 'password' ? 'Show' : 'Hide';
	} }, 'Show');
	return { input: i, node: E('div', { 'class': 'wm-pass' }, [ i, b ]) };
}
function field(label, node, note) {
	return E('label', { 'class': 'wm-field' }, [ E('span', {}, label), node ].concat(note ? [ E('small', {}, note) ] : []));
}
function check(label, on) {
	var i = E('input', { 'type': 'checkbox' });
	i.checked = !!on;
	return { input: i, node: E('label', { 'class': 'wm-check' }, [ i, E('span', {}, label) ]) };
}
function reveal(children) {
	return E('div', { 'class': 'wm-reveal' }, E('div', {}, children));
}

return view.extend({
	handleSaveApply: null, handleSave: null, handleReset: null,
	load: function() { return qsGet(); },

	render: function(cur) {
		cur = cur || {};
		var f = {};
		f.ipaddr = text(cur.ipaddr || DEFAULTS.ipaddr);
		f.netmask = select(MASKS.map(function(m) { return [ m, m ]; }), cur.netmask || DEFAULTS.netmask);
		f.mode = select([ [ 'ap', 'Access Point' ], [ 'ap_wds', 'Access Point (WDS)' ], [ 'client', 'Client' ], [ 'repeater', 'Repeater' ] ], cur.mode);
		var same = cur.ssid_2g && cur.ssid_2g === cur.ssid_5g;
		f.ssid = text(same ? cur.ssid_2g : '', 'WrtMax_WiFi');
		f.channel_2g = select(CH2, cur.channel_2g || DEFAULTS.channel_2g);
		f.channel_5g = select(CH5, cur.channel_5g || DEFAULTS.channel_5g);
		f.guests = select([ [ '0', '0 - None' ], [ '1', '1' ], [ '2', '2' ], [ '3', '3' ], [ '4', '4' ] ], cur.guests);
		var vlan = check('Add VLAN', !!cur.vlan_id);
		f.vlan_id = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': 1, 'max': 4094, 'placeholder': '10' });
		f.vlan_id.value = cur.vlan_id || '';
		var prot = check('Wifi-Password Protection', cur.protected == 1);
		var key = password(cur.protected == 1 ? 'Leave blank to keep the current password' : 'At least 8 characters');
		f.up_band = select([ [ '2g', '2.4 GHz' ], [ '5g', '5 GHz' ] ], cur.up_band);
		f.up_ssid = text(cur.up_ssid, 'Name of the network to connect to');
		var upKey = password('Upstream password');
		var upOpen = check('The upstream network is open (no password)', false);
		var upWds = check('The upstream router supports WDS (4-address bridging)', cur.up_wds == 1);

		var guestRows = [ 1, 2, 3, 4 ].map(function(n) {
			var name = text('', 'Automatic: <SSID>_Guest' + n), pw = password('Blank: same password as the main network');
			f['guest' + n + '_ssid'] = name; f['guest' + n + '_key'] = pw.input;
			return E('fieldset', { 'class': 'wm-guest' }, [ E('legend', {}, 'Guest ' + n), field('SSID', name), field('Password', pw.node) ]);
		});
		var guestBox = reveal([
			E('p', { 'class': 'wm-note' }, 'Each guest network is broadcast on 2.4 GHz and 5 GHz with client isolation enabled. It shares the same LAN or VLAN as the main network. The MT7628 radio supports 4 networks in total, so the 4th guest is created on 5 GHz only (in Repeater mode the uplink also takes one slot). Guest settings are recreated each time you save.')
		].concat(guestRows));
		var vlanBox = reveal([ field('VLAN ID', f.vlan_id, 'Creates br-lan.<ID>, bridge Pro<ID> and interface VLAN<ID>, then moves the wireless networks to it. Management stays on the untagged LAN. Your upstream switch or router must carry this tag.') ]);
		var protBox = reveal([ field('Wi-Fi password', key.node, 'WPA2-PSK, 8 to 63 characters.') ]);
		var upBox = reveal([ field('Upstream band', f.up_band), field('Upstream SSID', f.up_ssid), field('Upstream password', upKey.node), upOpen.node, upWds.node,
			E('p', { 'class': 'wm-note' }, 'Client mode turns the local access points off. Manage the device through the Ethernet port. Without WDS, traffic is bridged with relayd.') ]);

		var sync = function() {
			guestBox.classList.toggle('open', f.guests.value !== '0');
			guestRows.forEach(function(r, i) { r.hidden = i >= +f.guests.value; });
			vlanBox.classList.toggle('open', vlan.input.checked);
			protBox.classList.toggle('open', prot.input.checked);
			upBox.classList.toggle('open', f.mode.value === 'client' || f.mode.value === 'repeater');
		};
		[ f.guests, f.mode, vlan.input, prot.input ].forEach(function(x) { x.addEventListener('change', sync); });
		sync();

		var msg = E('div', { 'class': 'wm-msg', 'role': 'status', 'hidden': '' });
		var say = function(kind, t) { msg.hidden = false; msg.className = 'wm-msg ' + kind; msg.textContent = t; };
		var buttons;
		var submit = function(apply) {
			var v = {
				vlan_enabled: vlan.input.checked ? '1' : '0', protected: prot.input.checked ? '1' : '0',
				key: key.input.value, up_key: upOpen.input.checked ? '' : upKey.input.value,
				up_open: upOpen.input.checked ? '1' : '0', up_wds: upWds.input.checked ? '1' : '0', apply: apply ? '1' : '0'
			};
			Object.keys(f).forEach(function(k) { v[k] = f[k].value; });
			v.ipaddr = v.ipaddr.trim();
			buttons.forEach(function(b) { b.disabled = true; });
			say('info', apply ? 'Saving and applying…' : 'Saving…');
			return qsSave.apply(null, FIELDS.map(function(k) { return v[k]; })).then(function(r) {
				if (!r || !r.ok) { say('error', (r && r.error) || 'No response from the router.'); return; }
				if (!apply) { say('ok', 'Saved. The settings take effect after Save & Apply or a reboot.'); return; }
				var host = window.location.hostname;
				if (host !== v.ipaddr && cur.ipaddr !== v.ipaddr) {
					var url = window.location.protocol + '//' + v.ipaddr + '/cgi-bin/luci/admin/quick_setup';
					say('ok', 'Applied. Opening ' + url + ' in 15 seconds. If it does not load, set your computer to an address in the new subnet.');
					window.setTimeout(function() { window.location.href = url; }, 15000);
				} else {
					say('ok', 'Applied. Wi-Fi restarts now; if you are connected wirelessly, reconnect in a few seconds.');
				}
			}).catch(function(e) {
				say('error', 'Request failed: ' + e.message);
			}).finally(function() {
				buttons.forEach(function(b) { b.disabled = false; });
			});
		};
		var reset = function() {
			Object.keys(DEFAULTS).forEach(function(k) { f[k].value = DEFAULTS[k]; });
			[ f.ssid, f.vlan_id, key.input, f.up_ssid, upKey.input ].forEach(function(x) { x.value = ''; });
			[ 1, 2, 3, 4 ].forEach(function(n) { f['guest' + n + '_ssid'].value = ''; f['guest' + n + '_key'].value = ''; });
			[ vlan, prot, upOpen, upWds ].forEach(function(c) { c.input.checked = false; });
			f.up_band.value = '2g';
			sync();
			say('info', 'Fields restored to their defaults. Nothing has been written to the router yet.');
		};
		buttons = [
			E('button', { 'type': 'button', 'class': 'btn wm-btn-apply', 'click': function() { return submit(true); } }, 'Save & Apply'),
			E('button', { 'type': 'button', 'class': 'btn wm-btn-save', 'click': function() { return submit(false); } }, 'Save'),
			E('button', { 'type': 'button', 'class': 'btn wm-btn-reset', 'click': reset }, 'Reset')
		];

		return E('div', { 'class': 'wm-quick' }, [
			E('h2', {}, 'Quick Setup'),
			E('p', { 'class': 'wm-sub' }, 'Configure basic network and wireless settings'),
			E('section', { 'class': 'wm-card' }, [ E('h3', {}, 'Network'),
				field('IPv4 address', f.ipaddr), field('IPv4 netmask', f.netmask), field('Mode', f.mode), upBox ]),
			E('section', { 'class': 'wm-card' }, [ E('h3', {}, 'Wireless'),
				field('SSID', f.ssid, same ? null : 'Leave blank to keep the current names: ' + (cur.ssid_2g || '—') + ' and ' + (cur.ssid_5g || '—') + '.'),
				field('Channel-2GHz', f.channel_2g), field('Channel-5GHz', f.channel_5g),
				field('MORE GUEST.SSID', f.guests), guestBox ]),
			E('section', { 'class': 'wm-card' }, [ E('h3', {}, 'Options'), vlan.node, vlanBox, prot.node, protBox ]),
			msg,
			E('div', { 'class': 'wm-actions' }, buttons)
		]);
	}
});
