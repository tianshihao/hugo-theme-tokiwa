/*
 * NAME
 *   Tokiwa frame clock
 * DESCRIPTION
 *   Pace keyboard movement and compositor animations against available display frames.
 * USAGE
 *   Load before the other theme scripts. Request a frame or call tokiwaFrames.animate().
 */
(function () {
	// ------------------------------------------------------------------------
	const defaults = {
		rates: [144, 120, 60, 50, 30],
		samples: 12,
		recovery: 3,
		tolerance: 1.04,
		gap: 150,
		slowFrame: 50,
		slowFrames: 3,
		scroll: 180
	};
	const curves = {
		zen: [300, 'cubic-bezier(.25,.65,.3,1)'],
		line: [300, 'cubic-bezier(0,.5,0,1)'],
		rail: [220, 'ease'],
		toc: [220, 'ease-out'],
		hover: [100, 'ease-out'],
		badge: [250, 'ease'],
		label: [160, 'ease'],
		sign: [220, 'cubic-bezier(.2,.75,.25,1)'],
		fold: [230, 'cubic-bezier(.2,.75,.25,1)']
	};
	// ------------------------------------------------------------------------

	/* Sample the original time curve once. CSS and Web Animations can then
	   run on the compositor without a per-frame main-thread seek or repaint. */
	function sample(rate, duration, easing) {
		const named = { ease: [.25, .1, .25, 1], 'ease-out': [0, 0, .58, 1] };
		const points = named[easing] || (easing.startsWith('cubic-bezier(') &&
			easing.slice(13, -1).split(',').map(Number));
		if (!points) { return easing; }
		const [x1, y1, x2, y2] = points;
		const cubic = (t, a, b) => t * (3 * (1 - t) * (a * (1 - t) + t * b) + t * t);
		const count = Math.max(1, Math.round(duration * rate / 1000));
		const stops = [];
		let start = 0;
		for (let i = 0; i <= count; i++) {
			let low = 0, high = 1;
			for (let j = 0; j < 14; j++) {
				const t = (low + high) * .5;
				if (cubic(t, x1, x2) < i / count) { low = t; }
				else { high = t; }
			}
			const y = i === 0 ? 0 : i === count ? 1 : +cubic(high, y1, y2).toFixed(5);
			const end = Math.min(100, +(100 * (i + .5) / count).toFixed(4));
			stops.push(y + ' ' + start + '% ' + end + '%');
			start = end;
		}
		return 'linear(' + stops.join(',') + ')';
	}

	function main(options = {}) {
		const config = { ...defaults, ...options };
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		const supportsStops = CSS.supports('animation-timing-function', 'linear(0, 1)');
		const cache = new Map();
		let hz = config.rates[0], period = 1000 / hz, limited = false;
		let last = null, tick = 0, until = 0, due = 0;
		let pending = new Set(), running = new Set();
		let count = 0, total = 0, worst = 0, good = 0, interval = period;
		let candidate = hz, slow = 0;

		function timing(duration, easing) {
			if (!limited || !easing) { return easing; }
			const key = Math.round(duration / period) + ':' + easing;
			if (!cache.has(key)) {
				if (cache.size >= 64) { cache.clear(); }
				cache.set(key, sample(hz, duration, easing));
			}
			return cache.get(key);
		}

		function select(rate) {
			/* At a matching refresh rate native easing is already correctly paced.
			   A faster source (e.g. 90 Hz targeting 60) needs discrete samples. */
			const cap = supportsStops && interval * (limited ? 1.04 : 1.08) < 1000 / rate;
			if (rate === hz && cap === limited) { return; }
			const update = limited || cap;
			hz = rate;
			period = 1000 / hz;
			limited = cap;
			due = 0;
			if (!update) { return; }
			cache.clear();
			const style = document.documentElement.style;
			for (const [key, [ms, curve]] of Object.entries(curves)) {
				style.setProperty('--motion-' + key, limited ? timing(ms, curve) : '');
			}
		}

		/* Discard one isolated stall per window. Sustained misses lower the
		   target promptly. Require multiple clean windows before raising it. */
		function observe(now) {
			/* A train of delayed frames must not disappear from the sample.
			   Visibility changes reset last, so a suspended tab starts clean. */
			const dt = last === null ? 0 : Math.min(config.gap, now - last);
			last = now;
			slow = dt > config.slowFrame ? slow + 1 : 0;
			if (dt <= 0) { return; }
			if (slow >= config.slowFrames) {
				count = total = worst = good = 0;
				interval = dt;
				select(config.rates[config.rates.length - 1]);
				return;
			}
			total += dt;
			worst = Math.max(worst, dt);
			if (++count < config.samples) { return; }
			interval = (total - worst) / (count - 1);
			count = total = worst = 0;
			const rate = config.rates.find(r => interval * r <= 1000 * config.tolerance) || 30;
			candidate = good ? Math.min(candidate, rate) : rate;
			if (rate > hz && ++good < config.recovery) { return; }
			good = 0;
			select(candidate);
		}

		function wake() {
			if (!tick && !document.hidden) { tick = requestAnimationFrame(frame); }
		}

		function frame(now) {
			tick = 0;
			observe(now);
			/* Accumulate the deadline instead of rounding each delay to an
			   integer number of refreshes. Never emit a burst after a stall. */
			if (pending.size && now + Math.min(interval, period) * .45 >= due) {
				due = Math.max(now - period * .5, due || now) + period;
				const empty = running;
				running = pending;
				pending = empty;
				running.forEach(run => run(now));
				running.clear();
			}
			if (!pending.size) { due = 0; }
			if (pending.size || now < until) { wake(); }
			else { last = null; }
		}

		function request(callback) {
			pending.add(callback);
			wake();
			return callback;
		}

		function cancel(callback) {
			pending.delete(callback);
			running.delete(callback);
			if (tick && !pending.size && performance.now() >= until) {
				cancelAnimationFrame(tick);
				tick = due = 0;
				last = null;
			}
		}

		/* A 30 Hz target on a 40 Hz display alternates 25 and 50 ms gaps.
		   Allow two periods, but don't replay a suspended tab's entire delay. */
		function step(dt) {
			return Math.max(0, Math.min(dt, Math.max(40, 2 * period)));
		}

		function track(ms) {
			if (reduced.matches || document.hidden) { return; }
			until = Math.max(until, performance.now() + ms);
			wake();
		}

		function animate(node, keyframes, options) {
			track(options.duration);
			const easing = timing(options.duration, options.easing);
			if (easing !== options.easing) { options = { ...options, easing }; }
			return node.animate(keyframes, options);
		}

		const scrolls = new Map();
		function stopScroll(node) {
			cancel(scrolls.get(node));
			scrolls.delete(node);
		}

		function scroll(node, top) {
			stopScroll(node);
			const from = node.scrollTop, delta = top - from;
			if (Math.abs(delta) < .5) { return; }
			if (reduced.matches) { node.scrollTop = top; return; }
			const start = performance.now();
			function move(now) {
				const t = Math.min(1, Math.max(0, now - start) / config.scroll);
				node.scrollTop = from + delta * t * (2 - t);
				if (t < 1) { request(move); }
				else { scrolls.delete(node); }
			}
			scrolls.set(node, request(move));
		}

		function nearest(item) {
			const root = document.scrollingElement;
			const box = item.getBoundingClientRect();
			for (let node = item.parentElement; node; node = node.parentElement) {
				const page = node === root;
				if (node.scrollHeight <= node.clientHeight) {
					if (node.matches('header[data-home-rail]')) { return; }
					continue;
				}
				if (!page && !/auto|scroll/.test(getComputedStyle(node).overflowY)) { continue; }
				const start = page ? 0 : node.getBoundingClientRect().top + node.clientTop;
				const end = start + node.clientHeight;
				const above = box.top - start, below = box.bottom - end;
				const offset = above * below > 0
					? (Math.abs(above) < Math.abs(below) ? above : below) : 0;
				scroll(node, node.scrollTop + offset);
				return;
			}
		}

		function interrupt() {
			scrolls.forEach((_, node) => stopScroll(node));
		}

		function suspend() {
			interrupt();
			cancelAnimationFrame(tick);
			last = null;
			tick = until = due = count = total = worst = good = 0;
		}

		window.tokiwaFrames = {
			request, cancel, step, animate, nearest, scroll, stopScroll, get hz() { return hz; }
		};
		document.addEventListener('transitionrun', () => track(300), true);
		window.addEventListener('wheel', interrupt, { passive: true });
		window.addEventListener('pointerdown', interrupt, { passive: true });
		window.addEventListener('pagehide', suspend);
		document.addEventListener('visibilitychange', () => {
			if (document.hidden) { suspend(); }
			else if (pending.size) { wake(); }
		});
	}

	main();
})();
