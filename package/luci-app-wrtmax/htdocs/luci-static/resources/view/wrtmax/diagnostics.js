'use strict';
'require view';
'require rpc';

var run = rpc.declare({ object: 'wrtmax', method: 'diag', params: [ 'tool', 'host' ] });

return view.extend({
	handleSaveApply: null, handleSave: null, handleReset: null,
	render: function() {
		var host = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '192.168.1.1', 'value': '192.168.1.1' });
		var out = E('pre', { 'class': 'wm-pre' }, 'Choose a tool to run.');
		var btn = function(tool) {
			return E('button', { 'class': 'btn cbi-button-apply', 'click': function(ev) {
				var all = ev.currentTarget.parentNode.querySelectorAll('button');
				all.forEach(function(b) { b.disabled = true; });
				out.textContent = 'Running ' + tool + '…';
				return run(tool, host.value.trim()).then(function(r) {
					out.textContent = r && r.ok ? r.text : 'Error: ' + ((r && r.error) || 'no response');
				}).catch(function(e) { out.textContent = 'Error: ' + e.message; }).finally(function() {
					all.forEach(function(b) { b.disabled = false; });
				});
			} }, tool);
		};
		return E('div', {}, [
			E('h2', {}, 'Diagnostics'),
			E('div', { 'class': 'wm-card' }, [
				E('label', { 'class': 'wm-field' }, [ E('span', {}, 'Hostname or IP address'), host ]),
				E('div', { 'class': 'wm-actions' }, [ btn('ping'), btn('traceroute'), btn('nslookup') ]),
				out
			])
		]);
	}
});
