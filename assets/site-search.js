/*
 * NAME
 *   site-search.js
 * DESCRIPTION
 *   Query full article text in the Hugo JSON index, loading it only on first use.
 * USAGE
 *   Bundle before site-scripts.js. Route / to tokiwaSearch.handle(event).
 */
(function () {
  // ---------------------------------------------------------------------------
  const config = {
    indexPath: document.currentScript?.dataset.searchIndex || '/index.json',
    context: 12,
    length: 100
  };
  // ---------------------------------------------------------------------------

  const zh = /^(zh|cn)/i.test(document.documentElement.lang);

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text) { node.textContent = text; }
    return node;
  }

  function createPanel(close) {
    const root = element('div', 'tk-find tk-site-search');
    const input = element('input');
    const count = element('span', 'tk-find-count');
    count.setAttribute('role', 'status');
    const cancel = element('button', 'tk-find-action', '×');
    const list = element('ul', 'tk-site-results');
    root.setAttribute('role', 'search');
    root.setAttribute('data-tokiwa-find', '');
    cancel.type = 'button';
    cancel.title = zh ? '关闭' : 'Close';
    cancel.setAttribute('aria-label', cancel.title);
    cancel.addEventListener('click', () => close(true));
    list.id = 'tk-site-results';
    list.setAttribute('role', 'listbox');
    input.placeholder = zh ? '全文搜索' : 'Search all articles';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', input.placeholder);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');
    root.append(element('span', 'tk-find-prefix', '/'), input, count, cancel, list);
    return { root, input, list, count, close, previous: document.activeElement };
  }

  function buildIndex(data) {
    const pages = new Map();
    for (const item of data) {
      if (!item.permalink || pages.has(item.permalink)) { continue; }
      const meta = [item.description, item.tags, item.categories, item.series, item.permalink]
        .flat().filter(Boolean).join(' · ');
      pages.set(item.permalink, {
        item, meta, title: item.title.toLowerCase(), body: item.contents.toLowerCase(),
        fields: meta.toLowerCase()
      });
    }
    return [...pages.values()];
  }

  function findText(text, phrase, words) {
    const at = text.indexOf(phrase);
    if (at >= 0) { return { at, term: phrase }; }
    if (words.length === 1) { return null; }
    for (const term of words) {
      const start = text.indexOf(term);
      if (start >= 0) { return { at: start, term }; }
    }
    return null;
  }

  function search(index, query) {
    const phrase = query.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!phrase) { return []; }
    const words = [...new Set(phrase.split(' '))];
    const matches = [];
    for (const { item, meta, title, body, fields } of index) {
      if (!words.every(w => title.includes(w) || body.includes(w) || fields.includes(w))) {
        continue;
      }
      const heading = findText(title, phrase, words);
      const hit = findText(body, phrase, words);
      const extra = !hit && findText(fields, phrase, words);
      const rank = title === phrase ? 0 : heading?.term === phrase ? 1 : heading ? 2
        : hit?.term === phrase ? 3 : hit ? 4 : 5;
      matches.push({
        item, heading, rank, jump: hit && item.contents.slice(hit.at, hit.at + hit.term.length),
        text: extra ? meta : item.contents, excerpt: hit || extra
      });
    }
    return matches.sort((a, b) => a.rank - b.rank);
  }

  function highlighted(className, text, hit, clip) {
    const node = element('span', className);
    const start = clip && hit ? Math.max(0, hit.at - config.context) : 0;
    const end = clip ? start + config.length : text.length;
    if (start) { node.append('…'); }
    if (hit) {
      const after = hit.at + hit.term.length;
      node.append(text.slice(start, hit.at), element('mark', '', text.slice(hit.at, after)),
        text.slice(after, end));
    } else {
      node.append(text.slice(start, end));
    }
    return node;
  }

  function show(panel, matches, message) {
    const { input, list, root } = panel;
    const rows = document.createDocumentFragment();
    panel.links = [];
    panel.index = -1;
    if (root) {
      panel.count.textContent = '';
      input.removeAttribute('aria-activedescendant');
      input.setAttribute('aria-expanded', String(!!message || !!matches.length));
    }
    if (message) { rows.append(element('li', 'tk-site-message', message)); }
    for (const { item, heading, text, excerpt, jump } of matches) {
      const row = element('li');
      const link = element('a');
      link.href = item.permalink + (jump ? '#tk-find=' + encodeURIComponent(jump) : '');
      link.append(root ? highlighted('title', item.title, heading) : item.title);
      if (root && jump && window.tokiwaFind && link.pathname === location.pathname) {
        link.addEventListener('click', event => {
          if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) { return; }
          event.preventDefault();
          panel.close(true);
          if (window.tokiwaFind.jump(jump)) {
            history.replaceState(history.state, '', link.hash);
          }
        });
      }
      if (root) {
        const index = panel.links.length;
        row.setAttribute('role', 'presentation');
        link.setAttribute('role', 'option');
        link.id = list.id + '-' + index;
        link.tabIndex = -1;
        link.append(highlighted('tk-site-excerpt', text, excerpt, true));
        link.addEventListener('pointermove', () => select(panel, index, false));
        link.addEventListener('mousedown', event => event.preventDefault());
      }
      row.append(link);
      rows.append(row);
      panel.links.push(link);
    }
    list.replaceChildren(rows);
    list.scrollTop = 0;
    if (root && matches.length) { select(panel, 0, true); }
  }

  function select(panel, index, reveal) {
    const { input, links, list } = panel;
    if (!links.length || index === panel.index) { return; }
    links[panel.index]?.setAttribute('aria-selected', 'false');
    panel.index = (index + links.length) % links.length;
    const link = links[panel.index];
    panel.count.textContent = (panel.index + 1) + ' / ' + links.length;
    link.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', link.id);
    if (!reveal) { return; }
    const top = link.offsetTop;
    const bottom = top + link.offsetHeight;
    if (top < list.scrollTop) { list.scrollTop = top; }
    else if (bottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = bottom - list.clientHeight;
    }
  }

  function confirm(panel, locked) {
    panel.input.readOnly = locked;
    panel.input.setAttribute('aria-description', locked ? 'n / N · Enter' : '↑↓ · Enter');
  }

  function createSearch(overrides, sidebar, current) {
    const { indexPath } = { ...config, ...overrides };
    let index, loading = false;

    async function load() {
      if (index || loading) { return; }
      loading = true;
      try {
        const response = await fetch(indexPath);
        if (!response.ok) { throw new Error('HTTP ' + response.status); }
        index = buildIndex(await response.json());
      } catch (error) {
        console.warn('Could not load the search index', error);
        const message = zh ? '索引加载失败，按 Enter 重试' : 'Search unavailable. Enter to retry';
        if (current()) { show(current(), [], message); }
        if (sidebar?.input.value) { show(sidebar, [], message); }
        return;
      } finally {
        loading = false;
      }
      // Re-read both inputs. A request can outlive the panel that started it.
      if (sidebar) { update(sidebar); }
      if (current()) { update(current()); }
    }

    function update(panel) {
      if (panel.composing) { return; }
      const query = panel.input.value.trim();
      if (!index && query) {
        panel.query = null;
        show(panel, [], zh ? '正在加载索引…' : 'Loading search index…');
        load();
        return;
      }
      if (query && query === panel.query) { return; }
      panel.query = query;
      const matches = query ? search(index, query) : [];
      const empty = zh ? '没有匹配的文章' : 'No articles found';
      show(panel, matches, query && !matches.length ? empty : '');
    }

    return { load, update };
  }

  function main(overrides = {}) {
    const input = document.getElementById('searchInput');
    const list = document.getElementById('searchResults');
    const sidebar = input && list ? { input, list } : null;
    let active = null;
    const { load, update } = createSearch(overrides, sidebar, () => active);

    function close(restoreFocus) {
      if (!active) { return; }
      const { root, previous } = active;
      active = null;
      root.remove();
      if (restoreFocus && previous?.isConnected) { previous.focus({ preventScroll: true }); }
    }

    function connect(panel) {
      const field = panel.input;
      field.addEventListener('focus', load);
      field.addEventListener('compositionstart', () => { panel.composing = true; });
      field.addEventListener('compositionend', () => {
        panel.composing = false;
        update(panel);
      });
      field.addEventListener('input', event => { if (!event.isComposing) { update(panel); } });
      field.addEventListener('keydown', event => {
        if (panel.composing || event.isComposing || event.keyCode === 229) { return; }
        const dispatch = panel === sidebar ? sidebarKey : handle;
        if (!dispatch(event)) { return; }
        event.preventDefault();
        event.stopPropagation();
      });
    }

    function sidebarKey(event) {
      if (event.key === 'Enter') {
        if (sidebar.links?.length) { sidebar.links[0].click(); }
        else { load(); }
      } else if (event.key === 'Escape') {
        input.value = '';
        update(sidebar);
        input.blur();
      } else { return false; }
      return true;
    }

    function open() {
      active = createPanel(close);
      show(active, [], '');
      confirm(active, false);
      connect(active);
      active.root.addEventListener('keydown', event => {
        if (event.target !== active.input && event.key === 'Escape') {
          event.preventDefault();
          close(true);
        }
      });
      active.input.addEventListener('pointerdown', () => confirm(active, false));
      document.body.append(active.root);
      active.input.focus({ preventScroll: true });
    }

    function handle(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) { return false; }
      if (event.isComposing || event.keyCode === 229 || active?.composing) { return false; }
      const key = event.key;
      if (!active) {
        if (key !== '/' || event.repeat) { return false; }
        const target = event.target;
        if (target?.isContentEditable) { return false; }
        if (target?.matches?.('input, textarea, select')) { return false; }
        open();
        return true;
      }
      const { input: field, links, index } = active;
      if (key === 'Escape') { close(true); }
      else if (key === 'ArrowUp' || key === 'ArrowDown') {
        select(active, index + (key === 'ArrowUp' ? -1 : 1), true);
      } else if (key === 'Enter') {
        if (event.repeat) { return true; }
        if (!links.length) { load(); }
        else if (field.readOnly) { links[index]?.click(); }
        else if (links.length) { confirm(active, true); }
      } else if (field.readOnly && (key === 'n' || key === 'N')) {
        select(active, index + (key === 'n' ? 1 : -1), true);
      } else if (field.readOnly && key === '/') {
        confirm(active, false);
        field.select();
      } else { return false; }
      return true;
    }

    function outside(event) {
      if (active && !active.root.contains(event.target)) { close(false); }
    }
    if (sidebar) { connect(sidebar); }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('pagehide', () => close(false));
    window.tokiwaSearch = { handle };
  }

  main();
})();
