/*
 * NAME
 *   reading-position.cjs
 * DESCRIPTION
 *   Simulate reading, page transitions and late article layout changes in Node.
 * USAGE
 *   From the theme root run node tests/reading-position.cjs [theme-assets-directory].
 */

// ---------------------------------------------------------------------------
const defaults = { assets: require('node:path').resolve(__dirname, '../assets') };
// ---------------------------------------------------------------------------

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

function simulate(script, storage, { hash = '', path = '/post/', extra = 0 } = {}) {
    const window = new EventTarget(), document = new EventTarget();
    const location = { pathname: path, hash };
    const article = new EventTarget();
    const tasks = new Map();
    let serial = 0, reads = 0, resize = null;
    const enqueue = fn => { tasks.set(++serial, fn); return serial; };
    const emit = (type, target = window) => target.dispatchEvent(new Event(type));
    const flush = () => {
        for (const [id, fn] of [...tasks].reverse()) {
            if (tasks.delete(id)) { fn(); }
        }
    };
    const scroll = y => { window.scrollY = y; emit('scroll'); };
    window.innerHeight = 800;
    window.scrollY = 0;
    window.scrollBy = ({ top }) => scroll(window.scrollY + top);
    window.ResizeObserver = class {
        constructor(fn) { resize = fn; }
        observe() {}
        disconnect() { resize = null; }
    };

    function block(tagName, y, height, textContent) {
        return {
            tagName, y, height, textContent, parentElement: article, isConnected: true,
            matches(selector) {
                return selector.split(',').includes(tagName.toLowerCase()) ||
                    (tagName === 'DETAILS' && selector === 'details[open]' && this.open);
            },
            getBoundingClientRect() {
                reads++;
                const top = this.y - window.scrollY;
                return { top, bottom: top + this.height, height: this.height };
            }
        };
    }
    const heading = block('H2', 160, 40, 'Section');
    heading.id = 'section';
    const lines = Array.from({ length: 4096 }, (_, i) => block('P', i * 100 + 200, 100, 'p' + i));
    const disclosure = block('DETAILS', 409800, 600, 'Question');
    const table = block('TABLE', 409900, 400, 'Table');
    table.rows = [block('TR', 409900, 200, 'one'), block('TR', 410100, 200, 'two')];
    disclosure.querySelector = () => ({ children: [table] });
    const hidden = block('H1', 0, 0, '');
    article.children = [...Array(extra).fill(hidden), heading, ...lines, disclosure];
    document.querySelector = s => s.startsWith('article ') ? article : document.preview;
    document.getElementById = id => id === heading.id && heading;
    script.runInNewContext({
        window, document, location, localStorage: storage, AbortController,
        ResizeObserver: window.ResizeObserver, setTimeout: enqueue, requestAnimationFrame: enqueue,
        clearTimeout: id => tasks.delete(id), cancelAnimationFrame: id => tasks.delete(id)
    });
    return {
        start: window.tokiwaPosition.start, scroll, emit, flush, lines, table, disclosure,
        document, window, resize: () => resize?.(), reads: () => reads
    };
}

function main(options = {}) {
    const { assets } = { ...defaults, ...options };
    const script = new vm.Script(readFileSync(join(assets, 'reading-position.js'), 'utf8'));
    const data = new Map();
    const storage = {
        getItem: key => data.get(key) || null,
        setItem: (key, value) => data.set(key, value),
        removeItem: key => data.delete(key)
    };
    const a = simulate(script, storage);
    a.start();
    for (let i = 0; i < 200; i++) { a.scroll(200000 + i); }
    assert.equal(a.reads(), 0);
    assert.equal(data.size, 0);
    a.emit('pagehide');
    assert(a.reads() < 20);
    assert.equal(data.size, 1);
    const b = simulate(script, storage, { extra: 30 });
    b.lines[2000].height = 200;
    b.start();
    assert.equal(b.window.scrollY, 200294);
    b.lines[2000].y += 100;
    b.resize();
    b.flush();
    assert.equal(b.window.scrollY, 200394);
    b.emit('wheel');
    b.scroll(1234);
    b.resize();
    b.flush();
    assert.equal(b.window.scrollY, 1234);
    const previous = [...data.values()][0];
    b.document.preview = true;
    b.scroll(7000);
    b.emit('pagehide');
    assert.equal([...data.values()][0], previous);
    b.document.preview = false;
    b.emit('pageshow');
    b.flush();
    assert.equal(b.window.scrollY, 7000);
    b.document.activeElement = { matches: () => true };
    b.scroll(0);
    b.flush();
    assert.equal([...data.values()][0], previous);
    b.document.activeElement = null;
    b.scroll(0);
    b.flush();
    assert.equal(data.size, 0);
    a.disclosure.open = true;
    a.scroll(410104);
    a.flush();
    const c = simulate(script, storage);
    c.table.rows[1].height = 400;
    c.start();
    assert(c.disclosure.open);
    assert.equal(c.window.scrollY, 410204);
    for (const options of [{ hash: '#section' }, { path: '/other/' }]) {
        const direct = simulate(script, storage, options);
        direct.start();
        assert.equal(direct.window.scrollY, 0);
    }
    const denied = () => { throw new Error('disabled'); };
    const blocked = simulate(script, { getItem: denied, setItem: denied, removeItem: denied });
    blocked.start();
    blocked.scroll(1000);
    blocked.flush();
    console.log('Reading position checks passed.');
}

main(process.argv[2] ? { assets: process.argv[2] } : {});
