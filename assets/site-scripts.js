/*
 * NAME
 *   Tokiwa site interactions
 * DESCRIPTION
 *   Size lists and articles, restore navigation state and handle keyboard input.
 * USAGE
 *   Load after navigation-motion.js and the page markup.
 */
(function () {
	// ----------------------------------------------------------------------
	const defaults = { zenDuration: 340, idleTimeout: 750, objectScroll: 120 };
	// ----------------------------------------------------------------------

	const clock = window.tokiwaFrames;

	/* ---- shared label font ------------------------------------------------
	   One shared "label" font across the posts year label and the tags drop-cap
	   label. The label glyph should be exactly two lines of the shared list/title
	   text tall (2 × --list-line-height). We measure the label font's glyph
	   height-to-font-size ratio once, derive the font-size from it, and publish it
	   as --label-font-size so both pages use the same value. */
	var glyphRatios = new Map();
	var labelWidths = new Map();
	function resetLabelMetrics() {
		glyphRatios.clear();
		labelWidths.clear();
	}
	if (document.fonts) {
		document.fonts.ready.then(resetLabelMetrics);
		document.fonts.addEventListener('loadingdone', resetLabelMetrics);
		document.fonts.addEventListener('loadingerror', resetLabelMetrics);
	}

	function measureGlyphRatio() {
		var label = document.querySelector('[data-home-tag-name]') ||
		            document.querySelector('[data-home-archive-year]');
		if (!label) {
			return 1.42;
		}
		var family = getComputedStyle(label).fontFamily;
		if (glyphRatios.has(family)) { return glyphRatios.get(family); }
		var probe = document.createElement('span');
		probe.textContent = 'M';
		probe.setAttribute('aria-hidden', 'true');
		probe.style.cssText =
			'position:absolute;visibility:hidden;pointer-events:none;white-space:nowrap;' +
			'font-family:' + family + ';' +
			'font-size:100px;line-height:1;';
		document.body.appendChild(probe);
		var range = document.createRange();
		range.selectNodeContents(probe);
		var ratio = range.getBoundingClientRect().height / 100;
		document.body.removeChild(probe);
		if (ratio) { glyphRatios.set(family, ratio); }
		return ratio || 1.42;
	}

	function syncLabelFontSize() {
		var root = document.documentElement;
		var listLh = parseFloat(getComputedStyle(root).getPropertyValue('--list-line-height')) || 26;
		var size = (2 * listLh / measureGlyphRatio()).toFixed(1) + 'px';
		if (root.style.getPropertyValue('--label-font-size') !== size) {
			root.style.setProperty('--label-font-size', size);
		}
	}

	/* ---- taxonomy card design constants ----------------------------------
	   Shared design values for the taxonomy cards. The content↔divider centering
	   (align()) and the vim highlight (taxMeasureBounds()) must agree on these,
	   so they live here as a single source of truth — never redefine them inline. */
	var TAXONOMY_DESIGN = {
		GAP: 13, /* content → divider gap; what centers content between dividers */
		PAD: 2   /* vim highlight breathing room beyond the content's own GAP */
	};

	/* The shell's direct children only translate horizontally. Subtract the
	   current translation, including a partially reversed transition. Removing
	   html.zen to measure would itself start another transition. */
	function untransformedBounds(element) {
		var rect = element.getBoundingClientRect();
		var transform = getComputedStyle(element).transform;
		var dx = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
		return { left: rect.left - dx, width: rect.width, right: rect.right - dx };
	}

	/* ---- home & posts one-screen pagination ------------------------------
	   Home, posts and taxonomy term pages fit their list to a single screen:
	   buildPagesByHeight() groups items into pages by available height,
	   buildNumberButtons() rebuilds the pager, applyPostsHeightLimit() caps the
	   list's height, and pinBottomRails() freezes the aside + footer to the
	   viewport bottom. Exposed as oneScreenPage.boot() / .teardown() so the nav
	   live-preview can re-boot it after swapping in a new main + footer. */
	var oneScreenPage = (function () {
		/* Summary gaps in rem. Keep the original 2rem on a short last page. */
		var summaryGap = { min: 1.25, normal: 2, max: 2.5 };
		var railClearance = 12;
		var desktopMedia = window.matchMedia('(min-width: 768px)');
		var measurements = new WeakMap();
		var fontRevision = 0;
		var layout = null;
		var slotsKey = '';
		var shown = null;

		/* Recapture both the list and the pager after a pane swap. */
		var main, homeHeader, homeAside, homeFooter, postsContainer;
		var items = [];
		var pagerHr, pagerUl, firstAnchor, prevAnchor, nextAnchor, lastAnchor;
		var pagesHost, pageStatus;
		var pages = [], currentPage = 0, rafId = 0;
		var anchorItem = null;
		var maxSlots = 0;
		var active = false;

		function capture() {
			main = document.querySelector('[data-home-main]');
			homeHeader = document.querySelector('header[data-home-rail]');
			homeAside = document.querySelector('[data-home-aside]');
			homeFooter = document.querySelector('[data-home-footer]');
			postsContainer = document.querySelector('[data-home-posts-container]');
			if (!postsContainer) { return false; }
			items = Array.from(postsContainer.querySelectorAll('[data-home-post-item]'));
			pagerHr = document.querySelector('[data-home-pager-hr]');
			pagerUl = document.querySelector('[data-home-pager]');
			firstAnchor = pagerUl ? pagerUl.querySelector('[data-home-first]') : null;
			prevAnchor = pagerUl ? pagerUl.querySelector('[data-home-prev]') : null;
			nextAnchor = pagerUl ? pagerUl.querySelector('[data-home-next]') : null;
			lastAnchor = pagerUl ? pagerUl.querySelector('[data-home-last]') : null;
			pagesHost = pagerUl ? pagerUl.querySelector('[data-home-pages]') : null;
			pageStatus = pagerUl ? pagerUl.querySelector('[data-home-page-status]') : null;
			active = !!(main && postsContainer && items.length && pagerUl && pagesHost &&
				homeAside && homeFooter && homeHeader && firstAnchor && prevAnchor &&
				nextAnchor && lastAnchor);
			return active;
		}

		/* Release the shared shell before activating another pane. */
		function teardown() {
			if (!active) { return; }
			active = false;
			if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
			pages = [];
			anchorItem = null;
			clearLayout();
			/* Retain the visible range on a detached list, so a later visit
			   never lays out every article just to display one page. */
			layout.shown = shown;
			layout.pager = pagesHost;
			layout.slots = slotsKey;
			layout = null;
			shown = null;
		}

		function showPager(shouldShow) {
			pagerUl.classList.toggle('hidden', !shouldShow);
			if (pagerHr) {
				pagerHr.classList.toggle('hidden', !shouldShow);
			}
		}

		function getTargetBottomGap() {
			var raw = getComputedStyle(document.documentElement).getPropertyValue('--aside-gap');
			var v = parseInt(raw, 10);
			return Number.isNaN(v) ? 34 : v;
		}

		function clearFixedRails() {
			[homeAside, homeFooter].forEach(function (element) {
				element.style.position = '';
				element.style.left = '';
				element.style.width = '';
				element.style.bottom = '';
				element.style.zIndex = '';
			});
		}

		function clearLayout() {
			clearFixedRails();
			main.style.removeProperty('--home-main-room');
			main.style.paddingBottom = '';
			main.style.overflowY = '';
			postsContainer.style.removeProperty('--home-row-gap');
			postsContainer.style.maxHeight = '';
			postsContainer.style.overflow = '';
		}

		function pinBottomRail(element, bounds, gap) {
			element.style.position = 'fixed';
			element.style.left = bounds.left + 'px';
			element.style.width = bounds.width + 'px';
			/* Override the sticky aside's bottom:auto on one-screen pages. */
			element.style.setProperty('bottom', gap + 'px', 'important');
			element.style.zIndex = '20';
		}

		function pinBottomRails(gap) {
			/* clearLayout() has already returned both elements to normal flow. */
			var aside = untransformedBounds(homeAside);
			var footer = untransformedBounds(homeFooter);
			pinBottomRail(homeAside, aside, gap);
			pinBottomRail(homeFooter, footer, gap);
		}

		function applyPostsHeightLimit() {
			/* A term heading or introduction uses part of the main column. */
			main.scrollTop = 0;
			var bottom = homeFooter.getBoundingClientRect().top - railClearance;
			var mainRoom = Math.max(0, bottom - main.getBoundingClientRect().top);
			var available = Math.floor(bottom - postsContainer.getBoundingClientRect().top);
			main.style.setProperty('--home-main-room', mainRoom + 'px');
			main.style.paddingBottom = '0';
			/* If even the heading consumes the pane, let main scroll as a
			   whole instead of nesting a near-zero-height list inside it. */
			if (available < 48) {
				main.style.overflowY = 'auto';
				postsContainer.style.maxHeight = '';
				postsContainer.style.overflow = '';
				return 0;
			}
			postsContainer.style.maxHeight = available + 'px';
			postsContainer.style.overflow = 'hidden';
			return available;
		}

		function setDisabled(anchor, disabled) {
			if (anchor.getAttribute('aria-disabled') === String(disabled)) { return; }
			anchor.parentElement.classList.toggle('disabled', disabled);
			anchor.setAttribute('aria-disabled', String(disabled));
			anchor.tabIndex = disabled ? -1 : 0;
		}

		/* the maximum number of page-number slots (including ellipsis) the
		   pager can show at once, derived from the actual width — the count
		   adapts to the viewport instead of being hardcoded. The pager grid
		   reserves 4 × 2rem for the arrows and 4 × 0.5rem column gaps; each
		   slot is a page number (up to 2 digits) plus the 1.25rem gap between
		   numbers. Bounded to a sane range: never below 5 (so the classic
		   1 … cur … last layout always fits) and never above 9. */
		function computeMaxSlots() {
			var pager = pagerUl;
			if (!pager) {
				return 7;
			}
			var pr = pager.getBoundingClientRect();
			var fixed = 4 * 32 + 4 * 8;      /* 4 × 2rem + 4 × 0.5rem column gaps */
			var available = Math.max(0, pr.width - fixed);
			var slotGap = 20;                /* the [data-home-pages] gap, 1.25rem */
			var twoDigit = 20;               /* a 2-digit serif page number */
			var n = Math.floor((available + slotGap) / (twoDigit + slotGap));
			return Math.max(5, Math.min(n, 9));
		}

		/* Retain both ends and the current page. At a boundary use the
		   extra slot for a number rather than a second ellipsis. */
		function pageSlots(total, current) {
			var slots = [1];
			if (total === 1) { return slots; }
			var lo = 2;
			var hi = total - 1;
			if (total > maxSlots) {
				var middle = maxSlots - 4;
				lo = current - Math.floor(middle / 2);
				hi = lo + middle - 1;
				if (lo <= 3) {
					lo = 2;
					hi = maxSlots - 2;
				} else if (hi >= total - 2) {
					hi = total - 1;
					lo = total - maxSlots + 3;
				}
			}
			if (lo > 2) { slots.push(null); }
			for (var p = lo; p <= hi; p++) { slots.push(p); }
			if (hi < total - 1) { slots.push(null); }
			slots.push(total);
			return slots;
		}

		function buildNumberButtons() {
			var slots = pageSlots(pages.length, currentPage + 1);
			var key = pages.length + ':' + slots.join();
			if (key === slotsKey) {
				var old = pagesHost.querySelector('[aria-current="page"]');
				var selector = '[data-home-page-index="' + currentPage + '"]';
				var next = pagesHost.querySelector(selector);
				if (old === next) { return; }
				if (old) {
					old.removeAttribute('aria-current');
					old.parentElement.classList.remove('active');
				}
				next.setAttribute('aria-current', 'page');
				next.parentElement.classList.add('active');
				return;
			}
			slotsKey = key;
			var nodes = document.createDocumentFragment();
			slots.forEach(function (slot) {
				var li = document.createElement('li');
				li.className = 'page-item';
				nodes.appendChild(li);
				if (slot === null) {
					li.classList.add('disabled');
					li.setAttribute('aria-hidden', 'true');
					li.textContent = '...';
					return;
				}

				var link = document.createElement('a');
				link.className = 'page-link';
				link.href = '#';
				link.textContent = String(slot);
				link.setAttribute('data-home-page-index', String(slot - 1));
				link.setAttribute('aria-label', 'Page ' + slot + ' of ' + pages.length);
				if (slot === currentPage + 1) {
					li.classList.add('active');
					link.setAttribute('aria-current', 'page');
				}
				li.appendChild(link);
			});
			pagesHost.replaceChildren(nodes);
		}

		function updatePagerUi() {
			var focused = document.activeElement;
			var wasNumber = pagesHost.contains(focused);
			setDisabled(firstAnchor, currentPage <= 0 || !pages.length);
			setDisabled(prevAnchor, currentPage <= 0 || !pages.length);
			setDisabled(nextAnchor, currentPage >= pages.length - 1);
			setDisabled(lastAnchor, currentPage >= pages.length - 1);
			if (!pages.length) {
				slotsKey = '';
				pagesHost.replaceChildren();
				return;
			}

			buildNumberButtons();
			if (pageStatus) {
				var status = 'Page ' + (currentPage + 1) + ' of ' + pages.length;
				if (pageStatus.textContent !== status) { pageStatus.textContent = status; }
			}
			/* Retain keyboard focus if the visible number range changed or
			   an arrow became disabled. */
			if (wasNumber || (pagerUl.contains(focused) && focused.tabIndex < 0)) {
				var current = pagesHost.querySelector('[aria-current="page"]');
				if (current) { current.focus({ preventScroll: true }); }
			}
		}

		function showItem(index, start) {
			var item = items[index];
			item.classList.remove('home-fit-hidden');
			if (!layout.archive) { return; }
			var row = layout.archive[index];
			var show = index === start || row.startsYear;
			if (row.leading === show) { return; }
			row.leading = show;
			var text = show ? row.year : '';
			if (row.label.textContent !== text) { row.label.textContent = text; }
			row.divider.style.display = show ? 'block' : 'none';
		}

		/* A pane can be detached and revisited. Its measured rows belong to
		   that exact container. Pangu can adjust text asynchronously, while
		   the year label edits below are internal and need no further pass. */
		function captureLayout() {
			var cached = measurements.get(postsContainer);
			if (!cached) {
				cached = {};
				measurements.set(postsContainer, cached);
				var observer = new MutationObserver(function (changes) {
					var contentChanged = changes.some(function (change) {
						var el = change.target;
						if (el.nodeType === 3) { el = el.parentElement; }
						return !el || !el.hasAttribute('data-home-archive-year');
					});
					if (!contentChanged) { return; }
					cached.key = null;
					cached.changed = true;
					if (active && cached === layout) { scheduleRebuild(); }
				});
				observer.observe(postsContainer, {
					characterData: true, childList: true, subtree: true
				});
			}
			layout = cached;
			layout.changed = false;
			shown = cached.shown || null;
			slotsKey = cached.pager === pagesHost ? cached.slots : '';
		}

		function archiveRow(item, index) {
			var year = item.getAttribute('data-home-post-year');
			var label = item.querySelector('[data-home-archive-year]');
			label.style.minWidth = '';
			return {
				year: year, label: label,
				startsYear: !index || year !== items[index - 1].getAttribute('data-home-post-year'),
				divider: item.querySelector('[data-home-archive-divider]'),
				date: item.querySelector('[data-home-archive-date]'),
				desc: item.querySelector('[data-home-post-desc]')
			};
		}

		/* Measure shared column widths before reading description insets. */
		function syncDescriptionRows() {
			var rows = layout.archive;
			var style = getComputedStyle(rows[0].label);
			var yearWidth = parseFloat(style.minWidth) || 0;
			var yearPad = parseFloat(style.paddingRight) || 0;
			var dateWidth = 0;
			var range = document.createRange();
			rows.forEach(function (row) {
				if (row.startsYear) {
					range.selectNodeContents(row.label);
					yearWidth = Math.max(yearWidth, range.getBoundingClientRect().width + yearPad);
				}
				dateWidth = Math.max(dateWidth, row.date.getBoundingClientRect().width);
			});
			rows.forEach(function (row) {
				row.label.style.minWidth = yearWidth + 'px';
				if (!row.desc) { return; }
				var spans = row.desc.parentElement.querySelectorAll('span');
				if (spans.length < 2) { return; }
				spans[0].style.minWidth = spans[0].style.width = yearWidth + 'px';
				spans[1].style.minWidth = spans[1].style.width = dateWidth + 'px';
			});

			var divider = rows[0].divider;
			range.selectNodeContents(items[0].querySelector('a[data-home-archive-title]'));
			var gap = range.getBoundingClientRect().top - divider.getBoundingClientRect().bottom;
			gap -= parseFloat(getComputedStyle(divider).marginTop) || 0;
			rows.forEach(function (row) {
				if (!row.desc) { return; }
				range.selectNodeContents(row.desc);
				var glyphBottom = range.getBoundingClientRect().bottom;
				var inset = row.desc.getBoundingClientRect().bottom - glyphBottom;
				row.padding = Math.max(0, gap - Math.max(0, inset));
			});
			rows.forEach(function (row) {
				if (row.desc) { row.desc.parentElement.style.paddingBottom = row.padding + 'px'; }
			});
		}

		/* Differences between row bottoms include the divider's top margin.
		   Measure all possible page starters together, then all continuations.
		   The number of forced layout passes is independent of page count. */
		function archiveHeights() {
			var prev = postsContainer.getBoundingClientRect().top - postsContainer.scrollTop;
			return items.map(function (item) {
				var bottom = item.getBoundingClientRect().bottom;
				var height = bottom - prev;
				prev = bottom;
				return height;
			});
		}

		function measureRows(key) {
			if (layout.key === key) { return; }
			var archive = postsContainer.hasAttribute('data-home-archive');
			layout.archive = archive ? items.map(archiveRow) : null;
			items.forEach(function (_, i) { showItem(i, i); });
			shown = { start: 0, end: items.length };
			if (archive) {
				syncDescriptionRows();
				layout.first = archiveHeights();
				items.forEach(function (_, i) { showItem(i, 0); });
				layout.heights = archiveHeights();
			} else {
				layout.heights = items.map(function (item) {
					return item.getBoundingClientRect().height;
				});
			}
			layout.key = key;
			layout.available = null;
		}

		function syncListCursor() {
			if (window.tokiwaSyncListCursor) { window.tokiwaSyncListCursor(); }
		}

		function renderPage(index) {
			if (!active || !pages.length) { return; }
			currentPage = Math.max(0, Math.min(index, pages.length - 1));
			var page = pages[currentPage];
			if (shown !== page) {
				if (shown) {
					for (var i = shown.start; i < shown.end; i++) {
						if (i < page.start || i >= page.end) {
							items[i].classList.add('home-fit-hidden');
						}
					}
				}
				for (var j = page.start; j < page.end; j++) {
					showItem(j, page.start);
				}
				shown = page;
			}
			if (page.oversize) { postsContainer.scrollTop = 0; }
			if (page.gap !== undefined) {
				postsContainer.style.setProperty('--home-row-gap', page.gap + 'px');
			}
			if (!page.scrollMain) {
				postsContainer.style.overflowY = page.oversize ? 'auto' : 'hidden';
			}
			updatePagerUi();
			syncListCursor();
		}

		function turnPage(index) {
			if (index < 0 || index >= pages.length || index === currentPage) { return; }
			var direction = index > currentPage ? 1 : -1;
			anchorItem = items[pages[index].start];
			renderPage(index);
			if (window.tokiwaMotion) {
				window.tokiwaMotion.page(postsContainer, direction);
			}
		}

		/* Home and term summaries have no year markers. Their measured heights
		   are independent of page breaks, so a single read pass is sufficient.
		   Fit as many rows as possible at the minimum gap, then share spare
		   space between them without stretching a short final page. */
		function measureSummaries(available) {
			var rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
			var minGap = rem * summaryGap.min;
			var heights = layout.heights;
			var start = 0;
			while (start < items.length) {
				var end = start + 1;
				var used = heights[start];
				while (end < items.length) {
					var next = used + heights[end];
					if (next + minGap * (end - start) > available) { break; }
					used = next;
					end++;
				}
				var count = end - start - 1;
				var cap = rem * (end === items.length ? summaryGap.normal : summaryGap.max);
				var gap = count ? Math.min(cap, (available - used) / count) : 0;
				pages.push({
					start: start,
					end: end,
					/* Round down to keep accumulated subpixel gaps inside the limit. */
					gap: Math.floor(gap * 64) / 64,
					oversize: used > available
				});
				start = end;
			}
		}

		function measurePages(available) {
			/* Match the integer scrollHeight comparison, including its 4px
			   allowance. Every page starts with a year label and divider. */
			var start = 0;
			while (start < items.length) {
				var end = start + 1;
				var used = layout.first[start];
				while (end < items.length) {
					var next = used + layout.heights[end];
					if (Math.round(next) > available + 4) { break; }
					used = next;
					end++;
				}
				pages.push({ start: start, end: end, oversize: Math.round(used) > available + 4 });
				start = end;
			}
		}

		function buildPagesByHeight() {
			rafId = 0;
			if (!active) { return; }
			var cursor = postsContainer.querySelector('[data-home-post-item].vim-active');
			var anchor = cursor || anchorItem || items[0];
			if (layout.changed) {
				items = Array.from(postsContainer.querySelectorAll('[data-home-post-item]'));
				layout.changed = false;
			}
			if (!items.length) {
				pages = [];
				updatePagerUi();
				return;
			}
			clearLayout();
			showPager(desktopMedia.matches);
			var archive = postsContainer.hasAttribute('data-home-archive');
			if (archive) { syncLabelFontSize(); }
			if (!desktopMedia.matches) {
				pages = [];
				measureRows('stacked:' + fontRevision + ':' + window.innerWidth);
				items.forEach(function (_, i) { showItem(i, 0); });
				shown = { start: 0, end: items.length };
				updatePagerUi();
				syncListCursor();
				return;
			}

			pinBottomRails(getTargetBottomGap());
			maxSlots = computeMaxSlots();
			var available = applyPostsHeightLimit();
			var root = getComputedStyle(document.documentElement);
			var key = [postsContainer.getBoundingClientRect().width, root.fontSize,
				archive && root.getPropertyValue('--label-font-size'), fontRevision, items.length,
				available === 0].join(':');
			measureRows(key);
			if (layout.available !== available) {
				pages = [];
				if (!available) {
					pages.push({ start: 0, end: items.length, scrollMain: true });
				} else if (layout.archive) {
					measurePages(available);
				} else {
					measureSummaries(available);
				}
				layout.pages = pages;
				layout.available = available;
			} else {
				pages = layout.pages;
			}
			restorePage(currentPage, anchor);
		}

		function onPagerClick(event) {
			if (!active || event.currentTarget !== pagerUl) { return; }
			var link = event.target.closest('a');
			if (!link) { return; }
			event.preventDefault();
			if (link === firstAnchor) { turnPage(0); }
			else if (link === prevAnchor) { turnPage(currentPage - 1); }
			else if (link === nextAnchor) { turnPage(currentPage + 1); }
			else if (link === lastAnchor) { turnPage(pages.length - 1); }
			else if (link.hasAttribute('data-home-page-index')) {
				turnPage(Number(link.getAttribute('data-home-page-index')));
			}
		}

		function scheduleRebuild() {
			if (!active || rafId) { return; }
			rafId = window.requestAnimationFrame(buildPagesByHeight);
		}

		function fontsChanged() {
			fontRevision++;
			scheduleRebuild();
		}

		var wired = false;
		function boot() {
			if (active && postsContainer.isConnected && pagerUl.isConnected) { return; }
			if (!capture()) { return; }
			captureLayout();
			currentPage = 0;
			anchorItem = null;
			/* The same listener is registered once even on a reattached pane. */
			pagerUl.addEventListener('click', onPagerClick);
			if (!wired) {
				wired = true;
				window.addEventListener('resize', scheduleRebuild);
				if (document.fonts) {
					document.fonts.addEventListener('loadingdone', fontsChanged);
					document.fonts.addEventListener('loadingerror', fontsChanged);
				}
			}
			/* Restore synchronously. The markup already exists, so neither
			   DOMContentLoaded nor window.load needs to repeat this work. */
			buildPagesByHeight();
		}

		/* the current page index, so the vim return can save which page a list
		   was on and restore it later */
		function currentPageIndex() {
			return currentPage;
		}

		/* A resize or a font change can move the same article to a new page.
		   Only use the saved page number if the article is no longer present. */
		function restorePage(page, item) {
			var index = item ? items.indexOf(item) : -1;
			if (index >= 0) {
				page = pages.findIndex(function (range) { return index < range.end; });
			}
			renderPage(Number.isInteger(page) ? page : currentPage);
			if (pages.length) {
				anchorItem = index >= 0 ? item : items[pages[currentPage].start];
			}
		}

		return { boot: boot, teardown: teardown, currentPageIndex: currentPageIndex,
			restorePage: restorePage };
	})();

	/* ---- taxonomy cards: divider centering & long-tag fit ----------------
	   Taxonomy cards (tags waterfall + series/categories list): keep each card's
	   content vertically centered between its divider and the next card's divider
	   (uniform text→divider gap = GAP on both sides), and center a single line of
	   titles vertically on the big tag label.

	   The drop-cap tag is exactly two title lines tall and always starts at the
	   card's content top, so the visible text extent is:
	     - 1 line   → top = tag top,  bottom = tag bottom   (title centered on tag)
	     - 2 lines  → top = tag top,  bottom = tag bottom   (== 2nd title line)
	     - 3+ lines → top = tag top,  bottom = last line
	   In every case align() re-pads so text→own divider == text→next divider
	   == GAP, i.e. the content sits centered between the two dividers. Exposed as
	   taxonomyCards.boot() so the nav live-preview re-aligns the cards after
	   swapping in a new taxonomy main. */
	var taxonomyCards = (function () {
		/* The design gap (px) between the content's visible text and each of the
		   two dividers that bound it: the card's own divider above and the next
		   card's divider below. Aligning BOTH gaps to GAP is what centers the
		   content between the dividers. Column-end cards (no next divider) only
		   pin the top gap to GAP. Sourced from TAXONOMY_DESIGN (single source)
		   so the vim highlight in taxMeasureBounds always agrees. */
		var GAP = TAXONOMY_DESIGN.GAP;
		var wired = false;
		var frame = 0;
		var dimensions = new WeakMap();

		function readCard(pin) {
			var tag = pin.querySelector('[data-home-tag-name]');
			var titles = pin.querySelector('.tag-card-titles');
			var label = tag && tag.querySelector('.tag-label');
			var link = label && label.querySelector('a');
			var divider = pin.querySelector('[data-home-tag-divider]');
			var content = pin.querySelector('.tag-card-content');
			if (!tag || !titles || !link || !divider || !content) { return null; }
			if (!link.hasAttribute('data-full-text')) {
				link.dataset.fullText = link.textContent.trim();
			}
			var links = titles.querySelectorAll(':scope > a');
			return {
				pin, tag, titles, label, link, divider, content,
				first: links[0], last: links[links.length - 1], full: link.dataset.fullText
			};
		}

		function resetCard(card) {
			card.titles.style.display = '';
			card.titles.style.transform = '';
			card.content.style.paddingTop = '';
			card.content.style.paddingBottom = '';
			card.label.style.position = '';
			card.label.style.top = '';
		}

		/* Each batch uses one hidden host and one layout for all missing widths.
		   Store numbers only, so replacing a pane releases the previous nodes. */
		function measureNames(cards, names) {
			var host = document.createElement('div');
			host.setAttribute('aria-hidden', 'true');
			host.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;' +
				'contain:strict;white-space:nowrap;overflow:hidden;width:0;height:0;';
			var missing = [];
			cards.forEach(function (card) {
				names(card).forEach(function (text) {
					if (card.widths.has(text)) { return; }
					var probe = document.createElement('span');
					probe.style.position = 'absolute';
					probe.style.fontFamily = card.family;
					probe.style.fontSize = card.size;
					probe.textContent = text;
					host.appendChild(probe);
					card.widths.set(text, 0);
					missing.push({ widths: card.widths, text, probe });
				});
			});
			if (!missing.length) { return; }
			document.body.appendChild(host);
			missing.forEach(function (entry) {
				entry.widths.set(entry.text, entry.probe.getBoundingClientRect().width);
			});
			host.remove();
		}

		function readLabel(card) {
			var style = getComputedStyle(card.tag);
			var maxWidth = style.maxWidth;
			var available = maxWidth.endsWith('%')
				? card.content.clientWidth * (parseFloat(maxWidth) / 100)
				: parseFloat(maxWidth) || card.tag.clientWidth;
			card.available = available - (parseFloat(style.paddingRight) || 0) + 0.5;
			var font = getComputedStyle(card.link);
			card.family = font.fontFamily;
			card.size = font.fontSize;
			var key = card.size + ' ' + card.family;
			if (!labelWidths.has(key)) { labelWidths.set(key, new Map()); }
			card.widths = labelWidths.get(key);
		}

		function fitLongTags(cards) {
			cards.forEach(readLabel);
			measureNames(cards, function (card) { return ['...', card.full]; });
			var clipped = cards.filter(function (card) {
				card.limit = card.available - card.widths.get('...');
				return card.widths.get(card.full) > card.limit;
			});
			/* Measure only the prefixes needed for long labels. Array.from keeps
			   surrogate pairs together. Preserve the two-em floor and literal dots. */
			measureNames(clipped, function (card) {
				var chars = Array.from(card.full);
				card.prefixes = [card.full];
				while (chars.length > 1) {
					chars.pop();
					card.prefixes.push(chars.join(''));
				}
				return card.prefixes;
			});
			cards.forEach(function (card) {
				var text = card.full;
				if (card.prefixes) {
					var limit = Math.max(card.limit, 2 * parseFloat(card.size));
					var prefix = card.prefixes.find(function (prefix) {
						return card.widths.get(prefix) <= limit;
					});
					text = (prefix || '') + '...';
				}
				if (card.link.textContent !== text) { card.link.textContent = text; }
				card.tag.classList.toggle('is-truncated', !!card.prefixes);
			});
		}

		function readAlignment(card, range) {
			function textRect(el) {
				range.selectNodeContents(el);
				return range.getBoundingClientRect();
			}
			var box = card.pin.getBoundingClientRect();
			var padding = getComputedStyle(card.content);
			var top = parseFloat(padding.paddingTop) || 0;
			var bottom = parseFloat(padding.paddingBottom) || 0;
			var height = card.content.getBoundingClientRect().height - top - bottom;
			var divider = getComputedStyle(card.divider);
			var before = parseFloat(divider.marginTop) || 0;
			var after = parseFloat(divider.marginBottom) || 0;
			var origin = box.top + before + after + top;
			var tag = textRect(card.tag);
			var first = card.first ? textRect(card.first) : tag;
			var last = card.last ? textRect(card.last) : tag;
			card.left = box.left;
			card.margin = before;
			card.padTop = GAP - after - (Math.min(tag.top, first.top) - origin);
			card.padBottom = GAP - height + (Math.max(tag.bottom, last.bottom) - origin);
			if (card.first && card.titles.getBoundingClientRect().height < 35) {
				/* The two centers move together when padding is applied. */
				card.shift = (tag.top + tag.bottom - first.top - first.bottom) / 2 + 2;
			}
		}

		function align(cards, columns) {
			var range = document.createRange();
			cards.forEach(function (card) { readAlignment(card, range); });
			cards.forEach(function (card, i) {
				card.content.style.paddingTop = Math.max(0, card.padTop) + 'px';
				/* Columns fill in document order. A change of column ends the run. */
				var next = cards[i + 1];
				if (next && Math.abs(next.left - card.left) < 5) {
					card.content.style.paddingBottom =
						Math.max(0, card.padBottom - next.margin) + 'px';
				}
				if (card.shift !== undefined) {
					card.titles.style.display = 'inline-block';
					card.titles.style.transform = 'translateY(' + card.shift.toFixed(1) + 'px)';
				}
			});
			/* Balanced columns can move a boundary after padding changes. Read
			   the final column positions together before adjusting those edges. */
			if (!(parseInt(columns, 10) > 1)) { return; }
			var lefts = cards.map(function (card) { return card.pin.getBoundingClientRect().left; });
			for (var i = 0; i + 1 < cards.length; i++) {
				var card = cards[i];
				var next = cards[i + 1];
				var sameColumn = Math.abs(lefts[i] - lefts[i + 1]) < 5;
				if (sameColumn === (Math.abs(next.left - card.left) < 5)) { continue; }
				card.content.style.paddingBottom = sameColumn
					? Math.max(0, card.padBottom - next.margin) + 'px' : '';
			}
		}

		function rebuild(force) {
			frame = 0;
			var list = document.querySelector('[data-taxonomy-cards]');
			if (!list || !list.childElementCount) { return; }
			var width = list.getBoundingClientRect().width;
			var columns = getComputedStyle(list).columnCount;
			var previous = dimensions.get(list);
			if (!force && previous && previous.width === width && previous.columns === columns &&
				previous.count === list.childElementCount && labelWidths.size) { return; }
			dimensions.set(list, { width, columns, count: list.childElementCount });
			var cards = Array.from(list.children, readCard).filter(Boolean);
			cards.forEach(resetCard);
			syncLabelFontSize();
			fitLongTags(cards);
			align(cards, columns);
			if (taxonomyCards.onLayout) { taxonomyCards.onLayout(); }
		}

		function schedule() {
			if (frame) { return; }
			frame = requestAnimationFrame(function () { rebuild(false); });
		}

		function boot() {
			if (frame) { cancelAnimationFrame(frame); }
			rebuild(true);
			if (wired) { return; }
			wired = true;
			window.addEventListener('resize', schedule);
			if (document.fonts) {
				document.fonts.ready.then(schedule);
				document.fonts.addEventListener('loadingdone', schedule);
				document.fonts.addEventListener('loadingerror', schedule);
			}
		}

		return { boot: boot };
	})();

	/* ---- vim navigation ----------------------------------------------------
	   Vim-style navigation:
	   - g as a leader, then h/p/t/c/s/a to jump to home / posts / tags /
	     categories / series / about; gg jumps to the first list row
	   - j / k move a highlight through the post list (home + posts), like
	     Twitter / Zhihu feed navigation; G (shift+g) jumps to the last row,
	     Enter opens the highlighted post, Esc / Ctrl+C exit
	   The first j/k/gg/G always starts at the top row.
	   Ignored while typing in a field or when a modifier key is held; the
	   leader expires after a moment. */
	function connectNavigation(settings) {
		var leader = false;
		var leaderTimer = null;
		var zLeader = false;    /* za = toggle the TOC (z-leader, like g-leader) */
		var zLeaderTimer = null;
		var routes = {
			h: '/',             /* home */
			p: '/posts/',       /* posts */
			t: '/tags/',        /* tags */
			c: '/categories/',  /* categories */
			s: '/series/',      /* series */
			a: '/about/'        /* about */
		};

		var committedPath = normalizePath(location.pathname);
		var effectivePath = committedPath;
		var originView = null;

		/* The home and posts lists render rows with different shapes, so the
		   content a row's selection card should wrap — and the link Enter opens
		   — differ per page. The config is re-derived live (not captured once)
		   because the nav live-preview swaps home/posts content in place: the
		   archive rows appear on home after a preview, so the row shape must
		   follow whatever main currently shows, not what the URL says. */
		function isPostsContent() {
			return !!document.querySelector('a[data-home-archive-title]');
		}
		/* Checked live on every key (not once at load) so a late-rendered
		   taxonomy list or an outdated cached copy can't desync the routing.
		   All three taxonomy pages (tags / categories / series) share the
		   [data-taxonomy-cards] container and the same card markup, so one
		   check covers them all; only tags adds the two-column .waterfall. */
		function isTaxonomy() {
			return !!document.querySelector('[data-taxonomy-cards] > section');
		}
		function currentListConfig() {
			return isPostsContent() ? {
				/* posts rows: the date + title (+ description); the year column
				   label and the group divider are markers, not row content */
				contentSelectors: ['[data-home-archive-date]',
					'a[data-home-archive-title]', '[data-home-post-desc]'],
				openSelectors: ['a[data-home-archive-title]']
			} : {
				/* home rows: title → description → tags/date (the pb-8 bottom
				   padding is not content) */
				contentSelectors: ['[data-home-post-title]',
					'[data-home-post-desc]', '.flex.flex-wrap.justify-between'],
				openSelectors: ['[data-home-post-title] a', 'a[href]']
			};
		}

		/* Wrap the selection card around the row's content (the min/max of the
		   configured content elements) with a 2px margin, so every row's
		   highlight is identical regardless of divider / padding. */
		function measureBounds(item) {
			var itemR = item.getBoundingClientRect();
			var minTop = Infinity;
			var maxBottom = -Infinity;
			var found = false;
			currentListConfig().contentSelectors.forEach(function (sel) {
				var el = item.querySelector(sel);
				if (el) {
					var r = el.getBoundingClientRect();
					minTop = Math.min(minTop, r.top);
					maxBottom = Math.max(maxBottom, r.bottom);
					found = true;
				}
			});
			if (!found) {
				return { top: 2, bottom: 4 };
			}
			return {
				top: Math.max(1, minTop - itemR.top - 2),
				bottom: Math.max(1, itemR.bottom - maxBottom - 2)
			};
		}

		/* find the link Enter should open, in config order */
		function findOpenLink(item) {
			var cfg = currentListConfig();
			for (var i = 0; i < cfg.openSelectors.length; i += 1) {
				var a = item.querySelector(cfg.openSelectors[i]);
				if (a && a.href) {
					return a;
				}
			}
			return null;
		}

		/* ---- unified cursor engine (makeCursor) ----------------------------
		   A generic selection cursor: the same engine drives the site nav, the
		   posts/home list, the taxonomy cards and the card previews — four panes
		   that can never drift apart. Each pane is a cursor whose selectable
		   siblings come from items() and whose highlight is painted by
		   onSelect(); move / jump / enter / clear are shared:
		     - move(step)   first press starts at the top; edges clamp; an
		                    already-at-edge press is a no-op (no re-scroll)
		     - jump(which)  first / last
		     - enter()      select the item initialIndex() picks (nav: the item
		                    for the current page; elsewhere: the top)
		     - clear()      drop the highlight (and leave the pane)
		   cache: true keeps the item list once (nav never changes), re-querying
		   only when it comes back empty (matches the old navLinks caching). */
		function makeCursor(cfg) {
			var current = null;
			var cache = [];
			var cached = false;

			function items() {
				if (cfg.cache) {
					if (!cached || cache.length === 0) {
						cache = cfg.items();
						cached = true;
					}
					return cache;
				}
				return cfg.items();
			}

			function select(item, index) {
				var previous = current;
				/* Object geometry does not depend on the tint. Plan the next
				   viewport and highlight together, before changing either class. */
				if (cfg.planMotion && !restoring) {
					window.tokiwaMotion.move(previous, item, cfg.planMotion(item, index));
				}
				if (current) {
					current.classList.remove('vim-active');
				}
				current = item;
				item.classList.add('vim-active');
				if (cfg.onSelect) { cfg.onSelect(item, index); }
				if (!restoring && !cfg.planMotion) { window.tokiwaMotion.move(previous, item); }
			}

			function move(step) {
				var list = items();
				if (!list.length) {
					return;
				}
				var idx = current ? list.indexOf(current) : -1;
				var next;
				if (idx === -1) {
					next = 0; /* no selection yet: always start at the top */
				} else {
					next = idx + step;
				}
				if (next < 0) { next = 0; }
				if (next > list.length - 1) { next = list.length - 1; }
				if (current && next === idx) {
					/* already at the edge, pressing outward: keep the selection
					   pinned but let the page glide the rest of the way */
					if (cfg.onEdge) { cfg.onEdge(step, current); }
					return;
				}
				select(list[next], next);
			}

			function jump(which) {
				var list = items();
				if (!list.length) {
					return;
				}
				var index = which === 'first' ? 0 : list.length - 1;
				select(list[index], index);
			}

			function enter() {
				var list = items();
				if (!list.length) {
					return;
				}
				var index = cfg.initialIndex ? cfg.initialIndex() : 0;
				select(list[index], index);
			}

			function clear() {
				if (current) {
					window.tokiwaMotion.move(current, null);
					current.classList.remove('vim-active');
					current = null;
				}
			}

			return { current: function () { return current; }, items: items,
				select: select, move: move, jump: jump, enter: enter, clear: clear };
		}

		/* Object Navigation is local to the open article. Build its index on
		   demand, after figures, code and math have acquired their final markup.
		   Table cells, code lines and captions belong to their enclosing block. */
		var objects = null;
		/* A short tap still reaches the selected block. Continue from the
		   current velocity, reducing it smoothly to zero at the destination. */
		function followObject(remaining, motion) {
			const start = performance.now();
			const y = window.scrollY;
			const duration = Math.max(settings.objectScroll,
				LIST_REPEAT_MS * Math.abs(remaining) / motion.stride);
			const slope = motion.velocity * duration / (remaining * LIST_REPEAT_MS);
			const speed = Math.min(2, Math.max(0, slope));
			const state = { frame: clock.request(frame) };
			function frame(now) {
				const t = Math.min(1, Math.max(0, now - start) / duration);
				const progress = t * (speed * (1 - t) ** 2 + t * (3 - 2 * t));
				window.scrollTo({ top: y + remaining * progress, behavior: 'instant' });
				state.frame = t < 1 ? clock.request(frame) : 0;
			}
			return state;
		}

		/* A tall object has two stops. Enter at its leading edge, then
		   traverse it in overlapping sections before selecting its neighbour. */
		function objectStops(box, step, view) {
			const { y, height, gap, limit } = view;
			const clamp = value => Math.min(limit, Math.max(0, value));
			const top = clamp(y + box.top - gap);
			const bottom = clamp(y + box.bottom + gap - height);
			const enter = step > 0 ? Math.min(top, bottom) : Math.max(top, bottom);
			const leave = step > 0 ? bottom : top;
			return { enter, leave };
		}

		/* Split long distances evenly. The next destination supplies the
		   exit velocity without requiring another measurement on every frame. */
		function planObjectScroll(list, index, step, previous, box) {
			const height = window.innerHeight;
			const gap = Math.min(88, height * .13);
			const stride = Math.min(.75 * (height - 2 * gap),
				READ_SPEED * READ_FAST * LIST_REPEAT_MS / 1000);
			const y = window.scrollY;
			const limit = Math.max(0, document.documentElement.scrollHeight - height);
			const view = { y, height, gap, limit };
			const portion = dy => dy / Math.max(1, Math.ceil(Math.abs(dy) / stride));
			const current = objectStops(box, step, view);
			const clipped = step > 0 ? box.bottom > height - 18 : box.top < 18;
			const stay = clipped && box.height > height - 2 * gap &&
				step * (current.leave - y) > 1;
			const next = stay ? index : index + step;
			if (!list[next]) { return null; }
			const target = stay ? current :
				objectStops(list[next].getBoundingClientRect(), step, view);
			const end = stay ? target.leave : target.enter;
			const distance = portion(end - y);
			if (step * distance < .5) { return { next }; }

			const remainder = target.leave - y - distance;
			let ahead = remainder;
			if (Math.abs(remainder) <= 1 && list[next + step]) {
				const after = list[next + step].getBoundingClientRect();
				ahead = objectStops(after, step, view).enter - y - distance;
			}
			const delta = portion(ahead);
			const out = step * delta > 0 ? 2 * distance * delta / (distance + delta) : 0;
			const carry = previous && previous.out / distance;
			const start = carry > 0 ? Math.min(carry, 2) : .65;
			const finish = out / distance;
			const easing = 'cubic-bezier(.333,' + start / 3 + ',.667,' + (1 - finish / 3) + ')';
			const plan = { y, distance, start, finish, out, easing, stride,
				velocity: start * distance, traversing: stay && !!listDir };
			return { next, plan };
		}

		function atReadingLine(list) {
			let low = 0;
			let high = list.length - 1;
			const line = window.scrollY < 1 ? 0 : Math.min(96, window.innerHeight * .18);
			while (low < high) {
				const mid = (low + high) >>> 1;
				if (list[mid].getBoundingClientRect().bottom <= line) { low = mid + 1; }
				else { high = mid; }
			}
			return low;
		}

		function createObjectCursor(article) {
			const cursor = makeCursor({ items, planMotion: timing });
			let blocks = null;
			let index = -1;
			let following = null;
			let plan = null;
			let interrupted = false;
			const observer = new MutationObserver(() => { blocks = null; });

			function items() {
				if (blocks) { return blocks; }
				blocks = Array.from(article.children).filter(node => {
					if (node.matches('script, style, link, template, hr, [hidden]')) {
						return false;
					}
					return node.getBoundingClientRect().height > 0;
				});
				index = blocks.indexOf(cursor.current());
				return blocks;
			}

			function timing(node, next) {
				index = next;
				if (!plan) { return; }
				return { duration: LIST_REPEAT_MS, easing: plan.easing, delay: -listAcc };
			}

			function advance(t) {
				if (!plan) { return; }
				const { start, finish, distance, y } = plan;
				const u = 1 - t;
				const progress = t * (start * u * u + (3 - finish) * t * u + t * t);
				plan.velocity = distance * (start * u * u + 2 * (3 - start - finish) * t * u +
					finish * t * t);
				window.scrollTo({ top: y + distance * progress, behavior: 'instant' });
			}

			function move(step) {
				const list = items();
				if (!list.length) { return false; }
				const box = list[index]?.getBoundingClientRect();
				const outside = box && (box.bottom <= 0 || box.top >= window.innerHeight);
				const rebase = !box || (outside && !interrupted && !plan && !following?.frame);
				const target = rebase ? { next: atReadingLine(list) } :
					planObjectScroll(list, index, step, plan, box);
				release();
				if (!target) { return false; }
				plan = target.plan;
				if (target.next !== index) { cursor.select(list[target.next], target.next); }
				if (reduceMotion.matches) { advance(1); plan = null; }
				else if (listAcc > 0) { advance(listAcc / LIST_REPEAT_MS); }
				return true;
			}

			function finish(released) {
				const motion = plan;
				plan = null;
				interrupted = !!motion && !released;
				/* Releasing a hold inside a tall block stops at the current
				   line. A single tap still advances one complete section. */
				if (!motion || !released || motion.traversing) { return; }
				const remaining = motion.y + motion.distance - window.scrollY;
				if (Math.abs(remaining) < 1) { return; }
				const box = cursor.current().getBoundingClientRect();
				if (box.top >= 18 && box.bottom <= window.innerHeight - 18) { return; }
				following = followObject(remaining, motion);
			}

			function release() {
				plan = null;
				interrupted = false;
				if (following?.frame) { clock.cancel(following.frame); }
				following = null;
			}
			function jump(edge) {
				release();
				cursor.jump(edge);
			}
			function sync(node) {
				while (node && node.parentNode !== article) { node = node.parentNode; }
				const next = node ? items().indexOf(node) : -1;
				if (next < 0) { return false; }
				release();
				if (next !== index) { cursor.select(node, next); }
				return true;
			}
			function clear() {
				release();
				cursor.clear();
				observer.disconnect();
				article.removeAttribute('data-object-navigation');
				window.removeEventListener('pointerdown', release);
				window.removeEventListener('wheel', release);
			}

			article.setAttribute('data-object-navigation', '');
			observer.observe(article, { childList: true });
			window.addEventListener('pointerdown', release, { passive: true });
			window.addEventListener('wheel', release, { passive: true });
			move(0);
			return { move, jump, sync, current: cursor.current, clear, release, advance, finish };
		}

		/* ---- taxonomy card navigation ---------------------------------------
		   All three taxonomy pages (tags / categories / series) render the same
		   card markup from terms.html; tags adds the two-column .waterfall, the
		   others stay single-column. Each card has a clickable tag label
		   (top-left) and clickable post previews. Navigation is two levels:
		     card level    j/k move between cards, Enter opens the tag, l descends
		     preview level j/k move between the post previews, Enter opens the
		                    post, h / Esc ascends back to the card
		   gg / G jump to the first / last card.
		   [data-taxonomy-cards] > section covers every card on all three pages,
		   so the same navigation just works on tags, categories and series. */
		var cardCursor = makeCursor({
			/* cards: live item list; measured divider-rhythm overlay */
			items: taxCards,
			onSelect: function (card) {
				syncTagPill(card, taxMeasureBounds(card));
				if (!restoring && card.scrollIntoView) {
					clock.nearest(card);
				}
			},
			/* at the first card pressing k / last card pressing j the selection
			   is pinned at the edge, but the waterfall keeps gliding to the page
			   top / bottom (smooth), so the remaining distance is covered */
			onEdge: function (step) {
				var page = document.scrollingElement;
				clock.scroll(page, step < 0 ? 0 : page.scrollHeight - page.clientHeight);
			}
		});
		var previewCursor = makeCursor({
			/* previews inside the active card: pill highlight */
			items: function () {
				var card = cardCursor.current();
				return card ? taxPreviews(card) : [];
			},
			onSelect: function (link) {
				if (!restoring && link.scrollIntoView) {
					clock.nearest(link);
				}
			}
		});

		function taxCards() {
			return Array.prototype.slice.call(document.querySelectorAll('[data-taxonomy-cards] > section'))
				.filter(function (el) { return el.offsetParent !== null; });
		}

		function taxPreviews(card) {
			return Array.prototype.slice.call(card.querySelectorAll('.tag-card-titles > a'))
				.filter(function (el) { return el.offsetParent !== null; });
		}

		function taxMeasureBounds(card) {
			var box = card.getBoundingClientRect();
			var divider = card.querySelector('[data-home-tag-divider]');
			var tag = card.querySelector('[data-home-tag-name]');
			var label = tag && tag.querySelector('.tag-label');
			var titles = card.querySelector('.tag-card-titles');
			if (!tag || !titles || !label) { return { top: 2, bottom: 4 }; }

			/* Both dividers have the same offset from their own card's top. */
			var line = divider ? divider.getBoundingClientRect().bottom - box.top : 9;
			var inset = TAXONOMY_DESIGN.GAP - TAXONOMY_DESIGN.PAD;
			var tagRect = tag.getBoundingClientRect();
			var titleRect = titles.getBoundingClientRect();
			var textTop = Math.min(tagRect.top, titleRect.top);
			var textBottom = Math.max(tagRect.bottom, titleRect.bottom);
			var top = Math.max(1, Math.min(line + inset, textTop - box.top - 1));
			var bottom = Math.max(1, Math.min(inset - line, box.bottom - textBottom));

			/* Subtract a previous shift before centering. Keep the label at its
			   natural position once the titles wrap underneath it. */
			var rect = label.getBoundingClientRect();
			var offset = parseFloat(label.style.top) || 0;
			var shift = 0;
			if (titleRect.bottom <= rect.bottom - offset + 1) {
				var center = (box.height + top - bottom) / 2;
				var delta = center - rect.height / 2 - (rect.top - box.top - offset);
				if (Math.abs(delta) >= 0.5) { shift = Math.round(delta); }
			}
			return { top, bottom, label, shift };
		}

		function resetTagPill() {
			var previous = document.querySelector('[data-shifted-pill]');
			if (!previous) { return; }
			previous.style.position = '';
			previous.style.top = '';
			previous.removeAttribute('data-shifted-pill');
		}

		function syncTagPill(card, bounds) {
			resetTagPill();
			card.style.setProperty('--hl-top', bounds.top + 'px');
			card.style.setProperty('--hl-bottom', bounds.bottom + 'px');
			if (!bounds.shift) { return; }
			bounds.label.setAttribute('data-shifted-pill', '');
			bounds.label.style.position = 'relative';
			bounds.label.style.top = bounds.shift + 'px';
		}

		/* taxSetCard / taxSetPreview / taxMoveCard / taxMovePreview / taxMove /
		   taxJump are gone — cardCursor and previewCursor above are the shared
		   move/jump engine; activeCursor() picks the right pane. */

		function taxDescend() {
			var card = cardCursor.current();
			if (!card) {
				return;
			}
			var previews = taxPreviews(card);
			if (previews.length) {
				/* mark the card as the open parent: after l descends into its
				   previews, the card's label font turns purple-red (the previous
				   layer indicator); ascending / exiting clears it */
				card.classList.add('preview-open');
				previewCursor.select(previews[0]); /* keeps the card highlighted */
				window.tokiwaMotion.pane(card, 'enter');
			}
		}

		function taxAscend() {
			var card = cardCursor.current();
			if (card) {
				card.classList.remove('preview-open');
				previewCursor.clear();   /* drop the preview, keep the card */
				cardCursor.select(card); /* re-measure + re-scroll the card */
				window.tokiwaMotion.pane(card, 'back');
			}
		}

		function taxOpen() {
			var card = cardCursor.current();
			if (!card) { return; }
			var link = previewCursor.current() || card.querySelector('[data-home-tag-name] a');
			if (!link) { return; }
			saveReturnContext({ href: link.href });
			location.assign(link.href);
		}

		function taxExit() {
			if (previewCursor.current()) {
				taxAscend();
			} else {
				cardCursor.clear();
				previewCursor.clear();
				exitVim();
			}
		}

		/* ---- site navigation bar (the left column of links) ----------------
		   The vim nav has two panes: the site nav (Posts / Tags / Categories /
		   Series / About) and the content list. h = out/left, l = in/right:
		     list / card level → h enters the nav, l descends into a card
		     preview level     → h ascends out of the card
		     nav               → l returns to the list
		   j/k move within whichever pane has focus; Enter opens; gg/G jump. */
		var navCursor = makeCursor({
			/* site nav: item list cached on first entry; the initial item is the
			   one for the page we're on (currentNavIndex); pill highlight */
			cache: true,
			items: navItems,
			initialIndex: function () {
				return currentNavIndex(navCursor.items());
			},
			onSelect: function (a) {
				if (a.scrollIntoView && !zenActive) {
					clock.nearest(a);
				}
			}
		});

		function navItems() {
			/* the home/title link ("笔记本子") is the first nav item, followed by
			   the menu links (Posts / Tags / Categories / Series / About) */
			var items = [];
			var title = document.querySelector('[data-site-title]');
			if (title && title.offsetParent !== null && title.href) {
				items.push(title);
			}
			var list = document.querySelector('[data-site-nav]');
			if (list) {
				list.querySelectorAll(':scope > li > a').forEach(function (a) {
					if (a.offsetParent !== null && a.href) {
						items.push(a);
					}
				});
			}
			return items;
		}

		/* the nav item for the page we're on: exact or prefix match on the path
		   (e.g. /tags/ and /tags/c++ both map to Tags), so h always returns to
		   the highlighted item for the current page. Falls back to home. */
		function currentNavIndex(list) {
			var path = effectivePath.replace(/\/+$/, '') || '/';
			var best = 0;
			var bestLen = -1;
			list.forEach(function (a, i) {
				var href = (a.getAttribute('href') || '').split('#')[0].replace(/\/+$/, '') || '/';
				var matched = href === '/' ? path === '/' : (path === href || path.indexOf(href + '/') === 0);
				if (matched && href.length > bestLen) {
					best = i;
					bestLen = href.length;
				}
			});
			return best;
		}

		function inNav() {
			return navCursor.current() !== null;
		}

		/* The nav cursor owns keyboard focus. effectivePath is the visible
		   pane, committedPath is the address. Keep the prior view intact
		   until the user confirms or cancels the temporary preview. */
		function navEnter() {
			if (!navCursor.items().length) { return; }
			previewRequestId++;
			revealRail();
			stopMotion();
			originView = captureView();
			rememberView(originView);
			clearContentCursor();
			enterVim();
			navCursor.enter();
			updateNavCurrent();
		}

		function navLeave() {
			previewRequestId++;
			navCursor.clear();
			originView = null;
		}

		function cancelPreview() {
			var view = originView;
			var changed = effectivePath !== committedPath;
			navLeave();
			exitVim();
			if (changed) { applyPreview(previewCache[committedPath]); }
			restoreView(view, false);
			updateNavCurrent();
			if (changed) { animatePane('back'); }
		}

		function navOpen() {
			var link = navCursor.current();
			if (link) { openNavItem(link); }
		}

		var previewRequestId = 0;

		function normalizePath(p) {
			return (p || '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
		}

		function sectionUrl(path) {
			return path === '/' ? '/' : path + '/';
		}

		function previewSelectedNav() {
			var link = navCursor.current();
			if (!link || !isFirstLevel()) { return; }
			var path = normalizePath(link.pathname);
			if (link.origin === location.origin && isFirstLevelPath(path)) {
				previewNavTo(path, true);
			}
		}

		var previewCache = Object.create(null);
		var pendingPreviews = Object.create(null);

		/* Keep just the six sections' nodes. Reattach them without serializing
		   markup, reparsing it or discarding each list's measured row heights. */
		function readPane(doc, path) {
			var main = doc.querySelector('[data-home-main]');
			var footer = doc.querySelector('[data-home-footer]');
			if (!main || !footer || doc.body.classList.contains('is-article')) { return null; }
			return {
				main: Array.from(main.childNodes), footer: Array.from(footer.childNodes),
				spaced: doc === document,
				oneScreen: doc.body.classList.contains('home-one-screen'),
				title: doc.title, path: path
			};
		}

		/* fetch + parse + cache a first-level page WITHOUT applying it. Used by
		   prefetchFirstLevel to warm the cache on first open — it never touches
		   the request-id or the on-screen content. */
		function cachePreviewPage(href, background) {
			var path = normalizePath(href);
			if (previewCache[path]) { return Promise.resolve(true); }
			if (pendingPreviews[path]) { return pendingPreviews[path]; }
			/* Prefetch, keyboard preview and commit share one fetch and parse. */
			var priority = background ? 'low' : 'auto';
			pendingPreviews[path] = fetch(href, { priority: priority }).then(function (res) {
				if (!res.ok) { throw new Error('preview ' + res.status); }
				return res.text();
			}).then(function (html) {
				var doc = new DOMParser().parseFromString(html, 'text/html');
				var entry = readPane(doc, path);
				if (entry) {
					previewCache[path] = entry;
				}
				return !!entry;
			}).catch(function () {
				return false;
			}).then(function (ok) {
				delete pendingPreviews[path];
				return ok;
			});
			return pendingPreviews[path];
		}

		function previewNavTo(path, preview) {
			var request = ++previewRequestId;
			function ready() {
				if (request !== previewRequestId) { return; }
				var entry = previewCache[path];
				if (!entry) {
					if (!preview) { location.assign(sectionUrl(path)); }
					return;
				}
				if (preview) {
					if (!inNav() || effectivePath === path) { return; }
					applyPreview(entry);
					var view = path === committedPath ? originView : sectionView(path);
					restoreView(view, true);
					animatePane('preview');
					return;
				}
				commitSection(entry);
			}

			if (previewCache[path]) {
				ready();
			} else {
				cachePreviewPage(sectionUrl(path)).then(ready);
			}
		}

		function clearContentCursor() {
			listCursor.clear();
			cardCursor.clear();
			previewCursor.clear();
			document.querySelectorAll('.preview-open').forEach(function (el) {
				el.classList.remove('preview-open');
			});
		}

		function applyPreview(entry) {
			var main = document.querySelector('[data-home-main]');
			var footer = document.querySelector('[data-home-footer]');
			var shell = document.querySelector('[data-home-shell]');
			oneScreenPage.teardown();
			clearContentCursor();
			effectivePath = entry.path;
			main.replaceChildren(...entry.main);
			footer.replaceChildren(...entry.footer);
			/* Apply the same CJK spacing as a direct load, once per entry,
			   before measuring rows or abbreviating card labels. */
			if (!entry.spaced) {
				prepareDetails(main);
				if (window.pangu) { window.pangu.spacingNode(main); }
				entry.spaced = true;
			}
			document.body.classList.toggle('home-one-screen', entry.oneScreen);
			shell.classList.toggle('home-one-screen-shell', entry.oneScreen);
			window.scrollTo({ top: 0, behavior: 'instant' });
			if (entry.oneScreen) {
				oneScreenPage.boot();
			} else if (isTaxonomy()) {
				taxonomyCards.boot();
			}
			if (zenActive || main.querySelector('.c-rich-text')) { window.tokiwaFitContent(); }
		}

		function animatePane(kind) {
			var main = document.querySelector('[data-home-main]');
			if (window.tokiwaMotion) { window.tokiwaMotion.pane(main, kind); }
		}

		function updateNavCurrent() {
			var path = committedPath;
			navItems().forEach(function (a) {
				var href = normalizePath(a.pathname);
				var current = path === href || (href !== '/' && path.startsWith(href + '/'));
				var marked = current && !inNav() && href !== '/';
				a.classList.toggle('font-medium', marked);
				a.classList.toggle('text-medium-red-violet-600', marked);
				if (current) {
					a.setAttribute('aria-current', path === href ? 'page' : 'location');
				} else {
					a.removeAttribute('aria-current');
				}
			});
		}

		function commitSection(entry) {
			var wasNav = inNav();
			var changed = committedPath !== entry.path;
			var view = changed ? sectionView(entry.path) : originView;
			if (changed) {
				rememberView(originView || captureView());
				if (!beginVisit(entry.path)) { return; }
			}
			stopMotion();
			navLeave();
			if (effectivePath !== entry.path) { applyPreview(entry); }
			document.title = entry.title;
			updateNavCurrent();
			if (changed || wasNav) {
				document.body.classList.remove('vim-nav');
				restoreView(view, false);
				if (wasNav && !listCursor.current() && !cardCursor.current()) {
					enterVim();
					if (isTaxonomy()) {
						cardCursor.enter();
					} else {
						listCursor.enter();
					}
				}
				animatePane('enter');
			}
		}

		function openNavItem(a) {
			var path = normalizePath(a.pathname);
			if (!isFirstLevel() || a.origin !== location.origin || !isFirstLevelPath(path)) {
				location.assign(a.href);
				return;
			}
			if (a === document.activeElement) { a.blur(); }
			previewNavTo(path, false);
		}

		function wireNavClicks() {
			navItems().forEach(function (a) {
				a.addEventListener('click', function (event) {
					if (!plainClick(event) || !isFirstLevel()) { return; }
					event.preventDefault();
					openNavItem(a);
				});
			});
		}

		function plainClick(event) {
			return event.button === 0 && !event.metaKey && !event.ctrlKey &&
				!event.shiftKey && !event.altKey;
		}

		function isFirstLevelPath(path) {
			return Object.values(routes).some(function (href) {
				return normalizePath(href) === path;
			});
		}

		function isFirstLevel() {
			return isFirstLevelPath(committedPath) &&
				!document.body.classList.contains('is-article');
		}

		function prefetchFirstLevel() {
			if (!isFirstLevel()) { return; }
			var network = navigator.connection;
			if (network && (network.saveData || /2g/.test(network.effectiveType))) { return; }
			var links = navItems().slice();
			function warmNext() {
				if (document.hidden) {
					document.addEventListener('visibilitychange', schedule, { once: true });
					return;
				}
				while (links.length) {
					var link = links.shift();
					var path = normalizePath(link.pathname);
					if (link.origin !== location.origin || !isFirstLevelPath(path)) { continue; }
					if (previewCache[path]) { continue; }
					cachePreviewPage(sectionUrl(path), true).then(schedule);
					break;
				}
			}
			function schedule() {
				if (!links.length) { return; }
				if (window.requestIdleCallback) {
					requestIdleCallback(warmNext, { timeout: settings.idleTimeout });
				} else {
					setTimeout(warmNext, 80);
				}
			}
			requestAnimationFrame(schedule);
		}

		/* ---- article reading: j/k and d/u --------------------------------
		   Only full navigations enter or leave an article. A section preview
		   can contain an <article> wrapper without being a reading view. */
		var READ_SPEED = 420; /* CSS pixels per second */
		var READ_FAST = 5;
		var READ_RAMP = 36;   /* milliseconds, independent of the frame tier */
		var readingArticle = !!document.querySelector('article .c-rich-text');
		var heldKey = '';
		var reading = null;

		function isReading() {
			return readingArticle;
		}

		function readStart(dir, mult) {
			/* A reversal starts in the requested direction, with no residual
			   velocity or prepaid step from the cancelled key. */
			reading = {
				speed: READ_SPEED * mult,
				direction: dir,
				scale: window.devicePixelRatio || 1,
				ramp: reduceMotion.matches ? 0 : READ_RAMP,
				last: performance.now(),
				elapsed: 0,
				sent: 0,
				frame: clock.request(readLoop)
			};
		}

		function advanceReading(move, now, released) {
			/* Frame timestamps can precede keydown. Limit catch-up after a stall. */
			var dt = now - move.last;
			if (dt > 0) {
				move.elapsed += clock.step(dt);
				move.last = now;
			}

			/* Integrate a quadratic velocity ramp from half to full speed.
			   Rounding the cumulative distance to device pixels preserves
			   subpixel motion across refresh rates and fractional zoom. */
			var time = move.elapsed;
			if (move.ramp) {
				var left = Math.max(0, 1 - time / move.ramp);
				time -= (move.ramp / 6) * (1 - left * left * left);
			}
			if (released) { time = Math.max(time, 1000 / 60); }
			var target = Math.round(time * move.speed * move.scale / 1000) / move.scale;
			var step = target - move.sent;
			if (!step) { return; }
			move.sent = target;
			window.scrollBy({ top: move.direction * step, behavior: 'instant' });
		}

		function readLoop(now) {
			if (!reading) { return; }
			advanceReading(reading, now, false);
			reading.frame = clock.request(readLoop);
		}

		function readStop(released) {
			if (!reading) { return; }
			clock.cancel(reading.frame);
			/* Finish a sub-frame tap on keyup only. Blur, Escape and a new
			   direction cancel immediately without moving the document. */
			if (released) { advanceReading(reading, performance.now(), true); }
			reading = null;
		}

		function readScrollTo(edge) {
			readStop();
			window.scrollTo({
				top: edge === 'top' ? 0 : document.documentElement.scrollHeight,
				behavior: 'instant'
			});
		}

		function resetLeader() {
			leader = false;
			clearTimeout(leaderTimer);
			leaderTimer = null;
		}

		function resetZLeader() {
			zLeader = false;
			clearTimeout(zLeaderTimer);
			zLeaderTimer = null;
		}

		/* ---- posts/home list cursor & vim mode ----------------------------
		   visibleItems() / listCursor (the unified cursor over the posts & home
		   rows) plus enterVim / exitVim — the vim-mode class switch, the
		   :focus blur, and the motion-stop when leaving. Only the
		   currently-rendered items are listed (hidden home-fit-hidden pages and
		   draft rows are display:none → offsetParent is null, so skip them). */
		function visibleItems() {
			return Array.prototype.slice
				.call(document.querySelectorAll('[data-home-post-item]:not(.home-fit-hidden)'))
				.filter(function (el) { return el.offsetParent !== null; });
		}

		var selectedRow = 0;
		var listCursor = makeCursor({
			/* posts / home list: live visible rows; measured overlay highlight */
			items: visibleItems,
			onSelect: function (item, index) {
				selectedRow = typeof index === 'number' ? index : visibleItems().indexOf(item);
				var b = measureBounds(item);
				item.style.setProperty('--hl-top', b.top + 'px');
				item.style.setProperty('--hl-bottom', b.bottom + 'px');
				if (!restoring && item.scrollIntoView) {
					clock.nearest(item);
				}
			}
		});

		/* Reconcile only after pagination settles. Measurement temporarily hides
		   every row. Keep the same article if visible, else the same row number. */
		window.tokiwaSyncListCursor = function () {
			var item = listCursor.current();
			if (!item) { return; }
			var rows = visibleItems();
			if (!rows.length) {
				listCursor.clear();
				return;
			}
			var index = rows.indexOf(item);
			if (index < 0) {
				index = Math.max(0, Math.min(selectedRow, rows.length - 1));
			}
			listCursor.select(rows[index], index);
		};

		/* Leave vim list navigation: drop every highlight (list row, taxonomy
		   card/preview, site nav) and the body.vim-nav class, so the layout
		   animates back to the original flush state. */
		function exitVim() {
			/* leaving keyboard mode also stops any in-flight motion (a j/k hold
			   or a reading scroll), so the next move() can't re-highlight */
			stopMotion();
			if (objects) { objects.clear(); objects = null; }
			listCursor.clear();
			cardCursor.clear();
			previewCursor.clear();
			if (inNav()) { navLeave(); }
			/* drop any open-preview marker (the card label's purple font) */
			Array.prototype.forEach.call(document.querySelectorAll('.preview-open'), function (el) {
				el.classList.remove('preview-open');
			});
			resetTagPill();
			document.body.classList.remove('vim-nav');
		}

		/* Enter list navigation: switch the rows to the inset "selection mode".
		   Also drop any :focus the mouse/keyboard left on a link — otherwise its
		   focus color/underline (same family as the hover tone) would fight the
		   vim-active highlight. */
		function enterVim() {
			document.body.classList.add('vim-nav');
			if (document.activeElement && document.activeElement.blur) {
				document.activeElement.blur();
			}
		}

		function openActive() {
			var item = listCursor.current();
			if (!item) {
				return;
			}
			var index = visibleItems().indexOf(item);
			if (index < 0) {
				listCursor.clear();
				return;
			}
			var link = findOpenLink(item);
			if (link) {
				saveReturnContext({
					path: effectivePath,
					type: 'list',
					page: oneScreenPage.currentPageIndex(),
					index: index,
					href: link.href
				});
				window.location.href = link.href;
			}
		}

		/* ---- list repeat: holding j/k inside a list (nav / posts / taxonomy)
		   The OS fires the first keydown instantly, then waits ~500ms before its
		   repeats — the "first move, then stall" the user felt. Like the reading
		   view, the hold is driven by our own rAF accumulator at a constant
		   cadence (one item every LIST_REPEAT_MS), so there is no gap after the
		   first move and releasing stops instantly. OS repeats (e.repeat) are
		   ignored — they would only duplicate the loop. */
		var LIST_REPEAT_MS = 180;
		var listDir = 0;          /* 0 = idle, +1 down, -1 up */
		var listRaf = 0;
		var listAcc = 0;
		var listLast = 0;

		/* the pane under the cursor at any moment: nav → card preview → cards →
		   list (preview implies a card, which implies a taxonomy page) */
		function activeCursor() {
			if (inNav()) {
				return navCursor;
			}
			if (objects) { return objects; }
			if (previewCursor.current()) {
				return previewCursor;
			}
			if (isTaxonomy()) {
				return cardCursor;
			}
			return listCursor;
		}

		function listMove(step) {
			if (objects && !inNav()) { return objects.move(step); }
			var previous = navCursor.current();
			activeCursor().move(step);
			/* in the nav on a first-level page, moving the cursor previews the
			   selected page into the right pane (j/k, the hold-repeat and
			   gg/G all go through here) */
			if (inNav() && previous !== navCursor.current()) {
				previewSelectedNav();
			}
			return true;
		}

		function listLoop(now) {
			if (listDir === 0) {
				listRaf = 0;
				return;
			}
			var dt = clock.step(now - listLast);
			listLast = now;
			listAcc += dt;
			if (listAcc >= LIST_REPEAT_MS) {
				if (objects) { objects.advance(1); }
				listAcc -= LIST_REPEAT_MS;
				if (!listMove(listDir)) {
					listRepeatStop();
					return;
				}
			} else if (objects) {
				objects.advance(listAcc / LIST_REPEAT_MS);
			}
			listRaf = clock.request(listLoop);
		}

		function listRepeatStart(step) {
			listDir = step;
			listAcc = 0;
			listLast = performance.now();
			if (!listRaf) {
				listRaf = clock.request(listLoop);
			}
		}

		function listRepeatStop() {
			listDir = 0;
			listAcc = 0;
			listLast = 0;
			if (listRaf) {
				clock.cancel(listRaf);
				listRaf = 0;
			}
		}

		/* Each section remembers its latest position. A history entry also
		   owns a separate copy, so A -> B -> A -> Back -> Back restores the
		   first A, even after the second visit has moved to another page. */
		var RETURN_KEY = 'tokiwa.vimReturn';
		var memory = new Map();
		var visit = null;
		var sequence = 0;
		var departure = null;
		var restoring = false;

		function readSaved(key) {
			try {
				var value = sessionStorage.getItem(key);
				if (value) { return JSON.parse(value); }
			} catch (err) {}
			return memory.get(key) || null;
		}

		function writeSaved(key, view) {
			memory.set(key, view);
			try {
				if (view) { sessionStorage.setItem(key, JSON.stringify(view)); }
				else { sessionStorage.removeItem(key); }
			} catch (err) {}
		}

		function sectionView(path) {
			return readSaved('tokiwa.section:' + path);
		}

		function rememberView(view) {
			if (!view || view.path !== committedPath || !visit) { return; }
			writeSaved('tokiwa.section:' + committedPath, view);
			writeSaved(visit, view);
		}

		function visitId() {
			return 'tokiwa.visit:' + Date.now().toString(36) + ':' + (++sequence);
		}

		function beginVisit(path) {
			var id = visitId();
			try {
				history.pushState({ tokiwa: id }, '', sectionUrl(path));
			} catch (err) {
				location.assign(sectionUrl(path));
				return false;
			}
			visit = id;
			committedPath = path;
			return true;
		}

		function cardPath(card) {
			var link = card.querySelector('[data-home-tag-name] a');
			return link && normalizePath(link.pathname);
		}

		function captureView() {
			var view = { path: effectivePath, y: window.scrollY };
			view.mainY = document.querySelector('[data-home-main]').scrollTop;
			var list = document.querySelector('[data-home-posts-container]');
			if (list) {
				var rows = visibleItems();
				var item = listCursor.current();
				var link = (item || rows[0]) && findOpenLink(item || rows[0]);
				view.type = 'list';
				view.page = oneScreenPage.currentPageIndex();
				view.index = rows.indexOf(item);
				view.href = link && link.href;
				view.innerY = list.scrollTop;
			}
			var card = cardCursor.current();
			if (card) {
				view.type = 'card';
				view.termHref = cardPath(card);
				view.cardIndex = taxCards().indexOf(card);
				var preview = previewCursor.current();
				if (preview) {
					view.previewIndex = taxPreviews(card).indexOf(preview);
					view.href = preview.href;
				}
			}
			return view;
		}

		function restoreList(view, preview) {
			var list = document.querySelector('[data-home-posts-container]');
			if (!list) { return; }
			var target = Array.from(list.querySelectorAll('[data-home-post-item]')).find(
				function (item) {
					var link = findOpenLink(item);
					return link && link.href === view.href;
				});
			oneScreenPage.restorePage(view.page, target);
			if (!preview && view.index >= 0) {
				var rows = visibleItems();
				target = target || rows[Math.min(view.index, rows.length - 1)];
				if (target) { listCursor.select(target); }
			}
			list.scrollTop = view.innerY || 0;
		}

		function restoreCard(view) {
			var cards = taxCards();
			var card = cards.find(function (item) {
				return cardPath(item) === view.termHref;
			}) || cards[view.cardIndex];
			if (!card) { return; }
			cardCursor.select(card);
			if (!Number.isInteger(view.previewIndex)) { return; }
			var links = taxPreviews(card);
			var link = links.find(function (a) { return a.href === view.href; }) ||
				links[view.previewIndex];
			if (!link) { return; }
			card.classList.add('preview-open');
			previewCursor.select(link);
		}

		function restoreView(view, preview) {
			if (!view || view.path !== effectivePath) { return; }
			restoring = true;
			try {
				if (view.type === 'list') { restoreList(view, preview); }
				if (!preview && view.type === 'card') { restoreCard(view); }
				document.querySelector('[data-home-main]').scrollTop = view.mainY || 0;
				window.scrollTo({ top: view.y || 0, behavior: 'instant' });
				var selected = previewCursor.current() || cardCursor.current() || listCursor.current();
				if (selected) {
					document.body.classList.add('vim-nav');
					var box = selected.getBoundingClientRect();
					if (box.bottom <= 0 || box.top >= window.innerHeight) {
						selected.scrollIntoView({ block: 'nearest', behavior: 'instant' });
					}
				}
			} finally {
				restoring = false;
			}
		}

		function restoreHistory(event) {
			var id = event.state && event.state.tokiwa;
			var path = normalizePath(location.pathname);
			if (id === visit && path === committedPath) { return; }
			if (!isFirstLevelPath(path) || !id) { return; }
			rememberView(originView || captureView());
			navLeave();
			exitVim();
			visit = id;
			committedPath = path;
			var entry = previewCache[path];
			if (!entry) {
				/* A full reload discards the in-memory HTML cache. Hugo serves
				   the destination at its real URL, retaining this history slot. */
				location.reload();
				return;
			}
			if (effectivePath !== path) { applyPreview(entry); }
			document.title = entry.title;
			restoreView(readSaved(id) || sectionView(path), false);
			updateNavCurrent();
			animatePane('back');
		}

		function observeRail() {
			var header = document.querySelector('header[data-home-rail]');
			var aside = document.querySelector('[data-home-aside]');
			if (!header || !aside) { return; }
			function measureAside() {
				header.style.setProperty('--home-aside-height', aside.offsetHeight + 'px');
			}
			measureAside();
			if (window.ResizeObserver) {
				new ResizeObserver(measureAside).observe(aside);
			} else {
				window.addEventListener('resize', measureAside);
			}
		}

		/* A leaf carries its own parent. A term also has an unambiguous
		   parent in its path, even when opened from a bookmark. */
		function taxonomyFromTermPath(path) {
			var match = /^\/(tags|categories|series)\/[^/]+$/.exec(path);
			return match && { path: '/' + match[1], termHref: path, type: 'card' };
		}

		function saveReturnContext(ctx) {
			var view = Object.assign(captureView(), ctx);
			var card = view.type === 'card' && taxCards()[view.cardIndex];
			if (card) { view.termHref = cardPath(card); }
			departure = view;
			writeSaved(RETURN_KEY, view);
			rememberView(view);
		}

		function returnToSource() {
			if (isFirstLevel()) { return false; }
			var parent = taxonomyFromTermPath(committedPath);
			var source = history.state && history.state.tokiwaSource;
			var ret = parent || source;
			if (!ret || !ret.path) { return false; }
			if (!isFirstLevelPath(ret.path) && !taxonomyFromTermPath(ret.path)) { return false; }
			if (parent) {
				var view = sectionView(parent.path);
				if (view && view.termHref === parent.termHref) { ret = view; }
			}
			writeSaved(RETURN_KEY, ret);
			location.assign(sectionUrl(ret.path));
			return true;
		}

		function loadNavigation() {
			observeRail();
			var path = committedPath;
			var state = history.state || {};
			var pending = readSaved(RETURN_KEY);
			var section = isFirstLevel();
			var term = taxonomyFromTermPath(path);
			if (!section && !term) {
				if (pending && pending.href && normalizePath(new URL(pending.href).pathname) === path) {
					history.replaceState({ ...state, tokiwaSource: pending }, '');
					writeSaved(RETURN_KEY, null);
				}
				return;
			}

			if (section) {
				var oldPath = normalizePath(new URLSearchParams(location.search).get('to'));
				if (path === '/' && oldPath !== '/' && isFirstLevelPath(oldPath)) {
					location.replace(sectionUrl(oldPath));
					return;
				}
				window.addEventListener('popstate', restoreHistory);
			}
			history.scrollRestoration = 'manual';
			visit = state.tokiwa || visitId();
			if (!state.tokiwa) { history.replaceState({ ...state, tokiwa: visit }, ''); }
			var returning = pending && pending.path === path;
			var view = returning ? pending : readSaved(visit) || sectionView(path);
			if (pending) { writeSaved(RETURN_KEY, null); }
			restoreView(view, false);
			if (returning) { animatePane('back'); }
			window.addEventListener('pagehide', function () {
				rememberView(departure || originView || captureView());
				departure = null;
			});
			window.addEventListener('pageshow', function (event) {
				if (!event.persisted) { return; }
				navLeave();
				exitVim();
				if (effectivePath !== committedPath) { applyPreview(previewCache[committedPath]); }
				restoreView(readSaved(visit), false);
				updateNavCurrent();
			});
		}

		window.tokiwaLoadNavigation = loadNavigation;

		/* The article "back" link (page-header replaces the site nav with it):
		   exactly the same as pressing h on a leaf — return to the page the
		   article came from and restore the cursor there. With no saved context
		   (e.g. a direct visit / search), fall back to home. */
		window.tokiwaArticleBack = function () {
			if (!returnToSource()) {
				window.location.href = '/';
			}
		};
		document.addEventListener('click', function (e) {
			var back = e.target && e.target.closest ?
				e.target.closest('[data-article-back]') : null;
			if (back) {
				e.preventDefault();
				window.tokiwaArticleBack();
			}
		});

		/* Clicking directly into a temporary preview confirms that section
		   before the browser opens the child. Modified clicks remain native. */
		window.addEventListener('click', function (e) {
			if (!plainClick(e) || e.defaultPrevented) { return; }
			var a = e.target.closest('a[href]');
			if (!a || a.origin !== location.origin) { return; }
			var item = a.closest('[data-home-post-item]');
			var card = a.closest('[data-taxonomy-cards] > section');
			if (!item && !card) { return; }
			if (inNav() && effectivePath !== committedPath) {
				commitSection(previewCache[effectivePath]);
			}
			if (item) {
				saveReturnContext({
					path: effectivePath, type: 'list', page: oneScreenPage.currentPageIndex(),
					index: visibleItems().indexOf(item), href: a.href
				});
			} else {
				var index = taxPreviews(card).indexOf(a);
				saveReturnContext({
					path: effectivePath, type: 'card', cardIndex: taxCards().indexOf(card),
					previewIndex: index >= 0 ? index : null, href: a.href
				});
			}
		}, true);

		/* ---- Zen mode and intrinsic widths ---------------------------------
		   Widths are measured in layout space, independent of a running slide.
		   Cache only content metrics. A viewport change alters the available
		   space, not the intrinsic width of every table and line of code. */
		var root = document.documentElement;
		var zenMedia = window.matchMedia('(min-width: 768px)');
		var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
		var zenActive = root.classList.contains('zen') && zenMedia.matches;
		var intrinsic = new WeakMap();
		var layoutFrame = 0;
		var zenAnimTimer = 0;

		function setZen(on) {
			zenActive = on;
			root.classList.toggle('zen', on);
			document.querySelectorAll('[data-home-rail]').forEach(function (rail) {
				rail.inert = on;
			});
			try {
				sessionStorage.setItem('tokiwa.zen', on ? '1' : '0');
			} catch (err) {}
		}

		function revealRail() {
			if (zenActive) { window.tokiwaToggleZen(); }
		}

		function measureZenBounds() {
			var pane = untransformedBounds(document.querySelector('[data-home-main]'));
			var rail = untransformedBounds(document.querySelector('header[data-home-rail]'));
			return {
				shift: pane.left + pane.width / 2 - window.innerWidth / 2,
				limit: pane.right - rail.left
			};
		}

		/* A single hidden host preserves the theme's padding and typography.
		   Group all tables by measurement phase to avoid a forced layout per
		   cell or per table. Never reset the live table to measure it. */
		function prepareTable(table, host) {
			var clone = table.cloneNode(true);
			clone.removeAttribute('id');
			clone.querySelectorAll('[id]').forEach(function (el) {
				el.removeAttribute('id');
			});
			clone.classList.remove('tbl-fit', 'tbl-flat', 'tbl-oneline', 'tbl-spread');
			clone.style.cssText = 'table-layout:auto; width:1px; max-width:none;';
			/* fitTable() only assigns widths to cells on the first row. */
			if (clone.rows[0]) {
				Array.from(clone.rows[0].cells).forEach(function (cell) {
					cell.style.width = '';
				});
			}
			host.appendChild(clone);
			return { table: table, copy: clone, size: {} };
		}

		function measureTables(tables) {
			if (!tables.length) { return; }
			var host = document.createElement('div');
			host.className = 'c-rich-text';
			host.setAttribute('aria-hidden', 'true');
			host.style.cssText = 'position:absolute; left:-9999px; top:0; visibility:hidden;' +
				'pointer-events:none; contain:layout style paint;';
			var jobs = tables.map(function (table) { return prepareTable(table, host); });
			document.body.appendChild(host);
			try {
				jobs.forEach(function (job) {
					var copy = job.copy;
					job.size.min = copy.getBoundingClientRect().width;
					var cells = copy.rows[0] ? Array.from(copy.rows[0].cells) : [];
					var widths = cells.map(c => c.getBoundingClientRect().width);
					var total = widths.reduce(function (sum, w) { return sum + w; }, 0);
					job.size.columns = widths.map(function (w) {
						return total ? (100 * w / total) + '%' : '';
					});
				});
				/* Reuse the final CSS rules instead of writing every cell. */
				jobs.forEach(function (job) { job.copy.classList.add('tbl-oneline'); });
				jobs.forEach(function (job) {
					job.size.header = job.copy.getBoundingClientRect().width;
				});
				jobs.forEach(function (job) { job.copy.classList.add('tbl-flat'); });
				jobs.forEach(function (job) {
					job.size.max = job.copy.getBoundingClientRect().width;
					intrinsic.set(job.table, job.size);
				});
			} finally {
				host.remove();
			}
		}

		/* code already has width:max-content, including its line-number gutter.
		   Add the pre's own insets without changing the live scroll container. */
		function measureCode(figures) {
			figures.forEach(function (fig) {
				var code = fig.querySelector('pre.tm-code > code');
				if (!code) { return; }
				var style = getComputedStyle(code.parentElement);
				var box = code.getBoundingClientRect();
				var max = box.width +
					parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) +
					parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
				if (max <= 0) { return; }
				intrinsic.set(fig, { max: Math.ceil(max), code: code, box: box });
			});
		}

		function fitTable(table, size, width, spread) {
			var fixed = size.min > width + 0.5;
			var flat = size.max <= width + 0.5;
			var wasFixed = table.classList.contains('tbl-fit');
			table.classList.toggle('tbl-spread', spread);
			table.classList.toggle('tbl-fit', fixed);
			table.classList.toggle('tbl-flat', flat);
			table.classList.toggle('tbl-oneline', !flat && size.header <= width + 0.5);
			if ((fixed || wasFixed) && table.rows[0]) {
				Array.from(table.rows[0].cells).forEach(function (cell, i) {
					cell.style.width = fixed ? size.columns[i] || '' : '';
				});
			}
		}

		/* A list item or quotation can be narrower than the article. Align
		   normal blocks to their container and spread around the pane centre. */
		function contentBox(node) {
			var parent = node.parentElement;
			var box = parent.getBoundingClientRect();
			var style = getComputedStyle(parent);
			var left = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
			var width = box.right - left - parseFloat(style.borderRightWidth) -
				parseFloat(style.paddingRight);
			var body = node.closest('.c-rich-text');
			var article = body === parent ? box : body.getBoundingClientRect();
			return { width: width, center: article.left + article.width / 2 - left };
		}

		/* Read the entire article before writing widths. Very tall blocks
		   ride the pane without allocating another full-height effect layer. */
		function collectFits(animate) {
			var boxes = new Map();
			var tables = [];
			var figures = [];
			var items = [];
			var nodes = document.querySelectorAll('.c-rich-text table, .c-rich-text .tm-figure');
			nodes.forEach(function (node) {
				var rect = node.getBoundingClientRect();
				if (!rect.width) { return; }
				var table = node.tagName === 'TABLE';
				var parent = node.parentElement;
				if (!boxes.has(parent)) { boxes.set(parent, contentBox(node)); }
				var box = boxes.get(parent);
				if (box.width <= 0) { return; }
				if (!intrinsic.has(node)) {
					(table ? tables : figures).push(node);
				}
				items.push({
					node: node, table: table, available: box.width, width: rect.width,
					center: box.center, top: rect.top, bottom: rect.bottom,
					near: !!animate && rect.bottom > 0 && rect.top < window.innerHeight &&
						rect.height <= window.innerHeight * 2
				});
			});
			measureCode(figures);
			measureTables(tables);
			return items;
		}

		/* Row height can change unevenly as individual cells wrap. Anchor a
		   glyph on the reading line when possible, without changing selection. */
		function cellAnchor(row, box, line) {
			if (box.top > line || box.bottom < line) { return null; }
			const x = (Math.max(0, box.left) + Math.min(window.innerWidth, box.right)) / 2;
			const caret = document.caretPositionFromPoint?.(x, line);
			const legacy = !caret && document.caretRangeFromPoint?.(x, line);
			const node = caret?.offsetNode || legacy?.startContainer;
			if (!node || node.nodeType !== 3 || !node.length || !row.contains(node)) {
				return null;
			}
			const offset = Math.min(node.length - 1, caret?.offset ?? legacy.startOffset);
			const glyph = document.createRange();
			glyph.setStart(node, offset);
			glyph.setEnd(node, offset + 1);
			const rect = glyph.getBoundingClientRect();
			if (!rect.height || line < rect.top - 6 || line > rect.bottom + 6) { return null; }
			return { node: glyph, fraction: 0, y: rect.top };
		}

		/* Use the enclosing row for non-text content. Above the reading line,
		   the last table's bottom accounts for all preceding reflows. */
		function readingAnchor(items) {
			var line = Math.min(96, window.innerHeight * .18);
			var anchor = null;
			for (var item of items) {
				if (!item.table || item.top > line) { continue; }
				if (item.bottom <= line) {
					anchor = { node: item.node, fraction: 1, y: item.bottom };
					continue;
				}
				var rows = item.node.rows;
				var low = 0, high = rows.length;
				while (low < high) {
					var mid = (low + high) >>> 1;
					if (rows[mid].getBoundingClientRect().bottom <= line) { low = mid + 1; }
					else { high = mid; }
				}
				if (low === rows.length) {
					return { node: item.node, fraction: 1, y: item.bottom };
				}
				var row = rows[low];
				var box = row.getBoundingClientRect();
				var glyph = cellAnchor(row, box, line);
				if (glyph) { return glyph; }
				var y = Math.max(line, box.top);
				return { node: row, fraction: box.height ? (y - box.top) / box.height : 0, y: y };
			}
			return anchor;
		}

		var skipCode = CSS.supports('contain-intrinsic-size', 'auto 1px auto 1px');
		function applyFits(items, bounds) {
			var changed = [];
			items.forEach(function (item) {
				var node = item.node;
				var size = intrinsic.get(node);
				if (!size && (item.table || bounds)) { return; }
				var available = item.available;
				var spread = !!bounds && size.max > available + 0.5;
				var width = spread ? Math.min(size.max, bounds.limit) : available;
				if (item.table) { width = Math.min(size.max, width); }
				var inset = spread ? item.center - width / 2 : (available - width) / 2;
				/* Font, image and content invalidation also drop this layout. */
				if (size && size.width === width && size.inset === inset &&
					size.spread === spread && Math.abs(item.width - width) < .5) { return; }
				if (size) {
					size.width = width;
					size.inset = inset;
					size.spread = spread;
				}
				if (item.table) {
					fitTable(node, size, width, spread);
				} else {
					node.classList.toggle('code-spread', spread);
					/* Only skip the token rows. The scroll container must retain
					   its full range and the same height, even far off screen. */
					if (skipCode && size && size.code.childElementCount &&
						!size.code.style.contentVisibility) {
						var box = size.box;
						size.code.style.containIntrinsicSize =
							'auto ' + box.width + 'px auto ' + box.height + 'px';
						size.code.style.contentVisibility = 'auto';
					}
				}
				/* Commit final geometry once, including the cell wrapping rules. */
				node.style.marginLeft = inset + 'px';
				node.style.width = width + 'px';
				if (item.near && Math.abs(width - item.width) > 0.5) {
					changed.push({ node: node, extra: width - item.width, inset: inset });
				}
			});
			return changed;
		}

		/* The browser may already have anchored the document. Correct only
		   the residual displacement after all tables have reached final width. */
		function keepReadingPosition(anchor) {
			if (!anchor) { return; }
			var box = anchor.node.getBoundingClientRect();
			var delta = box.top + box.height * anchor.fraction - anchor.y;
			if (Math.abs(delta) > .5 / (window.devicePixelRatio || 1)) {
				window.scrollBy({ top: delta, behavior: 'instant' });
			}
		}

		var spreadEffects = [];
		function stopSpread() {
			spreadEffects.forEach(function (effect) { effect.cancel(); });
			spreadEffects.length = 0;
		}

		/* The pane supplies horizontal motion. Reveal the extra width around
		   the original container, even inside indented lists and quotations.
		   A narrowing block already has its final edges, so only fade it in. */
		function revealSpread(changed) {
			if (!Element.prototype.animate) { return; }
			changed.forEach(function (item) {
				var from = { opacity: .74 };
				var to = { opacity: 1 };
				if (item.extra > 0) {
					var left = Math.min(item.extra, Math.max(0, -item.inset));
					var right = item.extra - left;
					from.clipPath = 'inset(0 ' + right + 'px 0 ' + left + 'px)';
					to.clipPath = 'inset(0 0 0 0)';
				}
				spreadEffects.push(clock.animate(item.node, [from, to], {
					duration: item.extra > 0 ? 300 : 160, easing: 'cubic-bezier(.25,.65,.3,1)'
				}));
			});
		}

		/* Code-block scroll indicator — the themed 8px auto-hiding bar that
		   replaces the hidden native scrollbar (see code-theme.html + DESIGN.md
		   §11). The native bar is display:none (a styled ::-webkit-scrollbar
		   would draw a classic, always-visible bar that reserves ~8px and
		   disables Chromium's overlay auto-hide), so this is the only way to
		   get BOTH the theme's colours and auto-hide. A single capture-phase
		   scroll listener survives tm-highlight's DOM rebuilds and SPA swaps
		   (scroll doesn't bubble, but it does capture); mouseover gives hover
		   feedback; the bar fades out after SCROLL_FADE idle. The thumb's
		   size / position come from the pre's scroll position on every event,
		   so nothing needs re-measuring on resize. */
		(function () {
			var SCROLL_FADE = 1200;
			function ensureBar(fig) {
				if (!fig._scrollBar) {
					var bar = document.createElement('div');
					bar.className = 'tm-scrollbar';
					bar.innerHTML = '<div class="tm-scrollbar-thumb"></div>';
					fig.appendChild(bar);
					fig._scrollBar = bar;
					bar.addEventListener('pointerdown', function (e) {
						startDrag(fig, bar, e);
					});
				}
				return fig._scrollBar;
			}
			function canScroll(pre) {
				return !!(pre && pre.scrollWidth > pre.clientWidth + 1);
			}
			/* Drag the thumb to scroll the pre horizontally. The bar is only
			   draggable while visible (pointer-events:auto, see code-theme.html)
			   and only for a block that can scroll. Pressing on the thumb keeps
			   the grab point; pressing on the track jumps (the thumb centres
			   under the pointer). Each scrollLeft write fires a scroll event, so
			   showBar redraws the thumb and keeps the fade timer alive — no
			   extra redraw is needed here. */
			function startDrag(fig, bar, e) {
				var pre = fig.querySelector('pre.tm-code');
				if (!canScroll(pre)) {
					return;
				}
				e.preventDefault();
				showBar(fig, pre); /* re-show + reset the fade while dragging */
				var rect = bar.getBoundingClientRect();
				var thumb = bar.firstChild;
				var thumbLeft = parseFloat(thumb.style.left) || 0;
				var thumbW = parseFloat(thumb.style.width) || 0;
				var grabOffset = (e.clientX - rect.left) - thumbLeft;
				if (grabOffset < 0 || grabOffset > thumbW) {
					grabOffset = thumbW / 2; /* track press → centre the thumb */
				}
				var travel = Math.max(1, rect.width - thumbW);
				var range = pre.scrollWidth - pre.clientWidth;
				function move(ev) {
					var x = (ev.clientX - rect.left - grabOffset) / travel;
					pre.scrollLeft = x * range;
				}
				function up() {
					window.removeEventListener('pointermove', move);
					window.removeEventListener('pointerup', up);
					window.removeEventListener('pointercancel', up);
				}
				window.addEventListener('pointermove', move);
				window.addEventListener('pointerup', up);
				window.addEventListener('pointercancel', up);
				move(e);
			}
			function showBar(fig, pre) {
				var bar = ensureBar(fig);
				if (!canScroll(pre)) {
					clearTimeout(fig._scrollFade);
					bar.classList.remove('is-visible');
					return;
				}
				var span = bar.getBoundingClientRect().width;
				var width = Math.max(24, (pre.clientWidth / pre.scrollWidth) * span);
				var progress = pre.scrollLeft / (pre.scrollWidth - pre.clientWidth);
				var thumb = bar.firstChild;
				thumb.style.width = width + 'px';
				thumb.style.left = progress * (span - width) + 'px';
				bar.classList.add('is-visible');
				clearTimeout(fig._scrollFade);
				fig._scrollFade = setTimeout(function () {
					bar.classList.remove('is-visible');
				}, SCROLL_FADE);
			}
			function buildAll() {
				var figs = document.querySelectorAll('.tm-figure');
				for (var i = 0; i < figs.length; i++) {
					ensureBar(figs[i]);
				}
			}
			document.addEventListener('scroll', function (e) {
				var fig = e.target && e.target.closest ? e.target.closest('.tm-figure') : null;
				if (fig) {
					showBar(fig, fig.querySelector('pre.tm-code'));
				}
			}, true);
			document.addEventListener('mouseover', function (e) {
				var fig = e.target && e.target.closest ? e.target.closest('.tm-figure') : null;
				if (!fig) {
					return;
				}
				/* only pulse when entering the block (relatedTarget outside it),
				   so moving over children doesn't keep resetting the fade */
				var rel = e.relatedTarget;
				if (rel && rel.closest && rel.closest('.tm-figure') === fig) {
					return;
				}
				var pre = fig.querySelector('pre.tm-code');
				if (canScroll(pre)) {
					showBar(fig, pre);
				}
			}, true);
			/* Hidden bars read fresh geometry on hover or scroll. Recheck
			   only the visible thumbs when a resize or slide completes. */
			window.tokiwaRefreshCodeScrollbars = function () {
				document.querySelectorAll('.tm-scrollbar.is-visible').forEach(function (bar) {
					var fig = bar.closest('.tm-figure');
					showBar(fig, fig.querySelector('pre.tm-code'));
				});
			};
			buildAll();
		})();
		function finishZen() {
			clearTimeout(zenAnimTimer);
			root.classList.remove('zen-anim');
			stopSpread();
			window.tokiwaRefreshCodeScrollbars();
			document.dispatchEvent(new Event('tokiwa:layout'));
		}

		function fitContent(nextZen, animate) {
			var toggle = typeof nextZen === 'boolean';
			if (toggle && layoutFrame) {
				cancelAnimationFrame(layoutFrame);
				layoutFrame = 0;
			}
			var on = toggle ? nextZen : zenActive;
			var bounds = on ? measureZenBounds() : null;
			var title = toggle && window.tokiwaTitle && window.tokiwaTitle.capture(animate, bounds);
			var items = collectFits(animate);
			var anchor = toggle && (!title || title.top < 0) && readingAnchor(items);
			if (title && !anchor && title.top < 0) {
				anchor = { node: title.article, fraction: 0, y: title.top };
			}
			if (bounds) {
				root.style.setProperty('--zen-shift', bounds.shift + 'px');
				root.style.setProperty('--tbl-spread-max', bounds.limit + 'px');
			}
			if (toggle) {
				clearTimeout(zenAnimTimer);
				stopSpread();
				root.classList.toggle('zen-anim', !!animate);
				setZen(on);
			}
			var changed = applyFits(items, bounds);
			keepReadingPosition(anchor);
			if (toggle) { window.tokiwaNotes?.refresh(); }
			if (title) { window.tokiwaTitle.play(title); }
			if (animate) {
				revealSpread(changed);
				/* The longest transition is 300 ms. A fresh toggle supersedes
				   this callback, even when the previous motion reverses. */
				zenAnimTimer = setTimeout(finishZen, settings.zenDuration);
			} else if (!root.classList.contains('zen-anim')) {
				window.tokiwaRefreshCodeScrollbars();
				if (toggle) { document.dispatchEvent(new Event('tokiwa:layout')); }
			}
		}

		function scheduleFit() {
			if (layoutFrame) { return; }
			layoutFrame = requestAnimationFrame(function () {
				layoutFrame = 0;
				if (zenActive && !zenMedia.matches) {
					fitContent(false, false);
				} else {
					fitContent();
				}
			});
		}

		function forgetSize(node) {
			var size = intrinsic.get(node);
			if (size && size.code) {
				size.code.style.contentVisibility = '';
				size.code.style.containIntrinsicSize = '';
			}
			intrinsic.delete(node);
		}

		function invalidateMetrics() {
			document.querySelectorAll('.tm-figure').forEach(forgetSize);
			intrinsic = new WeakMap();
			scheduleFit();
		}

		/* TextMate and KaTeX can complete after load. Observe content, never
		   the style/class changes the fitter writes. Closed details have no
		   measurable box until they are opened. */
		function watchContent() {
			var article = document.querySelector('article .c-rich-text');
			if (!article) { return; }
			var observer = new MutationObserver(function (changes) {
				var dirty = false;
				changes.forEach(function (change) {
					var el = change.target;
					if (el.nodeType !== 1) { el = el.parentElement; }
					var block = el && el.closest('table, .tm-figure');
					if (!block) { return; }
					forgetSize(block);
					dirty = true;
				});
				if (dirty) { scheduleFit(); }
			});
			observer.observe(article, { childList: true, characterData: true, subtree: true });
			article.addEventListener('toggle', scheduleFit, true);
			article.addEventListener('load', function (e) {
				var table = e.target.closest('table');
				if (table) {
					intrinsic.delete(table);
					scheduleFit();
				}
			}, true);
			if (document.fonts) {
				document.fonts.addEventListener('loadingdone', invalidateMetrics);
				if (document.fonts.status === 'loading') {
					document.fonts.ready.then(invalidateMetrics);
				}
			}
		}

		window.tokiwaFitContent = fitContent;
		window.tokiwaToggleZen = function () {
			if (!zenMedia.matches) { return; }
			if (objects) { objects.release(); }
			if (!zenActive && inNav()) { cancelPreview(); }
			fitContent(!zenActive, !reduceMotion.matches);
		};
		if (root.classList.contains('zen')) { setZen(zenActive); }
		watchContent();
		window.addEventListener('resize', scheduleFit);

		/* ---- vim input dispatch (keyboard & mouse) ------------------------
		   The global keydown / keyup / resize handlers that run the engine:
		   IME-safe key capture (e.isComposing / keyCode 229), leader keys,
		   j/k/G/h/l/Enter/gg, ,/. pager, / search, Esc / Ctrl+C exit. The mouse
		   is fully independent — vim state is remembered, no pointer event
		   exits it. */
		function finishGLeader(e, key, rawKey) {
			resetLeader();
			if (rawKey === 'g') { /* gg: jump to the first */
				e.preventDefault();
				enterVim();
				if (isReading() && !inNav()) {
					if (objects) { objects.jump('first'); }
					readScrollTo('top');
				} else {
					activeCursor().jump('first');
					previewSelectedNav();
				}
				return;
			}
			var target = routes[key];
			if (!target) {
				return;
			}
			e.preventDefault();
			var path = normalizePath(target);
			if (isFirstLevel()) {
				previewNavTo(path, false);
			} else {
				location.assign(target);
			}
		}

		function stopMotion(released) {
			if (objects && listDir) { objects.finish(released); }
			heldKey = '';
			readStop(released);
			listRepeatStop();
		}

		function startMotion(e, key) {
			e.preventDefault();
			if (e.repeat) { return; }
			stopMotion();
			enterVim();
			heldKey = key;
			var step = key === 'j' || key === 'd' ? 1 : -1;
			var fast = key === 'd' || key === 'u';
			if (isReading() && (fast || (!objects && !inNav()))) {
				if (objects) { objects.release(); }
				readStart(step, fast ? READ_FAST : 1);
			} else if (listMove(step)) {
				listRepeatStart(step);
			}
		}

		function handleNavigation(e, key, rawKey) {
			if (objects && (key === 'enter' || key === 'l')) {
				const item = objects.current();
				if (item && key === 'enter' && !e.target.closest('a, button, summary')) {
					if (!e.repeat && window.tokiwaImages?.open(item)) {
						e.preventDefault();
						stopInput();
						return;
					}
				}
				if (item && item.matches('details')) {
					if (e.target.closest('a, button, summary') && key === 'enter') { return; }
					e.preventDefault();
					if (!e.repeat) { item.open = !item.open; }
					return;
				}
			}
			if (rawKey === 'G') { /* shift+g: jump to the last */
				e.preventDefault();
				enterVim();
				if (isReading() && !inNav()) {
					if (objects) { objects.jump('last'); }
					readScrollTo('bottom');
				} else {
					activeCursor().jump('last');
					previewSelectedNav();
				}
			} else if (key === 'l') { /* right / in: nav → page, card → previews, leaf → open */
				e.preventDefault();
				enterVim();
				if (inNav()) {
					navOpen();
				} else if (isTaxonomy() && cardCursor.current() && !previewCursor.current()) {
					taxDescend();
				} else if (isTaxonomy() && previewCursor.current()) {
					taxOpen(); /* leaf: open the preview */
				} else if (listCursor.current()) {
					openActive(); /* leaf: open the post */
				}
			} else if (key === 'h') { /* left / out: preview → card, leaf/term → back, list/card → nav */
				e.preventDefault();
				if (objects) { objects.clear(); objects = null; }
				enterVim();
				if (inNav()) {
					/* already at the leftmost pane */
				} else if (isTaxonomy() && previewCursor.current()) {
					taxAscend();
				} else if (returnToSource()) {
					/* on a leaf / term page reached from a list or card: h goes back
					   to that page and restores the cursor there (returnToSource
					   handled the navigation; no navEnter) */
				} else {
					navEnter();
				}
			} else if (e.code === 'Comma' || e.code === 'Period') {
				/* prev / next navigation. On an ARTICLE, ，/。 move between the
				   previous/next posts — the footer's left/right arrows, which thread
				   the articles in date order like a threaded tree's leaves (，/,
				   = older, 。/. = newer). On home & posts the same physical keys
				   page the pager instead. Matched on the PHYSICAL key (e.code), not
				   e.key: with a Chinese IME active the , and . keys emit ，。 through
				   e.key, which would never match; e.code reports the keyboard
				   position regardless of IME. */
				var dir = e.code === 'Comma' ? 'prev' : 'next';
				var articleLink = document.querySelector('[data-article-' + dir + ']');
				if (articleLink) {
					e.preventDefault();
					enterVim();
					articleLink.click();
				} else {
					var pager = document.querySelector('[data-home-pager]');
					var pageLink = pager ? pager.querySelector('[data-home-' + dir + ']') : null;
					var pageLi = pageLink ? pageLink.closest('li') : null;
					if (pageLink && pageLi && !pageLi.classList.contains('disabled')) {
						e.preventDefault();
						enterVim();
						pageLink.click();
					}
				}
			} else if (key === '/' && !inNav()) { /* focus the site search box */
				var search = document.getElementById('searchInput');
				if (search) {
					e.preventDefault();
					exitVim();
					revealRail();
					search.focus();
				}
			} else if (key === 'enter' && (listCursor.current() || isTaxonomy() || inNav())) {
				if (e.target.closest && e.target.closest('[data-home-pager]')) { return; }
				e.preventDefault();
				if (inNav()) {
					navOpen();
				} else if (isTaxonomy()) {
					taxOpen();
				} else {
					openActive();
				}
			} else if (key === 'escape') {
				if (inNav()) {
					cancelPreview();
				} else if (isTaxonomy()) {
					previewRequestId++;
					taxExit();
				} else {
					previewRequestId++;
					exitVim();
				}
			}
		}

		window.addEventListener('keydown', function (e) {
			if (e.defaultPrevented || e.target.closest?.('dialog[open], .tk-find')) { return; }
			var t = e.target;
			var tag = t && t.tagName ? t.tagName.toLowerCase() : '';
			if (tag === 'input' || tag === 'textarea' || tag === 'select' ||
				(t && t.isContentEditable)) {
				return; /* typing — never hijack */
			}
			/* IME composition (e.g. Chinese pinyin): skip so vim never acts on
			   half-composed input. When an IME is merely enabled but not composing,
			   e.key still reports the physical key, so vim works normally. */
			if (e.isComposing || e.keyCode === 229) {
				return;
			}
			var rawKey = e.key;
			var key = rawKey.toLowerCase();

			/* Text selection takes precedence over the Vim exit shortcut. */
			if (e.ctrlKey && !e.shiftKey && !e.altKey && key === 'c' &&
				document.body.classList.contains('vim-nav')) {
				var selection = window.getSelection();
				if (selection && !selection.isCollapsed) { return; }
				e.preventDefault();
				if (inNav()) { cancelPreview(); }
				exitVim();
				return;
			}

			if (e.ctrlKey || e.metaKey || e.altKey) {
				resetLeader();
				resetZLeader();
				return;
			}

			if (e.repeat && (rawKey === 'g' || rawKey === 'z')) { return; }
			if (leader) {
				finishGLeader(e, key, rawKey);
				return;
			}

			/* za: toggle the TOC (z-leader). The state persists across articles
			   in this tab, so the choice carries to the next article too. */
			if (zLeader) {
				resetZLeader();
				if (key === 'a') {
					e.preventDefault();
					if (window.tokiwaToggleToc) {
						window.tokiwaToggleToc();
					}
					return;
				}
				/* zz: toggle zen mode (desktop). A held z's repeats are ignored so
				   a toggle needs a deliberate second press. */
				if (key === 'z' && !e.repeat) {
					e.preventDefault();
					if (window.tokiwaToggleZen) {
						window.tokiwaToggleZen();
					}
					return;
				}
				/* any other key after z just does its normal thing below */
			}

			if (window.tokiwaSearch?.handle(e)) {
				stopInput();
				e.preventDefault();
				return;
			}
			if (!inNav() && window.tokiwaFind?.handle(e)) {
				e.preventDefault();
				return;
			}

			if (rawKey === 'o' && !e.repeat && !e.shiftKey && isReading() && !inNav()) {
				e.preventDefault();
				if (objects) {
					exitVim();
				} else {
					stopMotion();
					enterVim();
					objects = createObjectCursor(document.querySelector('article .c-rich-text'));
				}
				return;
			}

			/* Reload the committed URL. The existing pagehide handler saves
			   the original selection even while a section is being previewed. */
			if (rawKey === 'r' && !e.shiftKey && !e.repeat) {
				e.preventDefault();
				stopMotion();
				location.reload();
				return;
			}

			/* lowercase g starts the leader (gg = first row); shift+G = last row */
			if (rawKey === 'g' && !e.repeat) {
				leader = true;
				clearTimeout(leaderTimer);
				leaderTimer = setTimeout(resetLeader, 1200);
				e.preventDefault(); /* dead key until the second press */
				return;
			}

			/* lowercase z starts the z-leader (za = toggle the TOC) */
			if (rawKey === 'z' && !e.repeat) {
				zLeader = true;
				clearTimeout(zLeaderTimer);
				zLeaderTimer = setTimeout(resetZLeader, 1200);
				e.preventDefault(); /* dead key until the second press */
				return;
			}

			if (key === 'j' || key === 'k' ||
				((key === 'd' || key === 'u') && isReading())) {
				startMotion(e, key);
				return;
			}
			handleNavigation(e, key, rawKey);
		}, true);

		/* During a reversal the previous key can be released last. */
		window.addEventListener('keyup', function (e) {
			if (heldKey && e.key.toLowerCase() === heldKey) { stopMotion(true); }
		}, true);

		/* Switching tabs during a hold can send keyup to a different window. */
		function stopInput() {
			stopMotion();
			if (objects) { objects.release(); }
			resetLeader();
			resetZLeader();
		}
		window.addEventListener('blur', stopInput);
		window.addEventListener('pagehide', stopInput);
		window.tokiwaFind?.start(stopInput, node => objects?.sync(node));

		/* A font load can change the active card just as a resize can. */
		taxonomyCards.onLayout = function () {
			var card = cardCursor.current();
			if (card && card.isConnected) { syncTagPill(card, taxMeasureBounds(card)); }
		};

		if (isFirstLevel()) {
			previewCache[committedPath] = readPane(document, committedPath);
		}
		wireNavClicks();
		updateNavCurrent();
		window.tokiwaPrefetchFirstLevel = prefetchFirstLevel;
	}

	/* Article ordered lists: hang the text so the marker↔text gap stays
	   constant whatever the digit count. The number sits at the column line
	   (left: 0); the text indent = the widest number's width + --list-gap.
	   A 1-digit list uses the base --list-gutter; a list with ≥10 items needs
	   one more value, measured from its widest "N." label and set per-list on
	   --ol-indent (real lists never reach 3 digits). Runs at load, after fonts
	   load, and on resize. */
	var articleLists = (function () {
		/* measure an li's marker↔text gap: the first line's text left minus the
		   marker's right edge (the marker is an absolute ::before at left: 0) */
		function measureGap(li) {
			var cs = getComputedStyle(li, '::before');
			var markerRight = li.getBoundingClientRect().left + parseFloat(cs.left) + parseFloat(cs.width);
			var child = li.firstChild;
			while (child) {
				if (child.nodeType === 3 && child.textContent.trim()) {
					var rr = document.createRange();
					rr.selectNodeContents(child);
					var rc = rr.getClientRects();
					if (rc.length) {
						return rc[0].left - markerRight;
					}
				}
				child = child.nextSibling;
			}
			return null;
		}
		function sizeOls() {
			document.querySelectorAll('.c-rich-text ol').forEach(function (ol) {
				/* a list split by a paragraph becomes several <ol>s; Hugo marks
				   the continuations with start="N". The base CSS resets the
				   counter to 0 on every ol, which would restart a continuation
				   at 1 — so pin the counter to start − 1 (the first li's
				   counter-increment then shows start). Idempotent: re-reads the
				   attribute every run. */
				var start = parseInt(ol.getAttribute('start'), 10);
				if (!isNaN(start) && start > 1) {
					ol.style.setProperty('counter-reset', 'tokiwa-ol ' + (start - 1));
				} else {
					ol.style.removeProperty('counter-reset');
				}
				var items = ol.children;
				var n = items.length; /* the largest counter value */
				var first = items[0];
				if (!first) {
					return;
				}
				/* reset to the base indent first, so we always measure the
				   natural "1." gap — sizeOls runs more than once (load +
				   fonts.ready + resize), and a stale --ol-indent would compound */
				ol.style.removeProperty('--ol-indent');
				if (n < 10) {
					/* 1-digit: the CSS base indent already gives the right gap */
					return;
				}
				/* the gap the list's "1." currently gets (base indent) */
				var gap = measureGap(first);
				/* measure the widest label "N." at the counter's font */
				var cs = getComputedStyle(first);
				var probe = document.createElement('span');
				probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;' +
					'white-space:nowrap;font-weight:600;font-family:' + cs.fontFamily + ';' +
					'font-size:' + cs.fontSize + ';';
				document.body.appendChild(probe);
				probe.textContent = String(n) + '.';
				var w = probe.getBoundingClientRect().width;
				document.body.removeChild(probe);
				ol.style.setProperty('--ol-indent', (w + (gap !== null ? gap : 10.6)) + 'px');
			});
		}
		function boot() {
			sizeOls();
			if (document.fonts && document.fonts.ready) {
				document.fonts.ready.then(sizeOls);
			}
			window.addEventListener('resize', sizeOls);
		}
		return { boot: boot };
	})();

	/* Bring keyboard focus into the page so the vim keys work immediately. The
	   embedded browser (VS Code webview) keeps focus on the editor until the
	   user clicks inside; focusing the body claims the keyboard without
	   disturbing the search box (which only takes focus when clicked). */
	function focusPage() {
		function focusBody() {
			if (document.activeElement && document.activeElement !== document.body) { return; }
			if (document.body) {
				document.body.setAttribute('tabindex', '-1');
				document.body.focus({ preventScroll: true });
			}
		}
		if (document.readyState === 'loading') {
			document.addEventListener('DOMContentLoaded', focusBody);
		} else {
			focusBody();
		}
		window.addEventListener('load', focusBody);
	}

	/* Boot the current page's machinery. The one-screen (home / posts / term)
	   and taxonomy-card (tags / categories / series) modules run once at load;
	   the nav live-preview re-boots them after swapping in new content. */
	function startPage() {
		if (document.body.classList.contains('home-one-screen')) {
			oneScreenPage.boot();
		} else if (document.querySelector('[data-taxonomy-cards] > section')) {
			taxonomyCards.boot();
		}
		articleLists.boot(); /* size ol indents by digit width (articles) */
		window.tokiwaFitContent(); /* fit tables + code blocks to the pane (pre-paint) */
		window.tokiwaLoadNavigation();
		/* first open: warm the preview cache so nav j/k/gg/G move instantly */
		if (window.tokiwaPrefetchFirstLevel) {
			window.tokiwaPrefetchFirstLevel();
		}
	}

	/* The aside's RSS icon is a copy button, not a link: clicking fetches the
	   site's RSS XML and writes it to the clipboard (it never navigates).
	   Delegated on document so it survives the nav live-preview swaps (the
	   aside itself is never swapped, but delegation is robust). */
	function connectFeed() {
		/* the "Copied!" burst at the icon's top-right: the label pops in
		   suddenly, rises a short distance, then explodes into particles. Pure
		   presentation — every node is removed when its animation finishes. The
		   embedded webview can throttle animation-finish events, so a particle
		   whose finish never fires would otherwise snap back (fill:none) to a
		   solid green dot at its spawn point. Two guards prevent that: every
		   animation ends with `fill: 'forwards'` (a finished-but-not-removed
		   node stays invisible at its end state, never a visible dot), and a
		   sweep timer removes any stragglers/toast after the longest duration
		   regardless of whether finish ever fired. */
		function rssToast(btn) {
			var old = btn.querySelector('.rss-toast');
			if (old) { old.remove(); }
			var toast = document.createElement('span');
			toast.className = 'rss-toast';
			toast.textContent = 'Copied!';
			btn.appendChild(toast);
			if (matchMedia('(prefers-reduced-motion: reduce)').matches || !toast.animate) {
				setTimeout(function () { toast.remove(); }, 1000);
				return;
			}

			/* rise first (sudden, no fade-in), then burst */
			var rise = clock.animate(toast, [
				{ transform: 'translate(0,0)' },
				{ transform: 'translate(0,-14px)' }
			], { duration: 300, easing: 'ease-out', fill: 'forwards' });
			rise.onfinish = function () {
				var rect = toast.getBoundingClientRect();
				var cx = rect.left + rect.width / 2;
				var cy = rect.top + rect.height / 2;
				var count = 14;
				for (var i = 0; i < count; i++) {
					/* IIFE so each particle keeps its own duration/closure */
					(function () {
						var p = document.createElement('span');
						p.className = 'rss-particle';
						var angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
						var dist = 16 + Math.random() * 26;
						var dx = Math.cos(angle) * dist;
						var dy = Math.sin(angle) * dist - 8; /* bias upward */
						p.style.left = cx + 'px';
						p.style.top = cy + 'px';
						document.body.appendChild(p);
						var dur = 480 + Math.random() * 220;
						var anim = clock.animate(p, [
							{ transform: 'translate(0,0) scale(1)', opacity: 1 },
							{
								transform: 'translate(' + dx.toFixed(1) + 'px,' +
									dy.toFixed(1) + 'px) scale(0.1)',
								opacity: 0
							}
						], { duration: dur, easing: 'cubic-bezier(0.12, 0.7, 0.3, 1)', fill: 'forwards' });
						anim.onfinish = function () {
							p.remove();
						};
						/* fallback: guaranteed removal if finish never fires */
						setTimeout(function () {
							if (p.parentNode) { p.remove(); }
						}, dur + 300);
					})();
				}
				/* the label itself bursts away too */
				var burst = clock.animate(toast, [
					{ transform: 'translate(0,-14px) scale(1)', opacity: 1 },
					{ transform: 'translate(0,-24px) scale(1.8)', opacity: 0 }
				], { duration: 420, easing: 'ease-out', fill: 'forwards' });
				burst.onfinish = function () {
					toast.remove();
				};
				setTimeout(function () {
					if (toast.parentNode) { toast.remove(); }
				}, 420 + 300);
			};
			/* last resort: if even the rise's finish never fires, drop the toast
			   (longest rise 300 + max particle 700 + burst 420 + slack) */
			setTimeout(function () {
				if (toast.parentNode) { toast.remove(); }
			}, 300 + 700 + 420 + 300);
		}

		/* Expose the burst so the code-block copy buttons (tm-highlight) can
		   reuse the same "Copied!" toast — single source of the effect. */
		window.tokiwaCopyBurst = rssToast;

		document.addEventListener('click', function (e) {
			var el = e.target;
			var btn = el && el.closest ? el.closest('[data-rss-copy]') : null;
			if (!btn) {
				return;
			}
			e.preventDefault();
			var url = btn.getAttribute('data-rss-url') || '/index.xml';
			var flash = function (ok) {
				btn.classList.add(ok ? 'rss-copied' : 'rss-error');
				setTimeout(function () {
					btn.classList.remove('rss-copied');
					btn.classList.remove('rss-error');
				}, 1500);
			};
			fetch(url).then(function (res) {
				if (!res.ok) { throw new Error('rss ' + res.status); }
				return res.text();
			}).then(function (xml) {
				/* the async clipboard API can throw (e.g. "Document is not
				   focused" in an embedded webview) — fall back to a hidden
				   textarea + execCommand, which only needs a selection */
				function legacyCopy() {
					var ta = document.createElement('textarea');
					ta.value = xml;
					ta.style.position = 'fixed';
					ta.style.opacity = '0';
					document.body.appendChild(ta);
					ta.select();
					var ok = false;
					try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
					document.body.removeChild(ta);
					return ok;
				}
				if (navigator.clipboard && navigator.clipboard.writeText) {
					try {
						return navigator.clipboard.writeText(xml);
					} catch (err) {
						/* fall through to the legacy path */
					}
				}
				if (!legacyCopy()) {
					throw new Error('copy failed');
				}
			}).then(function () {
				flash(true);
				rssToast(btn);
			}).catch(function () {
				flash(false);
			});
		});
	}

	/* ---- image captions: render the markdown alt under each image ----------
	   Markdown images (![alt](src)) carry descriptive text that the browser
	   only shows on hover. Render that alt as a small caption under the image
	   (figure > figcaption), so every figure reads as a labeled diagram. The
	   alt attribute is kept for accessibility / tooltip. Runs BEFORE the TOC
	   fitting below, so the added caption height is measured into the TOC's
	   window (the sticky clamp and the aside gap depend on the real layout). */
	function captionImages() {
		var rich = document.querySelector('.c-rich-text');
		if (!rich) { return; }
		rich.querySelectorAll('img').forEach(function (img) {
			var alt = (img.getAttribute('alt') || '').trim();
			if (!alt) { return; }
			if (img.closest('figure')) { return; } /* already wrapped (e.g. a figure shortcode) */
			var fig = document.createElement('figure');
			fig.className = 'c-figure';
			var cap = document.createElement('figcaption');
			cap.className = 'img-caption';
			cap.textContent = alt;
			/* Keep native HDR and art-directed sources attached to their image. */
			var media = img.closest('picture') || img;
			var parent = media.parentNode;
			if (parent && parent.tagName === 'P' && parent.children.length === 1 &&
				!parent.textContent.trim()) {
				/* the whole paragraph is just this image → replace it with the figure */
				parent.parentNode.replaceChild(fig, parent);
			} else {
				parent.insertBefore(fig, media);
			}
			fig.appendChild(media);
			fig.appendChild(cap);
		});
	}

	/* ---- auto-link bare URLs + open external links in a new tab -----------
	   In the article body: (1) every real external <a> (absolute http(s) URL
	   that is not this site's own origin) gets target="_blank" rel="noopener"
	   so the reader is never yanked away; (2) bare http(s):// URLs sitting in
	   plain text (e.g. a "原文地址" line, which goldmark's linkify does not
	   autolink in a CJK context) are wrapped into the same external link.
	   URLs inside existing <a>/<code>/<pre> are left alone. */
	function linkExternalUrls() {
		var rich = document.querySelector('.c-rich-text');
		if (!rich) { return; }
		var origin = window.location.origin;
		var makeExternal = function (a, href) {
			a.setAttribute('href', href);
			a.setAttribute('target', '_blank');
			a.setAttribute('rel', 'noopener');
		};
		/* (1) external <a> links already rendered by the markdown → new tab */
		rich.querySelectorAll('a[href]').forEach(function (a) {
			var href = a.getAttribute('href') || '';
			if (/^https?:\/\//i.test(href) && href.indexOf(origin) !== 0) {
				if (!a.hasAttribute('target')) { a.setAttribute('target', '_blank'); }
				var rel = a.getAttribute('rel') || '';
				if (rel.indexOf('noopener') === -1) {
					a.setAttribute('rel', (rel ? rel + ' ' : '') + 'noopener');
				}
			}
		});
		/* (2) bare URLs in text nodes → wrap into an external link. The URL
		   stops at whitespace / CJK letters / CJK punctuation. */
		var urlRe = /https?:\/\/[^\s<>\u4e00-\u9fff\u3000-\u303f\uff00-\uffef\u2000-\u200f]+/g;
		var nodes = [];
		var walker = document.createTreeWalker(rich, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) {
			if (walker.currentNode.nodeValue.includes('http')) { nodes.push(walker.currentNode); }
		}
		nodes.forEach(function (node) {
			var parent = node.parentNode;
			if (!parent || parent.closest('a, code, pre')) { return; }
			var text = node.nodeValue;
			urlRe.lastIndex = 0;
			if (!urlRe.test(text)) { return; }
			urlRe.lastIndex = 0;
			var frag = document.createDocumentFragment();
			var last = 0, m;
			while ((m = urlRe.exec(text)) !== null) {
				if (m.index > last) { frag.appendChild(document.createTextNode(text.slice(last, m.index))); }
				var a = document.createElement('a');
				makeExternal(a, m[0]);
				a.textContent = m[0];
				frag.appendChild(a);
				last = m.index + m[0].length;
			}
			if (last < text.length) { frag.appendChild(document.createTextNode(text.slice(last))); }
			parent.replaceChild(frag, node);
		});
	}

	/* ---- article TOC: dynamic height + scrollspy -------------------------
	   The article header (site title + TOC) is sticky at the top of the left
	   column and the aside is sticky at the bottom, so a long TOC would grow
	   past the aside and cover it. We cap the TOC's height to the LIVE gap
	   between its own top and the aside's top — never a fixed value — and let
	   the TOC scroll inside that window. While reading, the link for the
	   heading in view is highlighted; when the TOC overflows, the window
	   scrolls to reveal that link (centered when it can). When the whole TOC
	   already fits, there is NO window scrolling — just the highlight. */
	function fitToc(tocWin, body) {
		const inner = tocWin.closest('header > div');
		const aside = document.querySelector('[data-home-aside]');
		if (!inner || !aside) { return; }
		const header = inner.parentElement;
		const root = getComputedStyle(document.documentElement);
		const asideGap = parseFloat(root.getPropertyValue('--aside-gap')) || 34;
		const gap = parseFloat(root.getPropertyValue('--header-gap')) || 8;
		const railLimit = parseFloat(getComputedStyle(header).maxHeight) || Infinity;
		const bottom = window.innerHeight - asideGap - aside.offsetHeight - gap;
		const available = Math.min(railLimit, bottom - header.getBoundingClientRect().top);
		/* Subtract the entire moving body. Its flow-root includes the animated
		   margins, leaving the title, tags and Back link at their actual sizes. */
		const fixed = inner.getBoundingClientRect().height - body.getBoundingClientRect().height;
		const dividers = 2 * 5 + 3 * gap;
		const room = Math.floor(available - fixed - dividers - 1);
		const hide = room < 26;
		const height = Math.min(Math.max(0, room), tocWin.scrollHeight || Infinity);
		body.classList.toggle('toc-autohide', hide);
		tocWin.style.setProperty('--toc-max-height', height + 'px');
		if (hide) { clock.stopScroll(tocWin); }
	}

	function connectTocToggle(body, tocWin, refit) {
		const button = document.querySelector('[data-toc-toggle]');
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		const key = 'tokiwa.tocOpen';
		let spin;

		function apply(open) {
			body.classList.toggle('toc-open', open);
			body.inert = !open;
			if (button) { button.setAttribute('aria-expanded', String(open)); }
		}

		function toggle() {
			const open = !body.classList.contains('toc-open');
			clock.stopScroll(tocWin);
			if (!open && body.contains(document.activeElement)) {
				button?.focus({ preventScroll: true });
			}
			apply(open);
			try { sessionStorage.setItem(key, open ? '1' : '0'); } catch (err) {}
			/* Keep the current height on reversal. The previous cap is valid
			   until a resize, font change or explicit layout notification. */
			if (open) { refit(); }
			if (!button?.animate || reduced.matches) { return; }
			if (spin?.playState === 'running') {
				spin.reverse();
				return;
			}
			spin = clock.animate(button,
				[{ transform: 'rotate(0)' }, { transform: 'rotate(1turn)' }],
				{ duration: 220, easing: 'ease-out' }
			);
		}

		let open = true;
		try { open = sessionStorage.getItem(key) !== '0'; } catch (err) {}
		apply(open);
		document.documentElement.classList.remove('toc-init-collapsed');
		button?.addEventListener('click', toggle);
		window.tokiwaToggleToc = toggle;
	}

	/* Disclosure height changes can produce a ResizeObserver entry on every
	   frame. A reversed transition cancels its predecessor before starting the
	   next one. Refresh the heading search when the last disclosure settles. */
	function watchDisclosures(article, invalidate) {
		const active = new Set();
		function transition(event) {
			if (event.target.tagName !== 'DETAILS') { return; }
			if (event.propertyName !== 'height' && event.propertyName !== 'block-size') { return; }
			if (event.type === 'transitionrun') {
				active.add(event.target);
			} else if (active.delete(event.target) && !active.size) {
				invalidate();
			}
		}
		for (const type of ['transitionrun', 'transitionend', 'transitioncancel']) {
			article.addEventListener(type, transition, true);
		}
		return active;
	}

	/* The first link includes the introduction. Reuse both document-space
	   boundaries until a section crossing or a layout change. */
	function locateHeading(links, offset) {
		let low = 1, high = links.length;
		let start = -Infinity, end = Infinity;
		const y = window.scrollY;
		while (low < high) {
			const mid = (low + high) >>> 1;
			const top = links[mid].h.getBoundingClientRect().top;
			if (top <= offset) {
				start = top + y;
				low = mid + 1;
			} else {
				end = top + y;
				high = mid;
			}
		}
		return { link: links[low - 1] || null, start, end };
	}

	/* Centre the current link inside the TOC, leaving the article in place. */
	function revealHeading(tocWin, link) {
		const height = tocWin.clientHeight;
		const limit = tocWin.scrollHeight - height;
		if (!height || limit <= 1) { return; }
		const box = link.a.getBoundingClientRect();
		const top = box.top - tocWin.getBoundingClientRect().top + tocWin.scrollTop;
		const target = top - (height - box.height) / 2;
		clock.scroll(tocWin, Math.max(0, Math.min(target, limit)));
	}

	function connectContents() {
		if (!document.body.classList.contains('is-article')) { return; }
		const desktop = window.matchMedia('(min-width: 768px)');
		const tocWin = document.querySelector('.toc-content');
		const tocBody = document.querySelector('[data-toc-body]');
		const article = document.querySelector('article .c-rich-text');
		if (!tocWin || !tocBody || !article) { return; }

		const headings = [];
		for (const a of tocWin.querySelectorAll('nav#TableOfContents a[href^="#"]')) {
			let id = a.getAttribute('href').slice(1);
			try { id = decodeURIComponent(id); } catch (err) {}
			const h = document.getElementById(id);
			if (h) { headings.push({ a, h, nested: !!h.closest('details') }); }
		}

		const HEAD_OFFSET = 120;
		const nested = headings.some(link => link.nested);
		const activeFolds = watchDisclosures(article, invalidate);
		let links = headings;
		let activeLink = null;
		let sectionStart = Infinity, sectionEnd = Infinity;
		let needsFit = true, needsReveal = true, needsHeadings = nested;
		let raf = 0;

		function updatingLayout() {
			return activeFolds.size || document.documentElement.classList.contains('zen-anim');
		}

		function update() {
			raf = 0;
			if (!desktop.matches || updatingLayout()) { return; }
			if (needsHeadings) {
				links = headings.filter(link => !link.nested ||
					!link.h.closest('details:not([open])'));
				needsHeadings = false;
			}
			const { link, start, end } = locateHeading(links, HEAD_OFFSET);
			sectionStart = start;
			sectionEnd = end;
			if (needsFit) {
				fitToc(tocWin, tocBody);
				needsFit = false;
				needsReveal = true;
			}
			if (link && (link !== activeLink || needsReveal) && !tocBody.inert) {
				revealHeading(tocWin, link);
			}
			needsReveal = false;
			if (link !== activeLink) {
				activeLink?.a.classList.remove('toc-active');
				activeLink = link;
				activeLink?.a.classList.add('toc-active');
			}
		}

		function onScroll() {
			if (raf || !desktop.matches) { return; }
			const line = window.scrollY + HEAD_OFFSET;
			if (!needsReveal && line >= sectionStart && line < sectionEnd) { return; }
			if (!updatingLayout()) { raf = requestAnimationFrame(update); }
		}

		function invalidate() {
			sectionStart = Infinity;
			onScroll();
		}

		function refit() {
			needsFit = true;
			invalidate();
		}

		connectTocToggle(tocBody, tocWin, refit);
		update();
		window.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('resize', refit);
		document.addEventListener('tokiwa:layout', refit);
		if (window.ResizeObserver) { new ResizeObserver(invalidate).observe(article); }
		article.addEventListener('load', invalidate, true);
		article.addEventListener('toggle', event => {
			if (event.target.tagName !== 'DETAILS') { return; }
			needsHeadings = nested;
			invalidate();
		}, true);
		if (document.fonts) {
			document.fonts.ready.then(refit);
			document.fonts.addEventListener('loadingdone', refit);
			document.fonts.addEventListener('loadingerror', refit);
		}
		tocWin.addEventListener('wheel', () => { needsReveal = true; }, { passive: true });
		tocWin.addEventListener('transitionend', event => {
			if (event.target !== tocWin || event.propertyName !== 'max-height') { return; }
			if (activeLink && desktop.matches && !tocBody.inert) {
				revealHeading(tocWin, activeLink);
			}
		});
	}

	/* Retain native summary activation, disclosure state and find-in-page.
	   An ideographic space also identifies labels in existing handwritten notes. */
	function formatSummary(summary) {
		const text = summary.textContent.trim();
		const label = summary.querySelector(':scope > .details-label');
		if (!label && summary.childElementCount) { return; }
		const parts = !label && /^([\u3400-\u9fff]{2,4})\u3000(.+)$/.exec(text);
		if (label || parts) {
			const tag = label || document.createElement('span');
			const question = document.createElement('span');
			if (parts) {
				tag.className = 'details-label';
				tag.textContent = parts[1];
			}
			question.textContent = parts ? parts[2] : text.slice(tag.textContent.length).trim();
			summary.classList.add('details-labeled');
			summary.replaceChildren(tag, ' ', question);
			return;
		}
		if (!/^展开(答案|详情|计算结果|步骤|解答|示例|代码)$/.test(text)) { return; }
		const disclosure = summary.parentElement;
		function syncAction() {
			summary.textContent = (disclosure.open ? '收起' : '展开') + text.slice(2);
		}
		syncAction();
		disclosure.addEventListener('toggle', syncAction);
	}

	function prepareDetails(container) {
		container.querySelectorAll('.c-rich-text details > summary').forEach(summary => {
			const details = summary.parentElement;
			if (summary !== details.firstElementChild) { return; }
			if (summary.nextElementSibling?.classList.contains('details-body')) { return; }
			formatSummary(summary);
			const body = document.createElement('div');
			body.className = 'details-body';
			while (summary.nextSibling) { body.appendChild(summary.nextSibling); }
			details.appendChild(body);
		});
	}

	function main(options = {}) {
		/* Finish CJK spacing before the first measurement, including cached pages. */
		prepareDetails(document);
		if (window.pangu) { window.pangu.spacingPage(); }
		connectNavigation({ ...defaults, ...options });
		focusPage();
		startPage();
		connectFeed();
		captionImages();
		linkExternalUrls();
		connectContents();
		window.tokiwaPosition?.start();
	}

	main();
})();
