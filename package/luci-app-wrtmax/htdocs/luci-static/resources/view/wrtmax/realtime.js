'use strict';
'require view';
'require rpc';
'require fs';
'require poll';

var info = rpc.declare({ object: 'system', method: 'info', expect: { '': {} } });
function read() {
	return Promise.all([ info(), fs.read('/proc/sys/net/netfilter/nf_conntrack_count').catch(function() { return ''; }) ]);
}

return view.extend({
	handleSaveApply: null, handleSave: null, handleReset: null,
	load: read,
	render: function(first) {
		var grid = E('div', { 'class': 'wm-grid wm-stats' });
		var draw = function(d) {
			var s = d[0], m = s.memory || {}, l = s.load || [];
			var items = [
				[ 'Load, 1 min', l.length ? (l[0] / 65535).toFixed(2) : '—' ],
				[ 'Load, 5 min', l.length ? (l[1] / 65535).toFixed(2) : '—' ],
				[ 'Load, 15 min', l.length ? (l[2] / 65535).toFixed(2) : '—' ],
				[ 'RAM in use', m.total ? Math.round(100 - (m.available != null ? m.available : m.free) * 100 / m.total) + '%' : '—' ],
				[ 'RAM available', m.total ? ((m.available != null ? m.available : m.free) / 1048576).toFixed(1) + ' MiB' : '—' ],
				[ 'Tracked connections', String(d[1] || '').trim() || '—' ]
			];
			while (grid.firstChild) grid.removeChild(grid.firstChild);
			items.forEach(function(i) {
				grid.appendChild(E('section', { 'class': 'wm-card wm-stat' }, [ E('span', {}, i[0]), E('b', {}, i[1]) ]));
			});
		};
		draw(first);
		poll.add(function() { return read().then(draw); }, 3);
		return E('div', {}, [ E('h2', {}, 'Realtime Info'), grid ]);
	}
});
