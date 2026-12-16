'use strict';
'require view';
'require rpc';
'require ui';

var get = rpc.declare({ object: 'wrtmax', method: 'tftp_get' });
var set = rpc.declare({ object: 'wrtmax', method: 'tftp_set', params: [ 'enabled' ] });

return view.extend({
	handleSaveApply: null, handleSave: null, handleReset: null,
	load: function() { return get(); },
	render: function(res) {
		var box = E('div', {});
		var draw = function(r) {
			while (box.firstChild) box.removeChild(box.firstChild);
			var files = (r && r.files) || [];
			box.appendChild(E('section', { 'class': 'wm-card' }, [
				E('h3', {}, 'Local TFTP share (UDP 69, LAN only)'),
				E('div', { 'class': 'wm-row' }, [ E('span', {}, 'Status'), E('b', {}, r.enabled ? 'Enabled' : 'Disabled') ]),
				E('div', { 'class': 'wm-row' }, [ E('span', {}, 'Shared directory'), E('b', {}, r.root || '—') ]),
				E('div', { 'class': 'wm-actions' }, E('button', {
					'class': 'btn ' + (r.enabled ? 'cbi-button-reset' : 'cbi-button-apply'),
					'click': function() {
						return set(r.enabled ? '0' : '1').then(function(x) {
							if (!x || !x.ok) ui.addNotification(null, E('p', {}, (x && x.error) || 'No response'), 'danger');
							return get().then(draw);
						});
					}
				}, r.enabled ? 'Disable TFTP' : 'Enable TFTP')),
				E('p', { 'class': 'wm-muted' }, 'The share is read-only and stored in RAM, so files are cleared on reboot. Copy files in over SSH, for example: scp -O file.bin root@<router-ip>:/tmp/tftp/')
			]));
			box.appendChild(E('section', { 'class': 'wm-card' }, [
				E('h3', {}, 'Shared files'),
				files.length ? E('div', { 'class': 'wm-scroll' }, E('table', { 'class': 'wm-table' }, [ E('tr', {}, [ E('th', {}, 'Name'), E('th', {}, 'Size') ]) ].concat(files.map(function(f) {
					return E('tr', {}, [ E('td', {}, f.name), E('td', {}, (f.size / 1024).toFixed(1) + ' KiB') ]);
				})))) : E('p', { 'class': 'wm-muted' }, 'The shared directory is empty.')
			]));
		};
		draw(res);
		return E('div', {}, [ E('h2', {}, 'NAS'), box ]);
	}
});
