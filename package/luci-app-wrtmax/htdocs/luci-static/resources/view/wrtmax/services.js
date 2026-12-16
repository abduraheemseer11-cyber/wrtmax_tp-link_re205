'use strict';
'require view';
'require rpc';
'require ui';

var list = rpc.declare({ object: 'wrtmax', method: 'services' });
var act = rpc.declare({ object: 'wrtmax', method: 'service_action', params: [ 'name', 'action' ] });

return view.extend({
	handleSaveApply: null, handleSave: null, handleReset: null,
	load: function() { return list(); },
	render: function(res) {
		var box = E('div', { 'class': 'wm-scroll' });
		var draw = function(r) {
			while (box.firstChild) box.removeChild(box.firstChild);
			var t = E('table', { 'class': 'wm-table' }, E('tr', {}, [ 'Service', 'State', 'At boot', 'Actions' ].map(function(h) { return E('th', {}, h); })));
			((r && r.services) || []).forEach(function(s) {
				var b = function(a, label, cls) {
					return E('button', { 'class': 'btn ' + cls, 'click': function() {
						return act(s.name, a).then(function(x) {
							if (!x || !x.ok) ui.addNotification(null, E('p', {}, (x && x.error) || 'No response'), 'danger');
							return list().then(draw);
						});
					} }, label);
				};
				t.appendChild(E('tr', {}, [
					E('td', {}, s.name),
					E('td', {}, s.running ? 'Running' : 'Not running'),
					E('td', {}, s.enabled ? 'Enabled' : 'Disabled'),
					E('td', {}, E('div', { 'class': 'wm-btns' }, [
						b('restart', 'Restart', 'cbi-button-apply'),
						s.running ? b('stop', 'Stop', 'cbi-button-reset') : b('start', 'Start', 'cbi-button-save'),
						s.enabled ? b('disable', 'Disable', 'cbi-button-reset') : b('enable', 'Enable', 'cbi-button-save')
					]))
				]));
			});
			box.appendChild(t);
		};
		draw(res);
		return E('div', {}, [ E('h2', {}, 'Services'), E('div', { 'class': 'wm-card' }, box) ]);
	}
});
