/*
 * NAME
 *   Tokiwa article annotations
 * DESCRIPTION
 *   Keep the same margin notes attached to the moving article in both layouts.
 * USAGE
 *   Load after frame-clock.js. Refresh after the article width and spreads are set.
 */
(function () {
	// -------------------------------------------------------------------------
	const defaults = { maxWidth: 18, popup: 20, gap: 12 };
	const svgNS = 'http://www.w3.org/2000/svg';
	const firstLineCenter = 22;
	// -------------------------------------------------------------------------

	function collect(article, layer) {
		const svg = document.createElementNS(svgNS, 'svg');
		svg.setAttribute('aria-hidden', 'true');
		layer.append(svg);
		const notes = [];
		for (const mark of article.querySelectorAll('.tk-note-mark')) {
			const card = document.getElementById(mark.getAttribute('aria-controls'));
			if (!card || !card.classList.contains('tk-note-card')) { continue; }
			card.hidden = true;
			layer.append(card);
			const wire = document.createElementNS(svgNS, 'path');
			svg.append(wire);
			notes.push({ mark, card, wire });
		}
		return notes;
	}

	function show(note, visible, expanded) {
		const { mark, card, wire } = note;
		card.hidden = !visible;
		mark.setAttribute('aria-expanded', String(visible && expanded));
		if (visible) { mark.setAttribute('aria-describedby', card.id); }
		else { mark.removeAttribute('aria-describedby'); }
		if (!visible || card.classList.contains('is-popover')) { wire.removeAttribute('d'); }
	}

	function place(note, left, top, edge) {
		const { card, wire, x, y, height } = note;
		card.style.left = left + 'px';
		card.style.top = top + 'px';
		if (edge == null) { return; }
		const join = top + Math.min(height / 2, firstLineCenter);
		const mid = (left + edge) / 2;
		const turn = Math.abs(join - y) > 4 ? 'H' + mid + 'V' + join : '';
		wire.setAttribute('d', 'M' + x + ' ' + y + turn + 'H' + left);
	}

	/* Pack a group above the next wide block. Carry any excess to the next gap. */
	function pack(notes, start, top, bottom, gap) {
		let cursor = top, end = start, room = bottom - top;
		while (end < notes.length) {
			const note = notes[end];
			if (note.y >= bottom || room < note.height) { break; }
			note.top = Math.max(cursor, note.y - firstLineCenter);
			note.side = true;
			cursor = note.top + note.height + gap;
			room -= note.height + gap;
			end++;
		}
		for (let i = end - 1; i >= start; i--) {
			const note = notes[i];
			note.top = Math.min(note.top, bottom - note.height);
			bottom = note.top - gap;
		}
		return end;
	}

	function arrange(article, visible, box, edge, gap) {
		let first = 0, top = 0;
		for (const block of article.querySelectorAll('table, .tm-figure')) {
			const rect = block.getBoundingClientRect();
			if (rect.right - box.left <= edge || !rect.height) { continue; }
			first = pack(visible, first, top, rect.top - box.top - gap, gap);
			top = Math.max(top, rect.bottom - box.top + gap);
		}
		/* Dense notes can extend beyond the last paragraph. Keep them in
		   the margin instead of dropping the ones that do not fit above it. */
		let bottom = top;
		for (let i = first; i < visible.length; i++) {
			bottom += visible[i].height + gap;
		}
		pack(visible, first, top, Math.max(box.height, bottom), gap);
	}

	function popup(note, box, config, rem) {
		const { card, x, y, mark } = note;
		const { gap } = config;
		const width = Math.min(config.popup * rem, box.width - 2 * gap);
		card.classList.add('is-popover');
		card.style.width = width + 'px';
		show(note, true, true);
		const height = card.offsetHeight;
		const above = mark.getBoundingClientRect().top - box.top - gap - height;
		const below = y + gap;
		const bottom = innerHeight - box.top - gap;
		const top = below + height > bottom && above >= gap - box.top ? above : below;
		const left = Math.max(gap, Math.min(x - width / 2, box.width - gap - width));
		place(note, left, Math.max(0, Math.min(top, bottom - height)));
	}

	function position(article, layer, notes, config, active) {
		const root = document.documentElement;
		const box = article.getBoundingClientRect();
		const edge = box.width + 4;
		const left = layer.getBoundingClientRect().width;
		const rem = parseFloat(getComputedStyle(root).fontSize);
		/* The pane centres on innerWidth. Exclude the scrollbar from usable
		   space. Never shrink cards to the sliver visible in the normal layout. */
		const centeredLeft = (innerWidth - box.width) / 2;
		const room = root.clientWidth - centeredLeft - left - config.gap;
		const width = Math.min(Math.floor(room), config.maxWidth * rem);
		const desktop = matchMedia('(min-width: 768px)').matches && width > 0;
		const clipped = box.left + left + width > root.clientWidth + .5;
		const visible = [];
		for (const note of notes) {
			note.side = false;
			const rect = note.mark.getBoundingClientRect();
			if (!rect.height || note.mark.closest('details:not([open])')) { continue; }
			note.x = rect.right - box.left;
			note.y = rect.bottom - box.top - 1;
			visible.push(note);
		}
		if (desktop) {
			layer.style.setProperty('--note-width', width + 'px');
			for (const { card } of visible) { card.hidden = false; }
			for (const note of visible) { note.height = note.card.offsetHeight; }
			arrange(article, visible, box, edge, config.gap);
		}
		if (active && (!visible.includes(active) || (active.side && !clipped))) { active = null; }
		for (const note of notes) {
			note.clipped = clipped || !note.side;
			if (note === active && note.clipped) {
				popup(note, box, config, rem);
				continue;
			}
			if (note.side) { place(note, left, note.top, edge); }
			show(note, note.side, !clipped);
		}
		return active;
	}

	function main(options = {}) {
		const article = document.querySelector('article .c-rich-text');
		if (!article?.querySelector('.tk-note-mark')) { return; }
		const config = { ...defaults, ...options };
		const host = article.closest('article');
		const layer = document.createElement('div');
		layer.className = 'tk-notes';
		host.classList.add('tk-notes-host');
		document.documentElement.classList.add('has-margin-notes');
		host.append(layer);
		const notes = collect(article, layer);
		const clock = window.tokiwaFrames;
		let active = null;

		function resetPopup() {
			if (!active) { return; }
			active.card.classList.remove('is-popover');
			active.card.style.width = '';
			active = null;
		}

		function layout() {
			const current = active;
			resetPopup();
			active = position(article, layer, notes, config, current);
		}

		function schedule() {
			clock.request(layout);
		}

		function refresh() {
			clock.cancel(layout);
			resetPopup();
			layout();
		}

		function activate(note) {
			if (document.documentElement.classList.contains('zen-anim')) { return; }
			const repeated = active === note;
			resetPopup();
			if (!repeated && note.clipped) { active = note; }
			layout();
			if (note.side && !note.clipped) { clock.nearest(note.card); }
		}

		for (const note of notes) {
			note.mark.addEventListener('click', () => activate(note));
		}
		function outside(event) {
			if (!active || active.mark.contains(event.target) ||
				active.card.contains(event.target)) { return; }
			refresh();
		}
		document.addEventListener('click', outside);
		document.addEventListener('focusin', outside);
		window.addEventListener('keydown', event => {
			if (!active || event.key !== 'Escape' || event.isComposing) { return; }
			event.stopImmediatePropagation();
			event.preventDefault();
			const mark = active.mark;
			refresh();
			mark.focus({ preventScroll: true });
		}, true);

		const observer = new ResizeObserver(schedule);
		observer.observe(article);
		observer.observe(layer);
		for (const note of notes) { observer.observe(note.card); }
		article.addEventListener('toggle', schedule, true);
		article.addEventListener('load', schedule, true);
		document.fonts?.ready.then(schedule);
		document.fonts?.addEventListener('loadingdone', schedule);
		document.addEventListener('tokiwa:layout', schedule);
		window.addEventListener('resize', schedule);
		window.tokiwaNotes = { refresh };
		schedule();
	}

	main();
})();
