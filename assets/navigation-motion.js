/*
 * NAME
 *   Navigation motion
 * DESCRIPTION
 *   Animate visible content and keyboard selection after navigation has settled.
 * USAGE
 *   Call tokiwaMotion.page(container, direction), .pane(main, kind) or .move(from, to).
 */
(function () {
	// -------------------------------------------------------------------------
	const config = {
		easing: 'cubic-bezier(.2, .75, .25, 1)',
		cursor: 120,
		maxTravel: 180,
		page: { duration: 180, distance: 12, opacity: 0.68 },
		preview: { duration: 140, distance: 4, opacity: 0.78 },
		enter: { duration: 200, distance: 10, opacity: 0.68 },
		back: { duration: 200, distance: -10, opacity: 0.68 }
	};
	// -------------------------------------------------------------------------

	function cursorBox(item) {
		if (!item || !item.isConnected || item.classList.contains('home-fit-hidden')) {
			return null;
		}
		/* A wrapped title has separate highlight fragments. Keep those native. */
		const boxes = item.getClientRects();
		if (boxes.length !== 1) { return null; }
		const rect = boxes[0];
		const top = parseFloat(item.style.getPropertyValue('--hl-top')) || 0;
		const bottom = parseFloat(item.style.getPropertyValue('--hl-bottom')) || 0;
		const height = rect.height - top - bottom;
		if (!rect.width || height <= 0) { return null; }
		return { left: rect.left, top: rect.top + top, width: rect.width, height };
	}

	function main(overrides = {}) {
		const settings = { ...config, ...overrides };
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		const content = new Set();
		let cursor = null;

		function enabled() {
			return !reduced.matches && typeof Element.prototype.animate === 'function';
		}

		function clearCursor() {
			if (!cursor) { return; }
			cursor.animation.onfinish = null;
			cursor.animation.cancel();
			cursor.tint.remove();
			cursor.target.removeAttribute('data-moving-cursor');
			cursor = null;
		}

		function move(from, to, timing) {
			if (from === to) { return; }
			if (!from || !to || !enabled() ||
				document.documentElement.classList.contains('zen-anim') ||
				(content.size && to.closest('[data-home-main]'))) {
				clearCursor();
				return;
			}
			const start = cursor && cursor.target === from
				? cursor.tint.getBoundingClientRect() : cursorBox(from);
			/* Measure both ends before retiring the previous highlight. */
			const end = start && cursorBox(to);
			clearCursor();
			if (!end) { return; }
			const dx = start.left - end.left;
			const dy = start.top - end.top;
			const inArticle = to.parentElement.hasAttribute('data-object-navigation');
			const reach = inArticle ? window.innerHeight : settings.maxTravel;
			if (Math.hypot(dx, dy) > reach) { return; }
			/* A long figure or code block would allocate a document-sized layer.
			   Keep the native block tint while the viewport traverses it. */
			if (inArticle && Math.max(start.height, end.height) > 2 * reach) { return; }

			const tint = document.createElement('div');
			tint.className = 'tokiwa-cursor-slide' + (to.matches('a') ? ' is-link' : '');
			tint.setAttribute('aria-hidden', 'true');
			for (const key of ['top', 'left', 'width', 'height']) {
				tint.style[key] = end[key] + 'px';
			}
			/* The document moves under the viewport as an article selection advances.
			   Anchor its highlight to the document so scrolling cannot cut the slide short. */
			if (inArticle) {
				tint.style.position = 'absolute';
				tint.style.top = (end.top + window.scrollY) + 'px';
				tint.style.left = (end.left + window.scrollX) + 'px';
			}
			document.body.appendChild(tint);
			to.setAttribute('data-moving-cursor', '');
			const scale = 'scale(' + start.width / end.width + ',' +
				start.height / end.height + ')';
			const shift = 'translate(' + dx + 'px,' + dy + 'px)';
			const frames = [{ transform: shift + ' ' + scale }, { transform: 'none' }];
			const animation = window.tokiwaFrames.animate(tint, frames,
				timing || { duration: settings.cursor, easing: settings.easing });
			cursor = { tint, animation, inArticle, target: to };
			animation.onfinish = () => {
				if (cursor?.animation === animation) { clearCursor(); }
			};
		}

		function stopContent() {
			content.forEach(animation => animation.cancel());
			content.clear();
		}

		function play(nodes, effect, direction) {
			stopContent();
			if (cursor && cursor.target.closest('[data-home-main]')) { clearCursor(); }
			if (!enabled() || !effect) { return; }
			const distance = effect.distance * direction;
			const frames = [
				{ translate: distance + 'px 0', opacity: effect.opacity },
				{ translate: '0px 0', opacity: 1 }
			];
			for (const node of nodes) {
				const animation = window.tokiwaFrames.animate(node, frames, {
					duration: effect.duration, easing: settings.easing
				});
				content.add(animation);
				animation.onfinish = () => content.delete(animation);
			}
		}

		window.tokiwaMotion = {
			move,
			page(container, dir) {
				if (container && dir) { play([container], settings.page, Math.sign(dir)); }
			},
			pane(main, kind) {
				/* The pane itself belongs to Zen. Leave its measured transform intact. */
				if (main) { play(main.children, settings[kind], 1); }
			}
		};
		window.addEventListener('scroll', () => {
			if (cursor && !cursor.inArticle) { clearCursor(); }
		}, { capture: true, passive: true });
		window.addEventListener('resize', clearCursor);
		document.addEventListener('toggle', event => {
			if (cursor?.inArticle && cursor.target.contains(event.target)) { clearCursor(); }
		}, true);
		function stop() {
			clearCursor();
			stopContent();
		}
		window.addEventListener('pagehide', stop);
		reduced.addEventListener('change', stop);
	}

	main();
})();
