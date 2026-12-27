/*
 * NAME
 *   Article title motion
 * DESCRIPTION
 *   Move the article heading between the sticky rail and the flowing Zen title.
 * USAGE
 *   Capture before switching layout, then play after restoring the reading line.
 */
(function () {
	// -------------------------------------------------------------------------
	const defaults = { duration: 300, easing: 'cubic-bezier(.25, .65, .3, 1)' };
	// -------------------------------------------------------------------------

	function measure(node, shift, compact) {
		const box = node.getBoundingClientRect();
		const style = getComputedStyle(node);
		const pane = node.closest('[data-home-rail], [data-home-pane]');
		const transform = getComputedStyle(pane).transform;
		const offset = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
		const result = {
			node, align: style.textAlign, width: box.width, layoutHeight: box.height,
			left: box.left - offset - shift,
			top: box.top + parseFloat(style.paddingTop)
		};
		if (compact) { return result; }
		const range = document.createRange();
		range.selectNodeContents(node);
		const lines = range.getClientRects();
		const text = lines.length === 1 ? lines[0] : range.getBoundingClientRect();
		result.lines = lines.length;
		result.height = text.height;
		result.center = text.left + text.width / 2 - offset - shift;
		return result;
	}

	function main(options = {}) {
		const rail = document.querySelector('header .article-title');
		const title = document.querySelector('[data-zen-title]');
		if (!rail || !title) { return; }
		const article = title.nextElementSibling;
		const root = document.documentElement;
		const timing = { ...defaults, ...options, fill: 'both' };
		let flights = [];
		let motion = [];
		let lift = null;

		function stop() {
			for (const animation of motion) {
				animation.onfinish = null;
				animation.cancel();
			}
			for (const node of flights) { node.remove(); }
			flights = [];
			motion = [];
			lift = null;
			root.classList.remove('title-moving');
		}

		function capture(animate, bounds) {
			const top = article.getBoundingClientRect().top;
			const active = animate && !!article.animate && !document.hidden;
			if (!active) { stop(); }
			if (!active || motion.length) { return { active, top, article }; }
			/* Restoring a deep reading position puts the in-flow title above
			   the viewport. Only the rail heading needs a flight in this case. */
			const deep = top < 0;
			const shift = bounds ? bounds.shift :
				parseFloat(root.style.getPropertyValue('--zen-shift'));
			const left = measure(rail, 0, deep);
			const center = deep ? null : measure(title, shift || 0);
			const delta = center ? center.layoutHeight * (bounds ? -1 : 1) : 0;
			return { active, top, article, delta, from: bounds ? left : center,
				to: bounds ? center : left };
		}

		function flight(box, start, end) {
			const node = box.node.cloneNode(true);
			node.removeAttribute('data-zen-title');
			node.setAttribute('aria-hidden', 'true');
			node.className = 'article-title title-flight tracking-tight';
			Object.assign(node.style, {
				left: box.left + 'px', top: box.top + 'px',
				width: box.width + 'px', textAlign: box.align
			});
			document.body.appendChild(node);
			flights.push(node);
			motion.push(window.tokiwaFrames.animate(node, [start, end], timing));
		}

		/* Make room early on entry, and keep it until the heading has cleared
		   the text on exit. Only the transform changes between painted frames. */
		function liftFrames() {
			const offset = lift.reversed ? -lift.delta : 0;
			const start = { translate: '0 ' + (offset + lift.delta) + 'px' };
			const end = { translate: '0 ' + offset + 'px' };
			const hold = lift.delta < 0 ? { ...end, offset: .32 } : { ...start, offset: .68 };
			return [start, hold, end];
		}

		function reverse() {
			/* Changing the in-flow title moves the layout origin immediately.
			   Rebase the running translation before reversing its timeline. */
			if (lift) {
				lift.reversed = !lift.reversed;
				for (const animation of lift.effects) {
					animation.effect.setKeyframes(liftFrames());
				}
			}
			for (const animation of motion) { animation.reverse(); }
		}

		function play(before) {
			if (!before.active) { return; }
			if (motion.length) { reverse(); return; }
			const { from, to, delta } = before;
			const shift = (x, y) => 'translate(' + x + 'px,' + y + 'px)';
			const still = { transform: 'none', opacity: 1 };
			root.classList.add('title-moving');
			/* Deep in a post, let the title leave the viewport near its origin.
			   Never fly it over the paragraphs the reader is following. */
			if (!from || !to || to.top + to.height < 0 || from.top + from.height < 0) {
				const away = { transform: shift(64, -24), opacity: 0 };
				if (to?.node === rail) { flight(to, away, still); }
				else { flight(from, still, away); }
			} else {
				const dx = to.center - from.center;
				const dy = to.top - from.top;
				const wrap = from.lines !== 1 || to.lines !== 1;
				flight(from, still, { transform: shift(dx, dy), opacity: wrap ? 0 : 1 });
				if (wrap) { flight(to, { transform: shift(-dx, -dy), opacity: 0 }, still); }
			}
			if (Math.abs(delta) > 0.5 && before.top >= 0) {
				lift = { delta, reversed: false, effects: [] };
				const footer = document.querySelector('[data-home-footer]');
				for (const node of [article, footer]) {
					if (node) {
						lift.effects.push(window.tokiwaFrames.animate(node, liftFrames(), timing));
					}
				}
				motion.push(...lift.effects);
			}
			motion[0].onfinish = stop;
		}

		window.tokiwaTitle = { capture, play };
		window.addEventListener('resize', stop);
		window.addEventListener('pagehide', stop);
		window.addEventListener('wheel', () => {
			if (motion.length) { stop(); }
		}, { passive: true });
		window.addEventListener('keydown', event => {
			if (motion.length && event.key !== 'z') { stop(); }
		});
	}

	main();
})();
