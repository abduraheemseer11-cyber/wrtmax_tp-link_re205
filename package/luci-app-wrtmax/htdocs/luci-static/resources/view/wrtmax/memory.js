'use strict';
'require view';
'require fs';
'require poll';

var keys = [ 'MemTotal', 'MemFree', 'MemAvailable', 'Buffers', 'Cached', 'Active', 'Inactive', 'Shmem', 'Slab', 'SReclaimable', 'SUnreclaim', 'KernelStack', 'PageTables', 'SwapTotal', 'SwapFree' ];

function parse(txt) {
	var out = {};
	(txt || '').split('\n').forEach(function(l) {
		var m = l.match(/^(\w+):\s+(\d+)/);
		if (m) out[m[1]] = +m[2];
	});
	return out;
}

return view.extend({
	handleSaveApply: null, handleSave: null, handleReset: null,
	load: function() { return fs.read('/proc/meminfo'); },
	render: function(txt) {
		var body = E('div', {});
		var draw = function(t) {
			var v = parse(t), total = v.MemTotal || 0;
			while (body.firstChild) body.removeChild(body.firstChild);
			keys.forEach(function(k) {
				if (v[k] == null) return;
				var pct = total ? Math.min(100, Math.round(v[k] * 100 / total)) : 0;
				body.appendChild(E('div', { 'class': 'wm-meter' }, [
					E('div', { 'class': 'wm-row' }, [ E('span', {}, k), E('b', {}, (v[k] / 1024).toFixed(1) + ' MiB') ]),
					E('div', { 'class': 'wm-bar' }, E('i', { 'style': 'width:' + pct + '%' }))
				]));
			});
		};
		draw(txt);
		poll.add(function() { return fs.read('/proc/meminfo').then(draw); }, 5);
		return E('div', {}, [ E('h2', {}, 'Free Memory'), E('div', { 'class': 'wm-card' }, [ E('h3', {}, '/proc/meminfo'), body ]) ]);
	}
});
