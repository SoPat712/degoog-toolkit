import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

for (const theme of ['literallygoogle', 'literallyapple']) {
    const source = await readFile(new URL(`./${theme}/scripts/search.js`, import.meta.url), 'utf8');
    const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

    test(`${theme}: server pagination preserves GET filters and leaves POST queries private`, () => {
        let navigated;
        let stopped = false;
        const link = {classList:{contains:()=>false}};
        const location = {href:'https://search.example/search?q=%21openalex+sleep&type=scientific+publications&lang=en&time=year',assign:url=>{navigated=url;}};
        const input = {value:'!openalex sleep'};
        const context = vm.createContext({
            URL, window:{location}, getResultsSearchInput:()=>input,
            getPageNumber:()=>2, getResultCount:()=>20, usesClientPagination:()=>false,
        });
        vm.runInContext(section('    function interceptPaginationClicks(', '    function observePagination('), context);
        const click = () => context.interceptPaginationClicks({
            target:{closest:()=>link}, preventDefault(){}, stopImmediatePropagation(){stopped=true;},
        });
        click();
        const url = new URL(navigated);
        assert.equal(url.searchParams.get('page'),'2');
        assert.equal(url.searchParams.get('q'),'!openalex sleep');
        assert.equal(url.searchParams.get('type'),'scientific publications');
        assert.equal(url.searchParams.get('lang'),'en');
        assert.equal(url.searchParams.get('time'),'year');
        assert.equal(stopped,true);
        navigated=undefined;stopped=false;
        location.href='https://search.example/search?type=scientific+publications';
        click();
        assert.equal(navigated,undefined);
        assert.equal(stopped,false);
        location.href='https://search.example/search?q=old+query';
        click();
        assert.equal(navigated,undefined, 'a stale URL must not expose a new input query');
    });

    test(`${theme}: a streaming batch restores display before returning, including errors`, () => {
        for (const previous of ['', 'grid', 'none']) {
            const values = new Map(previous ? [['display', previous]] : []);
            let layoutReads = 0;
            const list = {
                isConnected: true,
                style: {
                    getPropertyValue: key => values.get(key) || '',
                    getPropertyPriority: () => previous ? 'important' : '',
                    setProperty: (key, value) => values.set(key, value),
                    removeProperty: key => values.delete(key),
                },
                getBoundingClientRect() { layoutReads++; return {}; },
            };
            const context = vm.createContext({ getResultsList: () => list, getResultsPage: () => ({dataset:{}}), performance: {now:()=>0} });
            vm.runInContext(section('function runStreamingRenderBatch(', 'function onReady('), context);
            const result = context.runStreamingRenderBatch(() => {
                assert.equal(values.get('display'), 'none');
                return 42;
            });
            assert.equal(result, 42);
            assert.equal(values.get('display') || '', previous);
            assert.equal(layoutReads, 1);
            assert.throws(() => context.runStreamingRenderBatch(() => { throw new Error('renderer failed'); }), /renderer failed/);
            assert.equal(values.get('display') || '', previous);
            assert.equal(layoutReads, 2);
        }
    });

    test(`${theme}: engine accordions toggle once and preserve choice through replacement`, () => {
        const makePanel = () => {
            const classes = new Set();
            const attrs = new Map();
            const toggle = {setAttribute:(k,v)=>attrs.set(k,v), closest:()=>panel};
            const panel = {
                classList: {contains:k=>classes.has(k), toggle:(k,on)=>on?classes.add(k):classes.delete(k)},
                querySelector:()=>toggle,
            };
            return {panel, toggle, attrs};
        };
        const rootAttrs = new Map();
        let click;
        const root = {
            hasAttribute:k=>rootAttrs.has(k), setAttribute:(k,v)=>rootAttrs.set(k,v),
            getAttribute:k=>rootAttrs.get(k) ?? null, contains:()=>true,
            addEventListener:(name,fn,capture)=>{assert.equal(capture,true);click=fn;},
        };
        const context = vm.createContext({
            USER_ATTR_ENGINE:'engine-choice', USER_ATTR_RELATED:'related-choice', USER_ATTR_KNOWLEDGE:'knowledge-choice',
            isEnginePerformancePanel:()=>true, isRelatedSearchesPanel:()=>false, isKnowledgePanel:()=>false,
            getEngineMode:()=> 'open', isSearching:()=>true, shouldEngineBeOpen:()=>true,
            slides:new WeakMap(), enginesShown:new WeakMap(), slidesHere:()=>false, heightOf:()=>0,
            MutationObserver:class {observe() {}},
        });
        vm.runInContext(section('    function syncEngineAccordion(', '    function syncRelatedAccordion(') + section('    function bindSidebar(', '    function observeSearchLifecycle('), context);
        context.bindSidebar(root);
        let {panel,toggle,attrs} = makePanel();
        const activate = () => {
            let stopped = false;
            click({target:{closest:()=>toggle}, preventDefault(){}, stopPropagation(){stopped=true;}});
            assert.ok(stopped, 'native duplicate listeners must not also toggle');
        };
        activate();
        assert.equal(panel.classList.contains('open'), true);
        assert.equal(attrs.get('aria-expanded'), 'true');
        activate();
        assert.equal(panel.classList.contains('open'), false);
        assert.equal(rootAttrs.get('engine-choice'), 'false');
        ({panel,toggle,attrs} = makePanel());
        context.syncEngineAccordion(panel,root);
        assert.equal(panel.classList.contains('open'), false, 'stream completion must not override a manual collapse');
        assert.equal(attrs.get('aria-expanded'), 'false');
    });
}

class FakeElement {
    constructor({ tag = 'div', open = false, editable = false, href = '' } = {}) {
        this.tag = tag;
        this.href = href;
        this.isContentEditable = editable;
        this.attrs = new Map();
        this.dataset = {};
        this.style = {};
        this.listeners = {};
        const classes = new Set(open ? ['open'] : []);
        this.classList = {
            add: (...names) => names.forEach(name => classes.add(name)),
            remove: (...names) => names.forEach(name => classes.delete(name)),
            contains: name => classes.has(name),
        };
    }
    setAttribute(key, value) { this.attrs.set(key, String(value)); }
    getAttribute(key) { return this.attrs.has(key) ? this.attrs.get(key) : null; }
    hasAttribute(key) { return this.attrs.has(key); }
    removeAttribute(key) { this.attrs.delete(key); }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    querySelector() { return (this.child ??= new FakeElement()); }
    closest(selector) {
        const matches = selector.split(',').map(part => part.trim()).some(part =>
            part === this.tag || (part === 'a[href]' && this.tag === 'a' && this.href) || part === `#${this.id}`);
        return matches ? this : null;
    }
}

for (const theme of ['literallygoogle', 'literallyapple']) {
    const source = await readFile(new URL(`./${theme}/scripts/search.js`, import.meta.url), 'utf8');
    const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
    const textEntry = section('function isTextEntryTarget(', 'function nodeStartsSearch(');

    test(`${theme}: text entry targets are recognized for key handlers`, () => {
        const context = vm.createContext({ Element: FakeElement, HTMLElement: FakeElement });
        vm.runInContext(textEntry, context);
        for (const tag of ['input', 'textarea', 'select']) assert.equal(context.isTextEntryTarget(new FakeElement({ tag })), true, tag);
        assert.equal(context.isTextEntryTarget(new FakeElement({ editable: true })), true, 'contenteditable');
        assert.equal(context.isTextEntryTarget(new FakeElement({ tag: 'button' })), false);
        assert.equal(context.isTextEntryTarget(new FakeElement()), false);
        assert.equal(context.isTextEntryTarget(null), false);
    });

    test(`${theme}: preview arrow keys leave text fields and the filter control alone`, () => {
        const start = source.indexOf('            e => {\n                if (isVideosTabActive()) return;\n                if (e.key !== "ArrowLeft"');
        const end = source.indexOf('\n            },\n            true,', start);
        assert.ok(start > 0 && end > start);
        const moves = [];
        const panel = new FakeElement({ open: true });
        let lightbox = new FakeElement();
        const context = vm.createContext({
            Element: FakeElement, HTMLElement: FakeElement, panel,
            document: { getElementById: id => (id === 'img-lightbox' ? lightbox : null) },
            isVideosTabActive: () => false,
            navigatePreviewByVisualOrder: direction => moves.push(direction),
        });
        vm.runInContext(textEntry, context);
        const handler = vm.runInContext(`(${source.slice(start, end + '\n            }'.length).trim()})`, context);
        const press = (target, extra = {}) => {
            let prevented = false;
            handler({ key: 'ArrowLeft', target, preventDefault() { prevented = true; }, stopImmediatePropagation() {}, ...extra });
            return prevented;
        };
        assert.equal(press(new FakeElement({ tag: 'input' })), false, 'caret movement in the search box');
        assert.equal(press(new FakeElement({ editable: true })), false);
        const radio = new FakeElement({ tag: 'button' });
        radio.closest = selector => (selector === '#lg-image-filter-control' ? radio : null);
        assert.equal(press(radio), false, 'filter radios keep arrow navigation');
        assert.equal(press(new FakeElement(), { altKey: true }), false, 'browser history shortcut');
        assert.deepEqual(moves, []);
        assert.equal(press(new FakeElement()), true);
        assert.deepEqual(moves, [-1]);
        lightbox = new FakeElement({ open: true });
        let stopped = false;
        assert.equal(press(new FakeElement(), { stopImmediatePropagation() { stopped = true; } }), false);
        assert.equal(stopped, true, 'core must not move the preview either');
        assert.deepEqual(moves, [-1], 'the preview behind the lightbox stays put');
    });

    test(`${theme}: preview arrows follow the grid and stop at its ends`, () => {
        const clicks = [];
        const card = (top, left, selected = false) => ({
            offsetParent: {}, selected,
            getBoundingClientRect: () => ({ top, left }),
            scrollIntoView() {}, dispatchEvent() { clicks.push(this); },
        });
        const cards = [card(0, 200), card(0, 0, true), card(300, 0)];
        const context = vm.createContext({
            MouseEvent: class {}, window: {},
            document: {
                querySelectorAll: () => cards,
                querySelector: () => cards.find(item => item.selected),
            },
        });
        vm.runInContext(section('    function getVisualImageCards() {', '    function syncMp2DownloadVisibility('), context);
        context.navigatePreviewByVisualOrder(-1);
        assert.deepEqual(clicks, [], 'the first picture has nothing before it');
        context.navigatePreviewByVisualOrder(1);
        assert.deepEqual(clicks, [cards[0]], 'the next picture is the one to its right');
        cards[1].selected = false;
        cards[2].selected = true;
        context.navigatePreviewByVisualOrder(1);
        assert.deepEqual(clicks, [cards[0]], 'the last picture does not wrap to the first');

        // Core turns an arrow off when the column beside the picture is empty.
        const arrows = { prev: { disabled: true }, next: { disabled: true } };
        const panel = {
            classList: { contains: () => true },
            querySelector: selector => arrows[selector.replace('#media-preview-', '')],
        };
        context.isVideosTabActive = () => false;
        const off = index => {
            cards.forEach((item, at) => { item.selected = at === index; });
            context.syncPreviewArrows(panel);
            return [arrows.prev.disabled, arrows.next.disabled];
        };
        assert.deepEqual(off(1), [true, false], 'the first picture only has a next one');
        assert.deepEqual(off(0), [false, false], 'one in between has both');
        assert.deepEqual(off(2), [false, true], 'the last one only has a previous one');
    });

    test(`${theme}: engine scores decide the order of pictures, however late they arrive`, () => {
        const start = source.indexOf('/* Core never moves a picture that is on screen');
        const code = source.slice(start, source.indexOf('/* Core packs the image columns', start));
        assert.ok(start > 0 && code.length > 500);
        const picture = (name, score) => ({ url: `https://example.com/${name}`, name, score });
        let list = [], settled = false, search = 1, ranking = null, sets = 0, grid = {}, ready;
        const results = {
            current: () => ({ search, settled }),
            list: () => [...list],
            setRanking(id, value) { ranking = value; sets++; },
        };
        const context = vm.createContext({
            window: {
                degoog: { results },
                addEventListener(type, listener, capture) {
                    assert.equal(type, 'degoog-results-ready');
                    assert.equal(capture, true, 'set before a plugin sets its own ranking, which then wins');
                    ready = listener;
                },
            },
            document: { querySelector: () => grid },
            onReady: callback => callback(),
        });
        grid = null;
        vm.runInContext(code, context);
        assert.equal(sets, 0, 'the Web tab keeps its own order');
        grid = {};
        const show = next => {
            list = next;
            ready();
            list = [...list].sort(ranking.compare);
            return list.map(item => item.name).join(' ');
        };
        assert.equal(show([picture('a', 10), picture('b', 9)]), 'a b');
        const late = [picture('late1', 100), picture('late2', 10)];
        assert.equal(show([...list, ...late]), 'late1 a late2 b', 'a late engine with a high score goes on top');
        settled = true;
        assert.equal(show(list), 'late1 a late2 b');
        assert.equal(show([...list, picture('next1', 50), picture('next2', 40)]), 'late1 a late2 b next1 next2',
            'a later page stays behind the first');
        assert.equal(show([...list, picture('last', 90)]), 'late1 a late2 b next1 next2 last');
        const again = picture('again', 70);
        assert.equal(show([list[0], again, ...list.slice(1)]), 'late1 again a late2 b next1 next2 last',
            'an engine that is tried again takes its place too');
        assert.equal(sets, 1, 'set once for each search');
        search = 2; settled = false;
        assert.equal(show([picture('next1', 1), picture('b', 2)]), 'b next1', 'a new search starts over');
        assert.equal(sets, 2);
        delete context.window.degoog;
        search = 3;
        ready();
        assert.equal(sets, 2, 'an older degoog keeps its own order');
    });

    test(`${theme}: streamed batches keep an open lightbox visible and keyboard-safe`, () => {
        let keydown;
        const counts = { zoom: 0, close: 0 };
        const context = vm.createContext({
            Element: FakeElement, HTMLElement: FakeElement, HTMLImageElement: class extends FakeElement {},
            MutationObserver: class { observe() {} },
            document: { addEventListener: (type, handler) => { if (type === 'keydown') keydown = handler; } },
            getThemeTranslation: key => key,
            syncLightboxOpenState() {}, queueLightboxTransformOrigin() {},
            cycleLightboxZoom: () => counts.zoom++, closeLightbox: () => counts.close++,
        });
        vm.runInContext(textEntry + section('    function ensureLightbox() {', '    function openLightboxFromPreview('), context);
        const lightbox = new FakeElement({ open: true });
        lightbox.dataset.zoomLevel = '2';
        context.getLightbox = () => lightbox;
        context.getLightboxStage = () => null;
        context.getLightboxImage = () => null;

        context.ensureLightbox();
        assert.equal(lightbox.hasAttribute('hidden'), false, 'results-ready re-run must not hide an open lightbox');
        assert.notEqual(lightbox.getAttribute('aria-hidden'), 'true');
        assert.equal(lightbox.dataset.zoomLevel, '2', 'zoom survives streamed batches');

        let stopped = false;
        const key = (name, target) => {
            let prevented = false;
            keydown({ key: name, target, preventDefault() { prevented = true; }, stopImmediatePropagation() { stopped = true; } });
            return prevented;
        };
        assert.equal(key('Enter', new FakeElement({ tag: 'button' })), false, 'Enter activates the focused close button');
        assert.equal(key(' ', new FakeElement({ tag: 'input' })), false, 'Space still types');
        assert.equal(counts.zoom, 0);
        assert.equal(key('Enter', new FakeElement()), true);
        assert.equal(counts.zoom, 1);
        assert.equal(key('Escape', new FakeElement()), true);
        assert.equal(counts.close, 1);
        assert.equal(stopped, true, 'Escape closes the lightbox only, not the preview under it');

        const closed = new FakeElement();
        closed.dataset.lgLightboxWired = '1';
        context.getLightbox = () => closed;
        context.ensureLightbox();
        assert.equal(closed.hasAttribute('hidden'), true, 'a closed lightbox is still initialized hidden');
        assert.equal(closed.getAttribute('aria-hidden'), 'true');
    });

    test(`${theme}: favicons come from core's signed result URLs`, () => {
        class FakeImage extends FakeElement { set src(value) { this.setAttribute('src', value); } }
        const results = [{ favicon: '' }, { favicon: '/api/proxy/favicon?domain=example.com&sig=abc&s=32' }];
        const context = vm.createContext({ HTMLImageElement: FakeImage, window: { degoog: { results: { list: () => results } } } });
        vm.runInContext(section('function getCurrentResults(', 'function getResultsSearchInput('), context);
        const card = idx => {
            const img = new FakeImage({ tag: 'img' });
            img.hidden = true;
            return { img, dataset: { idx: String(idx) }, querySelector: () => img };
        };
        const signed = card(1);
        context.syncImageCardFavicon(signed, context.getCurrentResults());
        assert.equal(signed.img.getAttribute('src'), results[1].favicon);
        assert.equal(signed.img.hidden, false);
        const unsigned = card(0);
        context.syncImageCardFavicon(unsigned, context.getCurrentResults());
        assert.equal(unsigned.img.getAttribute('src'), null, 'no favicon provider: keep the placeholder hidden');
        assert.equal(unsigned.img.hidden, true);
        context.window.degoog = { results: { list() { throw new Error('not ready'); } } };
        assert.equal(context.getCurrentResults().length, 0);

        const coreFavicon = new FakeElement({ tag: 'img' });
        coreFavicon.setAttribute('src', results[1].favicon);
        const header = new FakeImage({ tag: 'img' });
        header.style.display = 'block';
        const link = { href: 'https://example.com/cat' };
        const nodes = {
            '#media-preview-info': { querySelector: () => link },
            '#mp2-favicon': header,
            '#mp2-host': new FakeElement(),
            '#media-preview-favicon-wrap img': coreFavicon,
        };
        const panel = { querySelector: selector => nodes[selector] ?? null };
        const preview = vm.createContext({ URL, tuneFavicon() {} });
        vm.runInContext(section('    function getCorePreviewFaviconSrc(', '    function tuneFavicon(') + section('    function syncMeta(', '    function isVideosTabActive('), preview);
        preview.syncMeta(panel);
        assert.equal(header.getAttribute('src'), results[1].favicon, 'preview header reuses the signed core favicon');
        nodes['#media-preview-favicon-wrap img'] = null;
        preview.syncMeta(panel);
        assert.equal(header.getAttribute('src'), null);
        assert.equal(header.style.display, 'none');
    });
}

for (const theme of ['literallygoogle', 'literallyapple']) {
    const source = await readFile(new URL(`./${theme}/scripts/search.js`, import.meta.url), 'utf8');
    const start = source.indexOf('    const TYPE_ATTR = ');
    const typeSync = source.slice(start, source.indexOf('    function init() {', start));
    const typeAttr = theme === 'literallygoogle' ? 'data-lg-search-type' : 'data-la-search-type';

    test(`${theme}: tabs core will ignore after an image-only search do not flip the layout`, () => {
        const makeTab = (type, active = false) => {
            const tab = new FakeElement();
            tab.dataset.type = type;
            if (active) tab.classList.add('active');
            tab.closest = () => tab;
            return tab;
        };
        const tabList = [makeTab('web'), makeTab('images', true), makeTab('videos')];
        let click;
        const tabs = {
            addEventListener: (type, handler, capture) => {
                if (type !== 'click') return;
                assert.equal(capture, true);
                click = handler;
            },
            contains: () => true,
            querySelectorAll: () => tabList,
        };
        const root = new FakeElement();
        root.setAttribute(typeAttr, 'images');
        const input = { value: '' };
        let current = () => ({ query: '' });
        const window = {
            location: { search: '?type=images' },
            degoog: { results: { current: () => current() } },
            dispatchEvent() {},
        };
        const context = vm.createContext({
            window, URLSearchParams, Event: class {}, MutationObserver: class { observe() {} },
            getResultsPage: () => root, getResultsTabs: () => tabs, getResultsSearchInput: () => input,
            getActiveResultsTab: () => tabList.find(tab => tab.classList.contains('active')),
        });
        vm.runInContext(typeSync, context);
        context.bindTabsClick();
        const clickTab = type => click({ target: tabList.find(tab => tab.dataset.type === type) });

        clickTab('web');
        assert.equal(root.getAttribute(typeAttr), 'images', 'image-only search: core ignores the click, so must the theme');
        context.syncInertTabs();
        assert.deepEqual(tabList.map(tab => tab.getAttribute('aria-disabled')), ['true', null, 'true']);

        current = () => ({ query: '!w cats' });
        clickTab('web');
        assert.equal(root.getAttribute(typeAttr), 'web', 'text and bang queries still switch optimistically');
        context.syncInertTabs();
        assert.deepEqual(tabList.map(tab => tab.getAttribute('aria-disabled')), [null, null, null]);

        root.setAttribute(typeAttr, 'images');
        window.degoog = undefined;
        clickTab('videos');
        assert.equal(root.getAttribute(typeAttr), 'images', 'without the results API, an empty URL query is inert');
        window.location.search = '?q=cats&type=images';
        clickTab('videos');
        assert.equal(root.getAttribute(typeAttr), 'videos');
    });
}

for (const theme of ['literallygoogle', 'literallyapple']) {
    test(`${theme}: dragging a sheet down from the top of its content closes it`, async () => {
        const source = await readFile(new URL(`./${theme}/scripts/search.js`, import.meta.url), 'utf8');
        const start = source.indexOf('const PHONE_SHEET_QUERY = window.matchMedia(');
        const end = source.indexOf('function placeBelowAnchor(', start);
        assert.ok(start > 0 && end > start);
        const handlers = {};
        const style = new Map();
        const panel = {
            scrollTop: 0,
            getBoundingClientRect: () => ({}),
            addEventListener: (type, handler) => { handlers[type] = handler; },
            style: { removeProperty: key => style.delete(key), set transform(value) { style.set('transform', value); }, set transition(value) { style.set('transition', value); } },
        };
        let closes = 0;
        const context = vm.createContext({ window: { matchMedia: () => ({ matches: true }) } });
        vm.runInContext(`${source.slice(start, end)}; this.wireSheetSwipe = wireSheetSwipe;`, context);
        const content = { scrollTop: 0, parentElement: panel };
        context.wireSheetSwipe(panel, { matches: true }, () => closes++);
        const drag = (dy, ms, extra = {}) => {
            let prevented = false;
            handlers.touchstart({ target: content, touches: [{ clientY: 100 }], timeStamp: 0, ...extra });
            handlers.touchmove({ touches: [{ clientY: 100 + dy }], preventDefault: () => { prevented = true; } });
            handlers.touchend({ changedTouches: [{ clientY: 100 + dy }], timeStamp: ms });
            return prevented;
        };
        assert.equal(drag(200, 300), true, 'the sheet follows the finger instead of overscrolling');
        assert.equal(closes, 1, 'a long drag closes the sheet');
        assert.equal(style.size, 0, 'the inline drag position is cleared');
        drag(60, 400);
        assert.equal(closes, 1, 'a short, slow drag springs back');
        drag(60, 40);
        assert.equal(closes, 2, 'a quick flick closes the sheet');
        drag(-200, 300);
        assert.equal(closes, 2, 'moving up scrolls the content');
        for (const scrolled of [panel, content]) {
            scrolled.scrollTop = 120;
            assert.equal(drag(200, 300), false, 'a scrolled sheet scrolls back instead of closing');
            scrolled.scrollTop = 0;
        }
        assert.equal(closes, 2);
    });
}
