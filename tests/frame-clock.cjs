/*
 * NAME
 *   test-clock.js
 * DESCRIPTION
 *   Run deterministic frame pacing, animation and article reading tests against theme sources.
 * USAGE
 *   From the theme root run node tests/frame-clock.cjs [theme-assets-directory].
 */

// ---------------------------------------------------------------------------
const defaults = {
    assets: require('node:path').resolve(__dirname, '../assets'),
    rates: [144, 120, 60, 50, 30],
    caps: [[240, 144], [90, 60]],
    slowSources: [31, 36, 40, 45, 47, 48],
    seconds: 4,
    samples: 12,
    recovery: 3,
    scale: 1.25,
    scrollMs: 180
};
// ---------------------------------------------------------------------------

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

function loadSources(dir) {
    const read = name => readFileSync(join(dir, name), 'utf8');
    const site = read('site-scripts.js');
    const start = site.indexOf('var READ_SPEED =');
    const end = site.indexOf('function readScrollTo(', start);
    assert(start >= 0 && end > start, 'Check the article reading function boundaries');
    return {
        clock: new vm.Script(read('frame-clock.js'), { filename: 'frame-clock.js' }),
        reading: new vm.Script(site.slice(start, end), { filename: 'article-reading.js' })
    };
}

function simulate(sources, config, { reduced = false, supports = true } = {}) {
    let now = 0, id = 0, distance = 0;
    const queue = new Map();
    const properties = new Map();
    const window = new EventTarget();
    const document = new EventTarget();
    const media = { matches: reduced };
    document.hidden = false;
    document.querySelector = () => ({});
    document.documentElement = {
        style: { setProperty: (key, value) => properties.set(key, value) }
    };
    window.devicePixelRatio = config.scale;
    window.scrollBy = ({ top }) => { distance += top; };
    const context = vm.createContext({
        window, document, performance: { now: () => now },
        matchMedia: () => media, reduceMotion: media, CSS: { supports: () => supports },
        requestAnimationFrame(callback) {
            queue.set(++id, callback);
            return id;
        },
        cancelAnimationFrame: token => queue.delete(token)
    });
    sources.clock.runInContext(context);
    const clock = context.clock = window.tokiwaFrames;
    sources.reading.runInContext(context);

    function step(ms) {
        now += ms;
        assert(queue.size <= 1, 'Only one native frame may be pending');
        const current = Array.from(queue.values());
        queue.clear();
        for (const callback of current) { callback(now); }
    }

    function feed(hz, count) {
        for (let i = 0; i < count; i++) { step(1000 / hz); }
    }

    function hidden(value) {
        document.hidden = value;
        document.dispatchEvent(new Event('visibilitychange'));
    }

    const ticks = [];
    function repeat(time) {
        ticks.push(time);
        clock.request(repeat);
    }

    return {
        clock, context, document, window, properties, ticks, step, feed, hidden,
        get pending() { return queue.size; },
        get now() { return now; },
        get distance() { return distance; },
        start() { clock.request(repeat); },
        stop() { clock.cancel(repeat); }
    };
}

function assertNear(actual, expected, tolerance, label) {
    assert(Math.abs(actual - expected) <= tolerance,
        label + ': got ' + actual + ', expected ' + expected + ' +/- ' + tolerance);
}

function checkReading(sim, config, rate, multiplier) {
    const { context } = sim;
    const from = sim.distance;
    context.readStart(1, multiplier);
    const speed = 420 * multiplier;
    const pixel = 1 / config.scale;
    let previous = 0;
    for (let i = 1; i <= rate; i++) {
        sim.feed(rate, 1);
        const y = sim.distance - from;
        assert(y >= previous, 'Reading reversed unexpectedly');
        if (y > previous && i / rate > .04) {
            assertNear(y, speed * (i / rate - .006), pixel / 2 + 1e-6, 'Elapsed distance');
        }
        previous = y;
    }
    context.readStop(true);
    assertNear(sim.distance - from, speed * .994, pixel / 2 + 1e-6, 'One-second distance');
    const result = sim.distance - from;
    sim.feed(rate, 2);
    assert.equal(sim.pending, 0);
    return +result.toFixed(2);
}

function checkScroll(sim, rate, duration) {
    const node = { scrollTop: 25 };
    sim.clock.scroll(node, 625);
    const start = sim.now;
    let previous = 25;
    while (sim.pending) {
        sim.feed(rate, 1);
        const elapsed = sim.now - start;
        assert(elapsed <= duration + 70, 'Scroll did not settle');
        const t = Math.min(1, elapsed / duration);
        assert(node.scrollTop >= previous);
        if (node.scrollTop !== previous) {
            assertNear(node.scrollTop, 25 + 600 * (1 - (1 - t) ** 2), 1e-6, 'Scroll curve');
        }
        previous = node.scrollTop;
    }
    assertNear(node.scrollTop, 625, 1e-6, 'Scroll target');
}

function checkAnimation(sim, source, target) {
    const options = { duration: 300, easing: 'cubic-bezier(.25,.65,.3,1)' };
    const node = { animate: (_, timing) => timing };
    const returned = sim.clock.animate(node, [], options);
    assert.equal(returned.duration, 300);
    if (source === target) {
        assert.equal(returned.easing, options.easing);
    } else {
        assert.equal(sim.properties.get('--motion-zen'), returned.easing);
        assert.match(returned.easing, /^linear\(/);
        const stops = returned.easing.slice(7, -1).split(',').map(stop => parseFloat(stop));
        assert.equal(stops.length, Math.round(target * .3) + 1);
        assert.equal(stops[0], 0);
        assert.equal(stops.at(-1), 1);
        assert(stops.every((y, i) => !i || y >= stops[i - 1]));
    }
    sim.feed(source, Math.ceil(.3 * source) + 2);
    assert.equal(sim.pending, 0, 'Animation monitoring leaked a frame');
}

function checkRate(create, config, source, target) {
    const sim = create();
    sim.start();
    sim.feed(source, source * 2);
    assert.equal(sim.clock.hz, target);
    const before = sim.ticks.length;
    sim.feed(source, source * config.seconds);
    const stamps = sim.ticks.slice(before);
    const gaps = stamps.slice(1).map((time, i) => time - stamps[i]);
    const delivered = stamps.length / config.seconds;
    assertNear(delivered, target, 1 / config.seconds, 'Delivered Hz');
    const ratio = source / target;
    for (let i = 0; i < stamps.length; i++) {
        const elapsed = stamps[i] - stamps[0];
        assertNear(elapsed, 1000 * i / target, 1000 / source + .001, 'Deadline drift');
    }
    for (const dt of gaps) {
        const frames = dt * source / 1000;
        assert(frames >= Math.floor(ratio) - .001 && frames <= Math.ceil(ratio) + .001,
            'Irregular source frame spacing: ' + dt);
    }
    sim.stop();
    sim.feed(source, 1);
    assert.equal(sim.pending, 0);
    const normal = checkReading(sim, config, source, 1);
    const fast = checkReading(sim, config, source, 5);
    checkScroll(sim, source, config.scrollMs);
    checkAnimation(sim, source, target);
    return { source, target, delivered, minMs: +Math.min(...gaps).toFixed(3),
        maxMs: +Math.max(...gaps).toFixed(3), normal, fast };
}

function checkTiers(create, config) {
    const sim = create();
    const { rates, samples, recovery } = config;
    sim.start();
    sim.feed(rates[0], 1);
    const history = [sim.clock.hz];
    for (const rate of rates.slice(1)) {
        sim.feed(rate, samples);
        assert.equal(sim.clock.hz, rate, 'Downshift after one window');
        assertNear(sim.clock.step(750), Math.max(40, 2000 / rate), 1e-6, 'Long stall cap');
        assert.equal(sim.clock.step(-1), 0, 'Negative delta');
        assert.equal(sim.clock.step(20), 20, 'Regular delta');
        history.push(rate);
    }
    for (const rate of rates.slice(0, -1).reverse()) {
        const previous = sim.clock.hz;
        sim.feed(rate, samples * recovery - 1);
        assert.equal(sim.clock.hz, previous, 'Premature recovery');
        sim.feed(rate, 1);
        assert.equal(sim.clock.hz, rate, 'Recovery after clean windows');
        history.push(rate);
    }
    console.log('Tiers: ' + history.join(' -> '));
}

function checkJitter(create, config) {
    const sim = create();
    sim.start();
    sim.feed(60, config.samples + 1);
    for (let n = 0; n < 10; n++) {
        for (let i = 0; i < config.samples; i++) {
            sim.step(i === 2 ? 80 : 1000 / 60 + (i % 2 ? .45 : -.45));
            assert.equal(sim.clock.hz, 60, 'One stall per window should be tolerated');
        }
    }
    for (const [low, high] of [[50, 60], [30, 144]]) {
        for (let i = 0; i < 20; i++) {
            sim.feed(i % 2 ? high : low, config.samples);
            assert.equal(sim.clock.hz, low, 'Single-window reversal should not promote a tier');
        }
    }
    const prior = sim.ticks.length;
    sim.step(750);
    assert.equal(sim.ticks.length, prior + 1, 'A long gap must not trigger catch-up bursts');
    sim.feed(60, config.samples * config.recovery);
    assert.equal(sim.clock.hz, 60);

    sim.step(220);
    assert.equal(sim.clock.hz, 60, 'Do not downshift on a single long gap');
    sim.step(184);
    sim.step(191);
    assert.equal(sim.clock.hz, 30, 'Sustained long gaps must count');
    sim.feed(120, config.samples * config.recovery);
    assert.equal(sim.clock.hz, 120, 'Return to the supported rate after clean windows');
}

function checkChangingRates(create, config) {
    const sim = create();
    sim.start();
    sim.feed(30, config.samples + 1);
    const tiers = [sim.clock.hz];
    for (const source of [50, 60, 144, 50]) {
        sim.feed(source, config.samples);
        tiers.push(sim.clock.hz);
    }
    console.log('Mixed windows 30/50/60/144/50, chosen tiers: ' + tiers.join('/'));
    assert.deepEqual(tiers, [30, 30, 30, 50, 50], 'Use the lowest supported recovery tier');
}

function checkChangingSpeed(create, config) {
    const sim = create();
    const { context } = sim;
    context.readStart(1, 1);
    let seconds = 0;
    for (const source of [144, 120, 90, 60, 50, 30, 120, 240]) {
        sim.feed(source, source);
        seconds++;
        assertNear(sim.distance, 420 * (seconds - .006), 420 / 30 + 1, 'Cross-tier speed');
    }
    context.readStop(true);
    assertNear(sim.distance, 420 * (seconds - .006), .5 / config.scale + 1e-6, 'Total distance');
    console.log('Reading over ' + seconds + ' seconds: ' + sim.distance + ' CSS px');
}

function checkIntermediateRates(create, config) {
    const expected = 420 * (config.seconds - .006);
    const rows = [];
    for (const source of config.slowSources) {
        const sim = create();
        sim.start();
        sim.feed(source, 2 * source);
        sim.stop();
        sim.feed(source, 1);
        assert.equal(sim.clock.hz, 30);
        sim.context.readStart(1, 1);
        sim.feed(source, config.seconds * source);
        sim.context.readStop(true);
        rows.push({ source, target: sim.clock.hz, idealPx: +expected.toFixed(3),
            actualPx: +sim.distance.toFixed(3) });
    }
    console.table(rows);
    for (const row of rows) {
        assertNear(row.actualPx, expected, .5 / config.scale + .001, row.source + ' Hz reading');
    }
}

function checkLifecycle(create) {
    const sim = create();
    const { clock } = sim;
    const seen = [];
    const second = () => seen.push(2);
    const first = () => { seen.push(1); clock.cancel(second); };
    clock.request(first);
    clock.request(first);
    clock.request(second);
    sim.step(17);
    assert.deepEqual(seen, [1]);
    assert.equal(sim.pending, 0);
    clock.cancel(clock.request(second));
    assert.equal(sim.pending, 0, 'Cancel the last pending native frame immediately');
    sim.step(17);
    assert.equal(sim.pending, 0);
    assert.deepEqual(seen, [1]);
    sim.start();
    sim.hidden(true);
    assert.equal(sim.pending, 0);
    sim.step(500);
    sim.hidden(false);
    sim.step(17);
    assert.equal(sim.ticks.length, 1);
    sim.stop();
    sim.document.dispatchEvent(new Event('transitionrun'));
    sim.feed(60, 21);
    assert.equal(sim.pending, 0);
    const node = { scrollTop: 0 };
    for (const name of ['pointerdown', 'wheel']) {
        clock.scroll(node, 200);
        sim.feed(60, 2);
        const position = node.scrollTop;
        sim.window.dispatchEvent(new Event(name));
        sim.feed(60, 15);
        assert.equal(node.scrollTop, position);
        assert.equal(sim.pending, 0);
    }
    sim.start();
    sim.window.dispatchEvent(new Event('pagehide'));
    assert.equal(sim.pending, 0);
    console.log('No pending frame after cancel, pointer or wheel interruption, or pagehide');
}

function checkFallbacks(create) {
    const reduced = create({ reduced: true });
    const node = { scrollTop: 1 };
    reduced.clock.scroll(node, 100);
    reduced.document.dispatchEvent(new Event('transitionrun'));
    assert.equal(node.scrollTop, 100);
    assert.equal(reduced.pending, 0);
    const plain = create({ supports: false });
    plain.start();
    plain.feed(90, 180);
    assert.equal(plain.clock.hz, 60);
    assert.equal(plain.properties.size, 0);
    const options = { duration: 250, easing: 'ease' };
    const animation = plain.clock.animate({ animate: (_, opt) => opt }, [], options);
    assert.equal(animation.easing, 'ease');
}

function main(options = {}) {
    const config = { ...defaults, ...options };
    const sources = loadSources(config.assets);
    const create = overrides => simulate(sources, config, overrides);
    const tests = config.rates.map(rate => [rate, rate]).concat(config.caps);
    const rows = [];
    const run = (label, test) => {
        try { test(); }
        catch (error) {
            console.error('FAIL ' + label, error.stack);
            process.exitCode = 1;
        }
    };
    for (const [source, target] of tests) {
        run(source + ' Hz', () => rows.push(checkRate(create, config, source, target)));
    }
    console.table(rows);
    run('tiers', () => checkTiers(create, config));
    run('jitter', () => checkJitter(create, config));
    run('mixed recovery', () => checkChangingRates(create, config));
    run('cross-tier speed', () => checkChangingSpeed(create, config));
    run('intermediate sources', () => checkIntermediateRates(create, config));
    run('lifecycle', () => checkLifecycle(create));
    run('fallbacks', () => checkFallbacks(create));
    if (!process.exitCode) {
        console.log('PASS: deterministic simulation, no display measurements');
    }
}

main(process.argv[2] ? { assets: process.argv[2] } : {});
