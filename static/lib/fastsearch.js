/*
 * NAME
 *   fastsearch.js
 * DESCRIPTION
 *   Search the Hugo index with Fuse.js on first use.
 * USAGE
 *   Load after fuse.min.js. Route / to tokiwaSearch.handle(event) to open site search.
 */
(function () {
  // ---------------------------------------------------------------------------
  const config = {
    indexPath: '/index.json',
    candidateCount: 6,
    options: {
      shouldSort: true,
      location: 0,
      distance: 100,
      threshold: 0.4,
      minMatchCharLength: 2,
      keys: ['permalink', 'title', 'tags', 'contents']
    }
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
    const hint = element('span', 'tk-site-hint');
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
    input.placeholder = zh ? '搜索全站' : 'Search site';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', input.placeholder);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');
    root.append(element('span', 'tk-find-prefix', '/'), input, hint, cancel, list);
    return { root, input, list, hint, previous: document.activeElement };
  }

  function excerpt(item, query) {
    const text = item.contents || item.permalink;
    const start = Math.max(0, text.indexOf(query) - 16);
    return (start ? '…' : '') + text.slice(start, start + 120).replace(/\s+/g, ' ');
  }

  function show(panel, matches, message) {
    const { input, list, root } = panel;
    const rows = document.createDocumentFragment();
    panel.links = [];
    panel.index = -1;
    if (root) {
      input.removeAttribute('aria-activedescendant');
      input.setAttribute('aria-expanded', String(!!message || !!matches.length));
      if (message) { rows.append(element('li', 'tk-site-message', message)); }
    }
    for (const item of matches) {
      const row = element('li');
      const link = element('a');
      link.href = item.permalink;
      link.append(element('span', 'title', item.title));
      if (root) {
        const index = panel.links.length;
        row.setAttribute('role', 'presentation');
        link.setAttribute('role', 'option');
        link.id = list.id + '-' + index;
        link.tabIndex = -1;
        link.append(element('span', 'tk-site-excerpt', excerpt(item, panel.query)));
        link.addEventListener('pointermove', () => select(panel, index, false));
        link.addEventListener('mousedown', event => event.preventDefault());
      }
      row.append(link);
      rows.append(row);
      panel.links.push(link);
    }
    list.replaceChildren(rows);
    if (root && matches.length) { select(panel, 0, true); }
  }

  function select(panel, index, reveal) {
    const { input, links, list } = panel;
    if (!links.length || index === panel.index) { return; }
    links[panel.index]?.setAttribute('aria-selected', 'false');
    panel.index = (index + links.length) % links.length;
    const link = links[panel.index];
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
    panel.hint.textContent = locked ? 'n / N · Enter' : '↑↓ · Enter';
  }

  function createSearch(overrides, sidebar, current) {
    const { indexPath, candidateCount, options } = { ...config, ...overrides };
    let fuse, loading = false;

    async function load() {
      if (fuse || loading) { return; }
      loading = true;
      try {
        const response = await fetch(indexPath);
        if (!response.ok) { throw new Error('HTTP ' + response.status); }
        const data = await response.json();
        fuse = new Fuse(data, options, Fuse.createIndex(options.keys, data));
      } catch (error) {
        console.warn('Could not load the search index', error);
        const message = zh ? '索引加载失败，按 Enter 重试' : 'Search unavailable. Enter to retry';
        if (current()) { show(current(), [], message); }
        return;
      } finally {
        loading = false;
      }
      // Re-read both inputs. A request can outlive the panel that started it.
      update(sidebar);
      if (current()) { update(current()); }
    }

    function update(panel) {
      if (panel.composing) { return; }
      const query = panel.input.value.trim();
      if (!fuse && query) {
        panel.query = null;
        show(panel, [], zh ? '正在加载索引…' : 'Loading search index…');
        load();
        return;
      }
      if (query && query === panel.query) { return; }
      panel.query = query;
      const matches = new Map();
      if (query) {
        for (const { item } of fuse.search(query)) {
          matches.set(item.permalink, item);
          if (matches.size === candidateCount) { break; }
        }
      }
      const empty = zh ? '没有匹配的文章' : 'No articles found';
      show(panel, [...matches.values()], query && !matches.size ? empty : '');
    }

    return { load, update };
  }

  function main(overrides = {}) {
    const input = document.getElementById('searchInput');
    const list = document.getElementById('searchResults');
    if (!input || !list || document.querySelector('article .c-rich-text')) { return; }
    const sidebar = { input, list };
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
        if (panel === sidebar) {
          if (event.key !== 'Escape') { return; }
          input.value = '';
          update(sidebar);
          input.blur();
        } else if (!handle(event)) { return; }
        event.preventDefault();
        event.stopPropagation();
      });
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
    connect(sidebar);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('pagehide', () => close(false));
    window.tokiwaSearch = { handle };
  }

  main();
})();
