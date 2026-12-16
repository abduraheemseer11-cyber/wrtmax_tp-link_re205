'use strict';
'require view';
'require rpc';
'require poll';

var devs = rpc.declare({ object: 'luci-rpc', method: 'getNetworkDevices', expect: { '': {} } });

function rate(bps) {
	bps *= 8;
	if (bps >= 1e6) return (bps / 1e6).toFixed(2) + ' Mbit/s';
	if (bps >= 1e3) return (bps / 1e3).toFixed(1) + ' kbit/s';
	return Math.round(bps) + ' bit/s';
}

return view.extend({
	handleSaveApply: null, handleSave: null, handleReset: null,
	load: function() { return devs(); },
	render: function(first) {
		var sel = E('select', { 'class': 'cbi-input-select' });
		Object.keys(first).filter(function(n) { return n !== 'lo'; }).sort().forEach(function(n) {
			sel.appendChild(E('option', { 'value': n, 'selected': n === 'br-lan' ? '' : null }, n));
		});
		var rx = E('b', {}, '—'), tx = E('b', {}, '—');
		var canvas = E('canvas', { 'class': 'wm-chart', 'aria-label': 'Download and upload rate over the last two minutes' });
		var last = null, hist = [];
		var draw = function() {
			var w = canvas.clientWidth, h = canvas.clientHeight, r = window.devicePixelRatio || 1;
			if (!w) return;
			canvas.width = w * r; canvas.height = h * r;
			var c = canvas.getContext('2d'); c.scale(r, r); c.clearRect(0, 0, w, h);
			c.strokeStyle = '#e5e7eb';
			for (var g = 1; g < 4; g++) { c.beginPath(); c.moveTo(0, h * g / 4); c.lineTo(w, h * g / 4); c.stroke(); }
			var max = hist.reduce(function(m, p) { return Math.max(m, p[0], p[1]); }, 1024);
			[ '#7c3aed', '#2563eb' ].forEach(function(col, k) {
				c.beginPath(); c.strokeStyle = col; c.lineWidth = 2;
				hist.forEach(function(p, i) {
					var x = w * i / 59, y = h - 3 - (h - 8) * p[k] / max;
					i ? c.lineTo(x, y) : c.moveTo(x, y);
				});
				c.stroke();
			});
		};
		var sample = function(all) {
			var s = (all[sel.value] || {}).stats;
			if (!s) return;
			var now = { t: Date.now(), rx: s.rx_bytes, tx: s.tx_bytes };
			if (last && now.t > last.t && now.rx >= last.rx && now.tx >= last.tx) {
				var dt = (now.t - last.t) / 1000, p = [ (now.rx - last.rx) / dt, (now.tx - last.tx) / dt ];
				hist.push(p); if (hist.length > 60) hist.shift();
				rx.textContent = rate(p[0]); tx.textContent = rate(p[1]);
				draw();
			}
			last = now;
		};
		sel.addEventListener('change', function() { last = null; hist = []; rx.textContent = tx.textContent = '—'; draw(); });
		sample(first);
		poll.add(function() { return devs().then(sample); }, 2);
		return E('div', {}, [
			E('h2', {}, 'Traffic Monitor'),
			E('div', { 'class': 'wm-card' }, [
				E('label', { 'class': 'wm-field' }, [ E('span', {}, 'Interface'), sel ]),
				E('div', { 'class': 'wm-rates' }, [
					E('div', {}, [ E('span', { 'class': 'wm-dot wm-dot-rx' }), 'Download (RX) ', rx ]),
					E('div', {}, [ E('span', { 'class': 'wm-dot wm-dot-tx' }), 'Upload (TX) ', tx ])
				]),
				canvas,
				E('p', { 'class': 'wm-muted' }, 'Measured from the kernel interface counters every 2 seconds while this page is open. RX and TX are from the point of view of the selected interface.')
			])
		]);
	}
});
