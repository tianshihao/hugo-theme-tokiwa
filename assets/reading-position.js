/*
 * NAME
 *   Tokiwa article reading position
 * DESCRIPTION
 *   Remember the block at the reading line and follow it through initial layout changes.
 * USAGE
 *   Call window.tokiwaPosition.start() after the article and its contents are prepared.
 */
(function () {
	// ------------------------------------------------------------------------
	const defaults = { prefix: 'tokiwa.reading.v1:', idle: 400, settle: 5000, radius: 24 };
	// ------------------------------------------------------------------------

	function readingLine() {
		return Math.min(96, window.innerHeight * .18);
	}

	function previewing() {
		const focus = document.activeElement;
		return document.querySelector('[data-tokiwa-find]') || focus?.isContentEditable ||
			focus?.matches('input, textarea, select');
	}

	/* A short content fingerprint survives insertions without storing article text.
	   Ignore copy controls, generated line numbers and the state of a summary. */
	function fingerprint(block) {
		if (block.id) { return '#' + block.id; }
		const code = block.matches('.tm-figure') && block.querySelector('code');
		const label = block.matches('details') ? block.firstElementChild : block.rows?.[0];
		const text = code ? code.dataset.src || code.textContent : (label || block).textContent;
		const sample = text.slice(0, 128).replace(/\s+/g, '').replace(/^(展开|收起)/, '');
		let hash = 0;
		for (const ch of sample) { hash = (Math.imul(hash, 31) + ch.codePointAt(0)) | 0; }
		return block.tagName + ':' + hash;
	}

	function children(block) {
		if (block.rows) { return block.rows; }
		if (block.matches('details[open]')) {
			return block.querySelector(':scope > .details-body')?.children;
		}
	}

	/* Search the live collection without measuring every block in a long article.
	   Hidden headings and empty elements have no position in the reading order. */
	function atLine(list, line) {
		let low = 0, high = list.length, match;
		while (low < high) {
			const mid = (low + high) >>> 1;
			let index = mid, box;
			while (index < high) {
				box = list[index].getBoundingClientRect();
				if (box.height > 0) { break; }
				index++;
			}
			if (index === high) { high = mid; }
			else if (box.bottom <= line) { low = index + 1; }
			else {
				match = { index, box };
				high = mid;
			}
		}
		return match;
	}

	function capture(article) {
		const line = readingLine();
		const path = [];
		let list = article.children, box;
		while (list?.length) {
			const hit = atLine(list, line);
			if (!hit || (box && hit.box.top > line)) { break; }
			const block = list[hit.index];
			const part = { index: hit.index, key: fingerprint(block) };
			if (block.matches('details')) { part.open = block.open; }
			path.push(part);
			box = hit.box;
			list = children(block);
		}
		if (!box) { return; }
		const result = {
			path, fraction: Math.max(0, (line - box.top) / box.height),
			gap: Math.max(0, box.top - line)
		};
		for (let i = path[0].index; i >= 0; i--) {
			const block = article.children[i];
			if (block.id && block.matches('h2,h3,h4,h5,h6')) {
				result.heading = block.id;
				result.offset = path[0].index - i;
				break;
			}
		}
		return result;
	}

	function locate(article, saved, radius) {
		if (!Array.isArray(saved?.path) || !saved.path.length) { return; }
		if (!Number.isFinite(saved.fraction) || !Number.isFinite(saved.gap)) { return; }
		if (saved.fraction < 0 || saved.fraction > 1 || saved.gap < 0) { return; }
		const heading = typeof saved.heading === 'string' && document.getElementById(saved.heading);
		let list = article.children, node;
		for (const part of saved.path) {
			if (!Number.isInteger(part?.index) || !list) { return; }
			let index = part.index;
			if (!node && heading?.parentElement === article && Number.isInteger(saved.offset)) {
				index = Array.prototype.indexOf.call(list, heading) + saved.offset;
			}
			const matches = i => list[i] && fingerprint(list[i]) === part.key;
			let next = matches(index) && list[index];
			for (let i = 1; !next && i <= radius; i++) {
				if (matches(index - i)) { next = list[index - i]; }
				else if (matches(index + i)) { next = list[index + i]; }
			}
			/* An edited or removed block can still be reached by its section. */
			if (!next) {
				const fallback = node || (heading?.parentElement === article && heading);
				return fallback && { node: fallback, fraction: 0, gap: 0 };
			}
			node = next;
			if (node.matches('details') && typeof part.open === 'boolean') {
				node.open = part.open;
			}
			list = children(node);
		}
		return { node, fraction: saved.fraction, gap: saved.gap };
	}

	function restore(article, saved, config) {
		const target = locate(article, saved, config.radius);
		if (!target) { return; }
		const controller = new AbortController();
		const options = { signal: controller.signal, passive: true, capture: true };
		const observer = window.ResizeObserver && new ResizeObserver(schedule);
		const timer = setTimeout(stop, config.settle);
		let frame = 0;

		function stop() {
			controller.abort();
			observer?.disconnect();
			clearTimeout(timer);
			cancelAnimationFrame(frame);
		}

		function align() {
			frame = 0;
			if (location.hash || previewing() || !target.node.isConnected) { return stop(); }
			const box = target.node.getBoundingClientRect();
			if (!box.height) { return; }
			const delta = box.top + box.height * target.fraction - target.gap - readingLine();
			if (Math.abs(delta) > .5) { window.scrollBy({ top: delta, behavior: 'instant' }); }
		}

		function schedule() {
			if (!frame && !controller.signal.aborted) { frame = requestAnimationFrame(align); }
		}

		for (const type of ['wheel', 'pointerdown', 'touchstart', 'keydown', 'hashchange',
			'popstate', 'pagehide']) {
			window.addEventListener(type, stop, options);
		}
		window.addEventListener('pageshow', schedule, options);
		article.addEventListener('load', schedule, options);
		document.addEventListener('tokiwa:layout', schedule, options);
		document.fonts?.addEventListener('loadingdone', schedule, options);
		observer?.observe(article);
		align();
		return controller.signal;
	}

	function main(options = {}) {
		const article = document.querySelector('article .c-rich-text');
		if (!article) { return; }
		const config = { ...defaults, ...options };
		const key = config.prefix + location.pathname;
		let saved, timer = 0;
		try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
		const restoring = saved && !location.hash && !previewing() &&
			restore(article, saved, config);

		function save() {
			if (!timer) { return; }
			clearTimeout(timer);
			timer = 0;
			if (previewing()) { return; }
			const top = window.scrollY <= 1;
			const value = !top && capture(article);
			try {
				if (top) { localStorage.removeItem(key); }
				else if (value) { localStorage.setItem(key, JSON.stringify(value)); }
			} catch {}
		}

		function changed() {
			if (restoring && !restoring.aborted) { return; }
			clearTimeout(timer);
			timer = setTimeout(save, config.idle);
		}

		window.addEventListener('scroll', changed, { passive: true });
		window.addEventListener('pagehide', save);
		document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); } });
		document.addEventListener('tokiwa:find-end', changed);
	}

	window.tokiwaPosition = { start: main };
})();
