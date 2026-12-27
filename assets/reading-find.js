/*
 * NAME
 *   reading-find.js
 * DESCRIPTION
 *   Search rendered prose and code, or jump by a two-character CJK Sneak motion.
 * USAGE
 *   Load after frame-clock.js. Call start(stop, sync) from the navigation controller.
 */
(function () {
	// ---------------------------------------------------------------------------
	const defaults = { paintLimit: 320, duration: 115, margin: 76 };
	const mspy = { Z: 'v', C: 'i', S: 'u', a: 'o', e: 'o' };
	const blocks = /^(P|DIV|LI|DT|DD|H[1-6]|TH|TD|PRE|BR|SUMMARY|FIGCAPTION|BLOCKQUOTE)$/;
	const omit = 'script,style,svg,math,template,[hidden],.katex,.tk-note-num,.tk-note-card,' +
		'.tm-lang,.tm-copy,.tm-gutter,.tm-scrollbar,[aria-hidden="true"]';
	// ---------------------------------------------------------------------------

	function indexText(article, includeClosed = false) {
		const rows = [];
		let row;
		function visit(node) {
			if (node.nodeType === Node.TEXT_NODE) {
				const text = node.data;
				if (!text || (!row && !text.trim())) { return; }
				if (!row) {
					row = { text: '', spans: [] };
					rows.push(row);
				}
				row.spans.push({ node, offset: row.text.length });
				row.text += text;
				return;
			}
			if (node.nodeType !== Node.ELEMENT_NODE || node.matches(omit)) { return; }
			const split = blocks.test(node.tagName) || node.classList.contains('tm-line');
			if (split) { row = null; }
			if (!includeClosed && node.tagName === 'DETAILS' && !node.open) {
				if (node.firstElementChild) { visit(node.firstElementChild); }
			} else {
				for (const child of node.childNodes) { visit(child); }
			}
			if (split) { row = null; }
		}
		visit(article);
		return rows;
	}

	function toRange({ row, from, to }) {
		const spans = row.spans;
		function at(offset) {
			let lo = 0, hi = spans.length;
			while (lo + 1 < hi) {
				const mid = (lo + hi) >> 1;
				if (spans[mid].offset <= offset) { lo = mid; }
				else { hi = mid; }
			}
			return spans[lo];
		}
		const a = at(from), b = at(to - 1);
		const range = document.createRange();
		range.setStart(a.node, from - a.offset);
		range.setEnd(b.node, to - b.offset);
		return range;
	}

	function sneakHits(row, pair, pages, hits) {
		const text = row.text;
		function test(index, key) {
			const cp = text.codePointAt(index);
			if (cp == null) { return 0; }
			const width = cp > 65535 ? 2 : 1;
			if (cp === key.codePointAt(0)) { return width; }
			if (cp < 128) {
				return cp >= 65 && cp <= 90 && cp + 32 === key.charCodeAt(0) ? 1 : 0;
			}
			const initial = pages?.[cp >> 8]?.[cp & 255];
			if (!initial || initial === '.') { return 0; }
			return (mspy[initial] || initial) === key ? width : 0;
		}
		for (let i = 0; i < text.length; i++) {
			const first = test(i, pair[0]);
			if (!first) { continue; }
			const last = test(i + first, pair[1]);
			if (last) { hits.push({ row, from: i, to: i + first + last }); }
		}
	}

	function literalPattern(query, site) {
		const escape = part => part.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&');
		if (!site) { return new RegExp(escape(query), /[A-Z]/.test(query) ? 'gu' : 'giu'); }
		/* Pangu adds spaces at CJK/Latin boundaries after Hugo writes the index. */
		const words = query.split(/\s+/u).map(word => {
			const runs = word.match(/[\x00-\x7f]+|[^\x00-\x7f]+/gu) || [];
			return runs.map(escape).join('\\s*');
		});
		return new RegExp(words.join('\\s+'), 'giu');
	}

	function matches(rows, query, sneak, pages, site = false) {
		const hits = [];
		if (sneak) {
			const pair = Array.from(query);
			if (pair.length !== 2) { return hits; }
			for (const row of rows) { sneakHits(row, pair, pages, hits); }
			return hits;
		}
		if (!query) { return hits; }
		const literal = literalPattern(query, site);
		for (const row of rows) {
			for (const match of row.text.matchAll(literal)) {
				hits.push({ row, from: match.index, to: match.index + match[0].length });
			}
		}
		return hits;
	}

	function firstIndex(hits, line, dir) {
		let lo = 0, hi = hits.length;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			const box = toRange(hits[mid]).getBoundingClientRect();
			if (box.top + window.scrollY < line) { lo = mid + 1; }
			else { hi = mid; }
		}
		return dir > 0 ? lo % hits.length : (lo + hits.length - 1) % hits.length;
	}

	function painter(limit) {
		const marks = window.CSS?.highlights;
		const native = marks && window.Highlight;
		let fallback;
		function clear() {
			if (native) {
				marks.delete('tk-hits');
				marks.delete('tk-hit');
			} else if (fallback) {
				const selection = window.getSelection();
				if (selection.rangeCount && selection.getRangeAt(0) === fallback) {
					selection.removeAllRanges();
				}
				fallback = null;
			}
		}
		function paint(state, range) {
			if (!native) {
				const selection = window.getSelection();
				selection.removeAllRanges();
				selection.addRange(range);
				fallback = range;
				return;
			}
			const { hits, index } = state;
			/* Bound layout work on long articles even for one-letter queries. */
			if (!marks.has('tk-hits') || index < state.begin || index >= state.end) {
				state.begin = Math.max(0, Math.min(hits.length - limit, index - (limit >> 1)));
				state.end = state.begin + limit;
				const group = new Highlight();
				for (let i = state.begin; i < Math.min(hits.length, state.end); i++) {
					group.add(toRange(hits[i]));
				}
				marks.set('tk-hits', group);
			}
			const current = new Highlight(range);
			current.priority = 1;
			marks.set('tk-hit', current);
		}
		return { clear, paint };
	}

	function createBar(prefix, close, step, duration) {
		const zh = /^(zh|cn)/i.test(document.documentElement.lang);
		const sneak = prefix.toLowerCase() === 's';
		const bar = document.createElement('div');
		bar.className = 'tk-find';
		bar.dataset.tokiwaFind = '';
		bar.setAttribute('role', 'search');
		const lead = document.createElement('span');
		lead.className = 'tk-find-prefix';
		lead.textContent = prefix;
		const input = document.createElement('input');
		input.spellcheck = false;
		input.autocomplete = 'off';
		input.placeholder = sneak ? (zh ? '两个字符或双拼首键' : 'Two characters or initials')
			: (zh ? '查找正文' : 'Find in article');
		input.setAttribute('aria-label', input.placeholder);
		const count = document.createElement('span');
		count.className = 'tk-find-count';
		count.setAttribute('role', 'status');
		bar.append(lead, input, count);

		function action(label, path, click) {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'tk-find-action';
			button.setAttribute('aria-label', label);
			button.title = label;
			button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" ' +
				'stroke="currentColor" stroke-width="1.6" stroke-linecap="round" ' +
				'stroke-linejoin="round"><path d="' + path + '"/></svg>';
			button.onmousedown = event => event.preventDefault();
			button.onclick = click;
			bar.append(button);
		}
		if (!sneak) {
			action(zh ? '上一个' : 'Previous', 'M3 10l5-5 5 5', () => step(-1));
			action(zh ? '下一个' : 'Next', 'M3 6l5 5 5-5', () => step(1));
		}
		action(zh ? '取消' : 'Cancel', 'M4 4l8 8M12 4l-8 8', close);
		document.body.append(bar);
		input.focus({ preventScroll: true });
		if (bar.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
			window.tokiwaFrames.animate(bar, [
				{ opacity: 0, transform: 'translate(-50%, -7px)' },
				{ opacity: 1, transform: 'translate(-50%, 0)' }
			], { duration, easing: 'ease-out' });
		}
		return { bar, input, count };
	}

	function controller(article, config, stop, sync) {
		const clock = window.tokiwaFrames;
		const page = document.scrollingElement;
		const marker = painter(config.paintLimit);
		let rows, includeClosed, mapping, pages, pending, active, saved, sneak, editing;

		function invalidate() {
			observer.disconnect();
			rows = null;
			marker.clear();
			if (active?.site) {
				/* Deferred syntax highlighting replaces text nodes after the initial jump. */
				const state = active;
				clock.request(() => {
					if (active !== state || rows) { return; }
					if (refresh(state)) { marker.paint(state, toRange(state.hits[state.index])); }
				});
				return;
			}
			active = null;
			if (editing) { schedule(); }
		}

		function read(site = false) {
			if (!rows || includeClosed !== site) {
				observer.disconnect();
				includeClosed = site;
				rows = indexText(article, site);
				observer.observe(article, {
					subtree: true, childList: true, characterData: true,
					attributeFilter: site ? undefined : ['open']
				});
			}
			return rows;
		}

		function loadKeys() {
			if (mapping) { return mapping; }
			mapping = fetch(article.dataset.cjkSrc).then(response => {
				if (!response.ok) { throw new Error(response.status); }
				return response.json();
			}).then(data => { pages = data.pages; }).catch(() => {
				/* Offline or stale assets: literal pairs still work. Retry on next s. */
				mapping = null;
			});
			return mapping;
		}

		function reveal(state, commit) {
			const range = toRange(state.hits[state.index]);
			if (state.site) {
				let child = range.startContainer.parentElement;
				while (child && child !== article) {
					const parent = child.parentElement;
					if (parent?.tagName === 'DETAILS' && child.tagName !== 'SUMMARY') {
						parent.open = true;
					}
					child = parent;
				}
			}
			const box = range.getBoundingClientRect();
			const pre = range.startContainer.parentElement.closest('pre');
			const area = pre?.getBoundingClientRect();
			marker.paint(state, range);
			clock.stopScroll(page);
			if (box.top < config.margin || box.bottom > innerHeight - 36) {
				const offset = box.top - Math.max(config.margin, innerHeight * .38);
				const top = Math.min(page.scrollHeight - page.clientHeight, page.scrollTop + offset);
				clock.scroll(page, Math.max(0, top));
			}
			if (area && (box.left < area.left || box.right > area.right)) {
				if (editing && !editing.offsets.has(pre)) {
					editing.offsets.set(pre, pre.scrollLeft);
				}
				pre.scrollLeft += box.left - area.left - 30;
			}
			if (commit) { sync(range.startContainer); }
			if (editing) {
				editing.count.removeAttribute('data-empty');
				editing.count.textContent = (state.index + 1) + ' / ' + state.hits.length;
			}
		}

		function locate(query, motion, dir, line) {
			const hits = matches(read(), query, motion, pages);
			if (!hits.length) { return null; }
			return { query, motion, dir, hits, index: firstIndex(hits, line, dir), rows };
		}

		function refresh(state) {
			if (rows && state.rows === rows) { return true; }
			const hits = matches(read(true), state.query, false, null, true);
			if (!hits.length) { return false; }
			Object.assign(state, { hits, rows, index: Math.min(state.index, hits.length - 1) });
			return true;
		}

		function jump(query) {
			if (editing || !query) { return false; }
			const state = { query, site: true, dir: 1, index: 0 };
			if (!refresh(state)) { return false; }
			stop();
			marker.clear();
			sneak = null;
			active = saved = state;
			reveal(state, true);
			return true;
		}

		function move(state, dir) {
			if (!state) { return; }
			stop();
			if (state.site && !refresh(state)) { return; }
			if (state.rows !== rows) {
				const line = window.scrollY + (dir > 0 ? 0 : innerHeight);
				const next = locate(state.query, state.motion, dir, line);
				if (!next) { return; }
				Object.assign(state, next, { dir: state.dir });
			} else {
				const total = state.hits.length;
				state.index = (state.index + dir + total) % total;
			}
			if (active !== state) { marker.clear(); }
			active = state;
			reveal(state, !editing);
		}

		function resetPreview(session) {
			clock.stopScroll(page);
			page.scrollTop = session.top;
			for (const [pre, left] of session.offsets) { pre.scrollLeft = left; }
		}

		function finish(commit) {
			const session = editing;
			if (!session) { return; }
			clock.cancel(pending);
			editing = pending = null;
			session.bar.remove();
			document.removeEventListener('pointerdown', outside, true);
			if (commit && active) {
				if (session.motion) { sneak = active; }
				else { saved = active; }
				sync(toRange(active.hits[active.index]).startContainer);
			} else {
				resetPreview(session);
				marker.clear();
				active = null;
			}
			if (session.focus?.isConnected) { session.focus.focus({ preventScroll: true }); }
			document.dispatchEvent(new Event('tokiwa:find-end'));
		}

		function outside(event) {
			if (!editing.bar.contains(event.target)) { finish(false); }
		}

		function update() {
			pending = null;
			if (!editing || editing.composing) { return; }
			const { input, count, motion, dir, line } = editing;
			const query = input.value;
			if (motion && Array.from(query).length < 2) {
				count.textContent = query ? '1 / 2' : '';
				count.removeAttribute('data-empty');
				return;
			}
			if (active?.query === query) { return; }
			marker.clear();
			active = locate(query, motion, dir, line);
			if (active) {
				reveal(active, false);
				if (motion) { finish(true); }
				return;
			}
			resetPreview(editing);
			count.toggleAttribute('data-empty', !!query);
			count.textContent = query ? '0 / 0' : '';
			if (motion) { input.select(); }
		}

		function schedule() {
			const session = editing;
			if (!session || session.composing) { return; }
			if (session.motion) {
				const pair = Array.from(session.input.value);
				if (pair.length >= 2) {
					session.input.value = pair.slice(0, 2).join('');
					if (!pages && mapping) {
						session.count.textContent = '…';
						mapping.then(() => { if (editing === session) { update(); } });
						return;
					}
				}
				update();
			} else if (!pending) {
				pending = clock.request(update);
			}
		}

		function step(direction) {
			if (pending) { clock.cancel(pending); update(); }
			if (editing) { move(active, direction); }
		}

		function keydown(event) {
			if (!editing || editing.composing || event.isComposing || event.keyCode === 229) {
				return;
			}
			const { input, motion, dir } = editing;
			if (event.key === 'Escape') {
				finish(false);
			} else if (event.key === 'Enter' && event.target === input) {
				if (!motion) {
					if (!input.value && saved) { input.value = saved.query; }
					clock.cancel(pending);
					update();
					if (event.shiftKey) { step(-dir); }
					finish(true);
				}
			} else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
				step(event.key === 'ArrowUp' ? -1 : 1);
			} else if (event.key === 'Tab') {
				const items = [...editing.bar.querySelectorAll('input,button')];
				const n = items.indexOf(event.target) + (event.shiftKey ? -1 : 1);
				items[(n + items.length) % items.length].focus();
			} else { return; }
			event.preventDefault();
		}

		function open(key) {
			stop();
			clock.stopScroll(page);
			marker.clear();
			active = sneak = null;
			const motion = key.toLowerCase() === 's';
			const dir = key === 'S' || key === '?' ? -1 : 1;
			const focus = document.activeElement;
			const top = page.scrollTop;
			const line = top + (dir > 0 ? 0 : innerHeight);
			if (motion) { loadKeys(); }
			const controls = createBar(key, () => finish(false), step, config.duration);
			editing = { ...controls, focus, top, line, motion, dir, offsets: new Map() };
			const { bar, input } = editing;
			bar.addEventListener('keydown', keydown);
			input.addEventListener('input', schedule);
			input.oncompositionstart = () => { editing.composing = true; };
			input.oncompositionend = () => {
				if (editing?.input === input) { editing.composing = false; schedule(); }
			};
			document.addEventListener('pointerdown', outside, true);
		}

		function handle(event) {
			if (editing) { return false; }
			const key = event.key;
			if (key === '/' || key === '?' || key === 's' || key === 'S') {
				if (!event.repeat) { open(key); }
				return true;
			}
			if ((key === 'n' || key === 'N') && saved) {
				sneak = null;
				move(saved, key === 'n' ? saved.dir : -saved.dir);
				return true;
			}
			if (sneak && (event.code === 'Semicolon' || event.code === 'Comma')) {
				move(sneak, event.code === 'Comma' ? -sneak.dir : sneak.dir);
				return true;
			}
			if (key === 'Escape' && (active || sneak)) {
				active = sneak = null;
				marker.clear();
				clock.stopScroll(page);
				return true;
			}
			if (key !== 'Shift') { sneak = null; }
			if (active && /^[jkdugozhG]$/.test(key)) { clock.stopScroll(page); }
			return false;
		}

		const observer = new MutationObserver(invalidate);
		window.addEventListener('pagehide', () => finish(false));
		return { handle, jump };
	}

	function main(options = {}) {
		const article = document.querySelector('article .c-rich-text');
		if (!article) { return; }
		window.tokiwaFind = {
			start(stop, sync) {
				Object.assign(this, controller(article, { ...defaults, ...options }, stop, sync));
				const follow = () => {
					const prefix = '#tk-find=';
					if (!location.hash.startsWith(prefix)) { return; }
					let query;
					try { query = decodeURIComponent(location.hash.slice(prefix.length)); }
					catch { return; }
					this.jump(query.trim());
				};
				window.addEventListener('hashchange', follow);
				document.addEventListener('DOMContentLoaded', follow, { once: true });
			}
		};
	}

	main();
})();
