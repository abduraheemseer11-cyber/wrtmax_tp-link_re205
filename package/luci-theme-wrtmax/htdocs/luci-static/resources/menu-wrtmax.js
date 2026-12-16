'use strict';
'require baseclass';
'require ui';

/* Builds the WrtMax shell from LuCI's menu tree. Entries whose page does not
   exist (or is hidden by ACL) are left out, so there are no dead links. */

var I = {
	status: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
	quick: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
	system: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
	services: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
	nas: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
	network: '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5V13M12 13l-5.5 4M12 13l5.5 4"/>',
	traffic: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
	logout: '<path d="M10 4H5v16h5M16 8l4 4-4 4M20 12H9"/>'
};

function icon(name) {
	var s = E('span', { 'style': 'display:contents' });
	s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[name] + '</svg>';
	return s.firstChild;
}
function node(tree, path) {
	var n = tree;
	path.split('/').forEach(function(p) { n = n && n.children ? n.children[p] : null; });
	return n;
}

return baseclass.extend({
	__init__: function() {
		ui.menu.load().then(L.bind(this.render, this));
	},

	render: function(tree) {
		var here = (L.env.requestpath && L.env.requestpath.length ? L.env.requestpath : L.env.dispatchpath || []).join('/');
		var best = null, title = '';
		var link = function(path, label, ic) {
			if (!node(tree, path)) return null;
			var a = E('a', { 'href': L.url(path) }, (ic ? [ icon(ic) ] : []).concat([ E('span', {}, label) ]));
			if ((here === path || here.indexOf(path + '/') === 0) && (!best || path.length > best.path.length))
				best = { a: a, path: path, label: label };
			return a;
		};
		var children = function(path, skip) {
			var n = node(tree, path);
			if (!n) return [];
			return ui.menu.getChildren(n).filter(function(c) { return (skip || []).indexOf(c.name) < 0; }).map(function(c) {
				return link(path + '/' + c.name, _(c.title));
			});
		};
		var group = function(label, ic, links) {
			links = links.filter(function(x) { return x; });
			if (!links.length) return null;
			return E('details', {}, [ E('summary', {}, [ icon(ic), E('span', {}, label) ]), E('div', {}, links) ]);
		};

		var items = [
			group('Status', 'status', [
				link('admin/status/overview', 'Overview'),
				link('admin/wrtmax/firewall', 'Firewall'),
				link('admin/wrtmax/routes', 'Routing Table'),
				link('admin/wrtmax/syslog', 'System Log'),
				link('admin/wrtmax/dmesg', 'Kernel Log'),
				link('admin/wrtmax/processes', 'System Processes'),
				link('admin/wrtmax/realtime', 'Realtime Info'),
				link('admin/wrtmax/memory', 'Free Memory')
			]),
			link('admin/quick_setup', 'Quick Setup', 'quick'),
			group('System', 'system', children('admin/system')),
			group('Services', 'services', [ link('admin/wrtmax/services', 'Service Manager') ].concat(children('admin/services'))),
			link('admin/nas', 'NAS', 'nas'),
			group('Network', 'network', children('admin/network', [ 'diagnostics' ]).concat([ link('admin/wrtmax/diagnostics', 'Diagnostics') ])),
			link('admin/traffic', 'Traffic Monitor', 'traffic'),
			link('admin/logout', 'Log out', 'logout')
		].filter(function(x) { return x; });

		if (best) {
			best.a.classList.add('active');
			title = best.label;
		}
		items.forEach(function(it) {
			if (it.tagName === 'DETAILS' && best && it.contains(best.a)) it.open = true;
		});

		var close = function() { document.body.classList.remove('wm-open'); };
		var side = E('aside', { 'class': 'wm-side' }, [
			E('div', { 'class': 'wm-brand' }, [
				E('img', { 'src': '/luci-static/wrtmax/logo.png', 'alt': 'WrtMax' }),
				E('b', {}, 'WrtMax'), E('span', {}, 'TP-Link RE205')
			]),
			E('nav', { 'class': 'wm-nav' }, items),
			E('div', { 'class': 'wm-support' }, 'WrtMax Firmware Solutions · 776 538 297')
		]);

		var refresh = E('button', { 'type': 'button', 'class': 'wm-refresh', 'title': 'Reload this page', 'click': function() { location.reload(); } });
		var setState = function(on) {
			refresh.classList.toggle('on', on);
			refresh.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg><span>' + (on ? 'Refreshing' : 'Refresh') + '</span>';
		};
		setState(!!(L.Poll && L.Poll.active && L.Poll.active()));
		document.addEventListener('poll-start', function() { setState(true); });
		document.addEventListener('poll-stop', function() { setState(false); });

		var top = E('div', { 'class': 'wm-top' }, [
			E('button', { 'type': 'button', 'class': 'wm-burger', 'aria-label': 'Menu', 'click': function() { document.body.classList.toggle('wm-open'); } }, '☰'),
			E('span', { 'class': 'wm-title' }, 'WrtMax'),
			title ? E('span', { 'class': 'wm-page' }, title) : ''
		]);
		var ind = document.getElementById('indicators');
		if (ind) top.appendChild(ind);
		top.appendChild(refresh);

		document.body.appendChild(side);
		document.body.appendChild(top);
		document.body.appendChild(E('div', { 'class': 'wm-shade', 'click': close }));
		document.addEventListener('keydown', function(ev) { if (ev.key === 'Escape') close(); });
	}
});
