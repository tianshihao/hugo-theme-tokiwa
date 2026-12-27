/*
 * NAME
 *   Tokiwa image focus
 * DESCRIPTION
 *   Inspect article images in a native modal while preserving the reading position.
 * USAGE
 *   Load after frame-clock.js. Call tokiwaImages.open(item) on an image selection.
 */
(function () {
	// ------------------------------------------------------------------------
	const defaults = { duration: 160, maxZoom: 8, wheel: .002 };
	const blocked = 'a, button, summary, [role="button"], [usemap], [contenteditable]';
	// ------------------------------------------------------------------------

	function viewport(stage, image, button, config, labels, clock) {
		let width, height, fit, scale, drag, centerX, centerY;
		let x = 0, y = 0;

		function draw() {
			const bound = (p, size) => Math.max(-size, Math.min(size, p));
			x = bound(x, Math.max(0, (image.naturalWidth * scale - width) / 2));
			y = bound(y, Math.max(0, (image.naturalHeight * scale - height) / 2));
			image.style.transform = 'translate(-50%, -50%) translate(' + x + 'px,' + y +
				'px) scale(' + scale + ')';
			image.classList.toggle('can-pan', scale > fit);
			const text = scale > fit ? labels.reset : '1:1';
			if (button.textContent !== text) {
				button.textContent = text;
				button.title = scale > fit ? labels.reset : labels.actual;
				button.setAttribute('aria-label', button.title);
			}
			button.disabled = scale === 1 && fit === 1;
		}

		function reset() {
			if (!image.naturalWidth) { return; }
			const rect = stage.getBoundingClientRect();
			width = rect.width;
			height = rect.height;
			if (!width || !height) { return; }
			centerX = rect.left + width / 2;
			centerY = rect.top + height / 2;
			fit = Math.min(1, width / image.naturalWidth, height / image.naturalHeight);
			clock.cancel(draw);
			x = y = 0;
			scale = fit;
			draw();
			image.hidden = false;
		}

		/* Keep the same image pixel under the pointer while changing scale. */
		function zoom(next, px = 0, py = 0) {
			if (!fit) { return; }
			next = Math.min(config.maxZoom, Math.max(fit, next));
			x = px + (x - px) * next / scale;
			y = py + (y - py) * next / scale;
			scale = next;
			clock.request(draw);
		}

		button.onclick = () => zoom(scale > fit ? fit : 1);
		stage.onwheel = event => {
			if (event.ctrlKey || event.metaKey || event.altKey || !fit) { return; }
			event.preventDefault();
			const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
			const factor = Math.exp(-event.deltaY * unit * config.wheel);
			zoom(scale * factor, event.clientX - centerX, event.clientY - centerY);
		};
		image.ondblclick = reset;
		image.onpointerdown = event => {
			if (!event.isPrimary || event.button !== 0 || !(scale > fit)) { return; }
			drag = { x: event.clientX - x, y: event.clientY - y, id: event.pointerId };
			image.setPointerCapture(event.pointerId);
			image.classList.add('dragging');
		};
		image.onpointermove = event => {
			if (!drag || drag.id !== event.pointerId) { return; }
			x = event.clientX - drag.x;
			y = event.clientY - drag.y;
			clock.request(draw);
		};
		image.onlostpointercapture = () => {
			drag = null;
			image.classList.remove('dragging');
		};
		const observer = new ResizeObserver(reset);
		observer.observe(stage);
		return {
			reset,
			key(event) {
				if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) { return; }
				if (event.repeat && (event.key === 'Enter' || event.key === ' ')) {
					event.preventDefault();
					return;
				}
				switch (event.key) {
					case '+': case '=': zoom(scale * 1.25); break;
					case '-': zoom(scale / 1.25); break;
					case '1': zoom(1); break;
					case '0': reset(); break;
					case 'ArrowLeft': x += 60; break;
					case 'ArrowRight': x -= 60; break;
					case 'ArrowUp': y += 60; break;
					case 'ArrowDown': y -= 60; break;
					default: return;
				}
				if (fit && event.key.startsWith('Arrow')) { clock.request(draw); }
				event.preventDefault();
			},
			stop() {
				observer.disconnect();
				clock.cancel(draw);
			}
		};
	}

	function inspect(source, config, labels, clock) {
		const dialog = document.createElement('dialog');
		dialog.className = 'image-focus';
		dialog.setAttribute('aria-label', labels.view);
		const controls = document.createElement('div');
		function action(label, title) {
			const button = document.createElement('button');
			button.type = 'button';
			button.textContent = label;
			button.title = title;
			button.setAttribute('aria-label', title);
			controls.append(button);
			return button;
		}
		const size = action('1:1', labels.actual);
		size.disabled = true;
		const close = action('×', labels.close);
		close.autofocus = true;
		const stage = document.createElement('div');
		stage.className = 'image-stage';
		const image = new Image();
		image.decoding = 'async';
		image.alt = source.alt;
		image.draggable = false;
		image.hidden = true;
		const caption = document.createElement('p');
		caption.textContent = source.closest('figure')?.querySelector('figcaption')?.textContent ||
			source.alt || source.title;
		stage.append(image);
		dialog.append(controls, stage, caption);
		document.body.append(dialog);

		const previous = document.activeElement;
		const view = viewport(stage, image, size, config, labels, clock);
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		let motion, closing = false;
		function fade(from, to) {
			if (!dialog.animate || reduced.matches || document.hidden) { return; }
			return clock.animate(dialog, [{ opacity: from }, { opacity: to }], {
				duration: config.duration, easing: 'ease-out'
			});
		}
		function dismiss() {
			if (closing) { return; }
			closing = true;
			const opacity = motion ? getComputedStyle(dialog).opacity : 1;
			motion?.cancel();
			motion = fade(opacity, 0);
			if (!motion) { dialog.close(); return; }
			motion.onfinish = () => dialog.close();
		}
		dialog.oncancel = event => {
			event.preventDefault();
			dismiss();
		};
		dialog.onkeydown = view.key;
		close.onclick = dismiss;
		stage.onclick = event => { if (event.target === stage) { dismiss(); } };
		dialog.onclose = () => {
			image.onload = image.onerror = null;
			view.stop();
			dialog.remove();
			const target = previous?.isConnected ? previous : source;
			target.focus({ preventScroll: true });
		};
		image.onload = view.reset;
		image.onerror = () => {
			if (source.currentSrc && image.src !== source.currentSrc) {
				image.src = source.currentSrc;
			} else {
				caption.textContent = labels.error;
			}
		};
		/* Use the full source for Hugo's reduced variants. Respect the
		   browser-selected source of an authored srcset or HDR picture. */
		image.src = source.hasAttribute('data-image-original') && !source.closest('picture')
			? source.src : source.currentSrc || source.src;
		dialog.showModal();
		motion = fade(0, 1);
	}

	function main(options = {}) {
		const article = document.querySelector('article .c-rich-text');
		if (!article || !window.HTMLDialogElement?.prototype.showModal) { return; }
		const config = { ...defaults, ...options };
		const labels = /^(zh|cn)/i.test(document.documentElement.lang) ? {
			view: '查看大图', close: '关闭 (Esc)', actual: '原图大小', reset: '适应窗口',
			error: '图片加载失败'
		} : {
			view: 'View image', close: 'Close (Esc)', actual: 'Actual size', reset: 'Fit',
			error: 'Image could not be loaded'
		};
		function open(item) {
			if (!item || document.querySelector('dialog[open]')) { return false; }
			const source = item.matches('img') ? item : item.matches('figure, picture, p') &&
				item.querySelector('img[data-image-focus]');
			if (!source?.dataset?.imageFocus || !source.isConnected) { return false; }
			inspect(source, config, labels, window.tokiwaFrames);
			return true;
		}
		window.tokiwaImages = { open };
		article.querySelectorAll('img').forEach(image => {
			if (image.closest(blocked) || image.hasAttribute('role')) { return; }
			image.dataset.imageFocus = 'open';
			image.tabIndex = 0;
			image.setAttribute('role', 'button');
			image.setAttribute('aria-haspopup', 'dialog');
			if (!image.hasAttribute('aria-label') && !image.hasAttribute('aria-labelledby')) {
				const text = [labels.view, image.alt].filter(Boolean).join('　');
				image.setAttribute('aria-label', text);
			}
			image.addEventListener('click', event => {
				if (!event.defaultPrevented && !event.ctrlKey && !event.metaKey &&
					!event.altKey && !event.shiftKey && event.button === 0) { open(image); }
			});
			image.addEventListener('keydown', event => {
				if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) { return; }
				if (event.key !== 'Enter' && event.key !== ' ') { return; }
				event.preventDefault();
				event.stopPropagation();
				if (!event.repeat) { open(image); }
			});
		});
	}

	main();
})();
