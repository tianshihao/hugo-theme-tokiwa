/*
 * NAME
 *   Tokiwa article annotations
 * DESCRIPTION
 *   Place notes beside a centered article or near their inline reference.
 * USAGE
 *   Load after frame-clock.js. Call tokiwaNotes.zen(on, animate) on a layout switch.
 */
(function () {
	// -------------------------------------------------------------------------
	const defaults = { minWidth: 11, maxWidth: 18, popup: 20, gap: 12, duration: 160 };
	const svgNS = 'http://www.w3.org/2000/svg';
	// -------------------------------------------------------------------------

	function collect(article, layer) {
		const svg = document.createElementNS(svgNS, 'svg');
		svg.setAttribute('aria-hidden', 'true');
		layer.append(svg);
		const notes = [];
		for (const mark of article.querySelectorAll('.tk-note-mark')) {
			const card = document.getElementById(mark.getAttribute('aria-controls'));
			if (!card || !card.classList.contains('tk-note-card')) { continue; }
			const number = mark.querySelector('.tk-note-num');
			card.dataset.noteNumber = number?.textContent || String(notes.length + 1);
			card.hidden = true;
			layer.append(card);
			const wire = document.createElementNS(svgNS, 'path');
			svg.append(wire);
			notes.push({ mark, number, card, wire });
		}
		return notes;
	}

	function show(note, visible, current = false) {
		const { mark, card, wire } = note;
		card.hidden = !visible;
		mark.setAttribute('aria-expanded', String(visible));
		if (visible) { mark.setAttribute('aria-describedby', card.id); }
		else { mark.removeAttribute('aria-describedby'); }
		if (!visible || card.classList.contains('is-popover')) { wire.removeAttribute('d'); }
		card.classList.toggle('is-current', current);
		wire.classList.toggle('is-current', current);
	}

	/* The last line of the mark leaves a clear horizontal route through
	   the line gap. Bend only beyond the article's right edge. */
	function place(note, left, top, edge) {
		const { card, wire, x, y, height } = note;
		card.style.left = left + 'px';
		card.style.top = top + 'px';
		if (edge == null) { return; }
		const join = top + Math.min(height / 2, 24);
		const mid = (left + edge) / 2;
		wire.setAttribute('d', 'M' + x + ' ' + y + 'H' + edge +
			'C' + mid + ' ' + y + ' ' + mid + ' ' + join + ' ' + left + ' ' + join);
	}

	/* Treat protruding tables and code as breaks in the margin. Pack from
	   the reading line down, then lift a group together to clear its end. */
	function pack(notes, top, bottom, gap) {
		let room = bottom - top;
		let cursor = top;
		const placed = [];
		for (const note of notes) {
			if (room < note.height) { continue; }
			note.top = Math.max(cursor, note.y - 24);
			note.side = true;
			placed.push(note);
			cursor = note.top + note.height + gap;
			room -= note.height + gap;
		}
		for (let i = placed.length - 1; i >= 0; i--) {
			const note = placed[i];
			note.top = Math.min(note.top, bottom - note.height);
			bottom = note.top - gap;
		}
	}

	function arrange(article, visible, box, edge, gap) {
		const obstacles = article.querySelectorAll('table, .tm-figure');
		let first = 0;
		let top = gap;
		for (const block of obstacles) {
			const rect = block.getBoundingClientRect();
			if (rect.right <= edge || !rect.height) { continue; }
			let end = first;
			while (end < visible.length && visible[end].y < rect.top - box.top) { end++; }
			pack(visible.slice(first, end), top, rect.top - box.top - gap, gap);
			top = Math.max(top, rect.bottom - box.top + gap);
			first = end;
		}
		pack(visible.slice(first), top, document.body.offsetHeight - gap, gap);
	}

	function main(options = {}) {
		const article = document.querySelector('article .c-rich-text');
		if (!article || !article.querySelector('.tk-note-mark')) { return; }
		const config = { ...defaults, ...options };
		const layer = document.createElement('div');
		layer.className = 'tk-notes';
		document.body.append(layer);
		const notes = collect(article, layer);
		const root = document.documentElement;
		const clock = window.tokiwaFrames;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		let enabled = root.classList.contains('zen');
		let active = null, motion = null, entering = false;

		function stopMotion() {
			if (!motion) { return; }
			motion.onfinish = null;
			motion.cancel();
			motion = null;
		}

		function hideAll() {
			for (const note of notes) { show(note, false); }
		}

		function fade(node, exit = false) {
			const from = exit ? getComputedStyle(node).opacity : 0;
			stopMotion();
			if (reduced.matches || !node.animate || document.hidden) {
				if (exit) { hideAll(); }
				return;
			}
			const frames = [{ opacity: from }, { opacity: exit ? 0 : 1 }];
			motion = clock.animate(node, frames, {
				duration: exit ? config.duration * .7 : config.duration, easing: 'ease-out'
			});
			motion.onfinish = () => {
				if (exit) { hideAll(); }
				motion = null;
			};
		}

		function dismiss() {
			if (!active) { return; }
			stopMotion();
			show(active, active.side);
			active = null;
		}

		function popup(note, box, width) {
			const { card, x, y, mark } = note;
			card.classList.add('is-popover');
			card.style.width = width + 'px';
			show(note, true, true);
			const height = card.offsetHeight;
			const { gap } = config;
			const above = mark.getBoundingClientRect().top - box.top - gap - height;
			const below = y + gap;
			const bottom = innerHeight - box.top - gap;
			const top = below + height > bottom && above >= gap - box.top ? above : below;
			const left = Math.max(gap, Math.min(x - width / 2, box.width - gap - width));
			place(note, left, Math.max(gap, Math.min(top, bottom - height)));
		}

		function layout() {
			if (root.classList.contains('zen-anim')) { return; }
			const box = layer.getBoundingClientRect();
			const edge = article.getBoundingClientRect().right - box.left + 5;
			const left = edge + 24;
			const rem = parseFloat(getComputedStyle(root).fontSize);
			const room = box.width - left - config.gap;
			const wide = enabled && room >= config.minWidth * rem;
			const visible = [];
			for (const note of notes) {
				note.side = false;
				if (!wide && note !== active) { continue; }
				const rect = note.mark.getBoundingClientRect();
				if (!rect.height || note.mark.closest('details:not([open])')) { continue; }
				note.x = (note.number || note.mark).getBoundingClientRect().right - box.left - 2;
				note.y = rect.bottom - box.top - 1;
				visible.push(note);
			}
			if (active && !visible.includes(active)) { dismiss(); }
			if (wide) {
				const width = Math.min(room, config.maxWidth * rem);
				layer.style.setProperty('--note-width', width + 'px');
				for (const { card } of visible) {
					card.classList.remove('is-popover');
					card.style.width = '';
					card.hidden = false;
				}
				for (const note of visible) { note.height = note.card.offsetHeight; }
				arrange(article, visible, box, edge, config.gap);
			}
			for (const note of notes) {
				if (note.side) { place(note, left, note.top, edge); }
				show(note, note.side, note === active);
			}
			if (active && !active.side) {
				popup(active, box, Math.min(config.popup * rem, box.width - 2 * config.gap));
			}
			if (entering && wide) { fade(layer); }
			entering = false;
		}

		function schedule() {
			if (enabled || active) { clock.request(layout); }
		}

		function zen(on, animate) {
			clock.cancel(layout);
			active = null;
			enabled = on;
			entering = on && animate;
			if (!on && animate && notes.some(note => !note.card.hidden)) {
				fade(layer, true);
				return;
			}
			stopMotion();
			hideAll();
			/* Animated entries settle at tokiwa:layout, after the title and
			   wide blocks have finished moving. */
			if (on && !animate) { schedule(); }
		}

		function activate(note) {
			if (root.classList.contains('zen-anim')) { return; }
			const repeated = active === note;
			dismiss();
			if (repeated) { return; }
			active = note;
			layout();
			if (!active) { return; }
			if (note.side) { clock.nearest(note.card); }
			else { fade(note.card); }
		}

		for (const note of notes) {
			note.mark.addEventListener('click', () => activate(note));
			note.mark.addEventListener('keydown', event => {
				if (event.key === 'Enter' || event.key === ' ') { event.stopPropagation(); }
			});
		}
		function outside(event) {
			if (!active || active.mark.contains(event.target) ||
				active.card.contains(event.target)) { return; }
			dismiss();
		}
		document.addEventListener('click', outside);
		document.addEventListener('focusin', outside);
		window.addEventListener('keydown', event => {
			if (!active || event.key !== 'Escape' || event.isComposing) { return; }
			event.stopImmediatePropagation();
			event.preventDefault();
			const mark = active.mark;
			dismiss();
			mark.focus({ preventScroll: true });
		}, true);

		const observer = new ResizeObserver(schedule);
		observer.observe(article);
		for (const note of notes) { observer.observe(note.card); }
		const title = document.querySelector('[data-zen-title]');
		if (title) { observer.observe(title); }
		article.addEventListener('toggle', schedule, true);
		article.addEventListener('load', schedule, true);
		document.fonts?.ready.then(schedule);
		document.fonts?.addEventListener('loadingdone', schedule);
		document.addEventListener('tokiwa:layout', schedule);
		window.addEventListener('resize', schedule);
		window.tokiwaNotes = { zen };
		schedule();
	}

	main();
})();
