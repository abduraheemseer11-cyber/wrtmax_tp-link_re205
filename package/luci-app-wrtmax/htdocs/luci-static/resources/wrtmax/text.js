'use strict';
'require baseclass';
'require view';
'require rpc';
'require poll';

var call = rpc.declare({ object: 'wrtmax', method: 'text', params: [ 'kind' ] });

return baseclass.extend({
	create: function(kind, title, interval) {
		return view.extend({
			handleSaveApply: null, handleSave: null, handleReset: null,
			load: function() { return call(kind); },
			render: function(res) {
				var pre = E('pre', { 'class': 'wm-pre' });
				var show = function(r) {
					pre.textContent = (r && r.ok) ? (r.text || '(empty)') : 'Error: ' + ((r && r.error) || 'no response');
				};
				show(res);
				if (interval)
					poll.add(function() { return call(kind).then(show); }, interval);
				return E('div', {}, [
					E('h2', {}, title),
					E('div', { 'class': 'wm-card' }, [
						E('div', { 'class': 'wm-actions wm-actions-top' },
							E('button', { 'class': 'btn cbi-button-apply', 'click': function() { return call(kind).then(show); } }, 'Reload')),
						pre
					])
				]);
			}
		});
	}
});
