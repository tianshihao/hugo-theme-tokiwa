/*
 * NAME
 *   fastsearch.js
 * DESCRIPTION
 *   Search the Hugo index with Fuse.js on first use.
 * USAGE
 *   Load after fuse.min.js and the navigation markup. Focus search with / or a click.
 */
(function () {
  // ---------------------------------------------------------------------------
  const config = {
    indexPath: '/index.json',
    candidateCount: 6, // Preserve the original result window, indices 0 through 5.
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

  function renderResults(list, results) {
    const links = document.createDocumentFragment();
    const seen = new Set();
    for (const { item } of results) {
      if (seen.has(item.permalink)) { continue; }
      seen.add(item.permalink);

      const row = document.createElement('li');
      const link = document.createElement('a');
      const title = document.createElement('span');
      link.href = item.permalink;
      link.tabIndex = 0;
      title.className = 'title';
      title.textContent = item.title;
      link.appendChild(title);
      row.appendChild(link);
      links.appendChild(row);
    }
    list.replaceChildren(links);
  }

  function main(overrides = {}) {
    const { indexPath, candidateCount, options } = { ...config, ...overrides };
    const input = document.getElementById('searchInput');
    const list = document.getElementById('searchResults');
    if (!input || !list) { return; }

    let fuse;
    let loading = false;
    let composing = false;
    let lastQuery = '';

    async function loadIndex() {
      if (fuse || loading) { return; }
      loading = true;
      try {
        const response = await fetch(indexPath);
        if (!response.ok) { throw new Error('HTTP ' + response.status); }
        const data = await response.json();
        const index = Fuse.createIndex(options.keys, data);
        fuse = new Fuse(data, options, index);
      } catch (error) {
        console.warn('Could not load the search index', error);
        return;
      } finally {
        loading = false;
      }
      // The query may have changed or been dismissed during the request.
      updateSearch();
    }

    function updateSearch() {
      if (composing) { return; }
      const query = input.value;
      if (query === lastQuery) { return; }
      if (!fuse) {
        loadIndex();
        return;
      }
      lastQuery = query;
      const results = query ? fuse.search(query).slice(0, candidateCount) : [];
      renderResults(list, results);
    }

    input.addEventListener('focus', loadIndex);
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => {
      composing = false;
      updateSearch();
    });
    input.addEventListener('input', event => {
      if (!event.isComposing) { updateSearch(); }
    });
    input.addEventListener('keydown', event => {
      if (event.key !== 'Escape') { return; }
      if (composing || event.isComposing || event.keyCode === 229) { return; }
      event.preventDefault();
      input.value = '';
      lastQuery = '';
      list.replaceChildren();
      input.blur();
    });
  }

  main();
})();
