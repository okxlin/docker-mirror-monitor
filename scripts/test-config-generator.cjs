#!/usr/bin/env node
// Execute the page's real generator and event handlers without third-party DOM packages.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'main.go'), 'utf8');
const start = source.indexOf('// 获取分组的registry域名');
const end = source.indexOf("document.querySelectorAll('.site-url')", start);
assert.ok(start >= 0 && end > start, 'the actual generator must be present in main.go');
const generator = source.slice(start, end);

function htmlText(html) {
    return html.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ({
        amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'",
    })[name]);
}

class Element {
    constructor(dataset = {}) {
        this.dataset = dataset;
        this.listeners = {};
        this.children = {};
        this.textContent = '';
        this.innerHTML = '';
        const classes = new Set();
        this.classList = {
            add: name => classes.add(name),
            remove: name => classes.delete(name),
            contains: name => classes.has(name),
            toggle(name, force) {
                const enabled = force === undefined ? !classes.has(name) : force;
                if (enabled) classes.add(name); else classes.delete(name);
                return enabled;
            },
        };
    }
    addEventListener(name, handler) { (this.listeners[name] ||= []).push(handler); }
    dispatch(name) { (this.listeners[name] || []).forEach(handler => handler({ target: this })); }
    querySelector(selector) { return this.children[selector] || null; }
    querySelectorAll(selector) {
        if (selector === '.mirror-option') return this.options || [];
        if (selector === '.mirror-checkbox') return (this.options || []).map(opt => opt.checkbox);
        throw new Error('unsupported fixture selector: ' + selector);
    }
    closest(selector) {
        assert.equal(selector, '.mirror-option');
        return this.option;
    }
    get innerText() { return htmlText(this.innerHTML); }
}

function fixture({ official = 'https://registry-1.docker.io', type = 'docker',
    targets = [], recommended, onlyOnline = true, templates = {} } = {}) {
    const group = new Element({ groupId: 'fixture', officialUrl: official });
    group.options = targets.map(target => {
        const option = new Element({ name: target.name || 'mirror', url: target.url, status: target.status || 'healthy' });
        const checkbox = new Element();
        checkbox.checked = !!target.checked;
        checkbox.disabled = false;
        checkbox.option = option;
        option.checkbox = checkbox;
        option.children['.mirror-checkbox'] = checkbox;
        const url = new Element();
        url.textContent = target.url;
        option.children['.mirror-url'] = url;
        return option;
    });
    ['.config-type', '.config-output', '.use-recommended', '.select-all-online', '.clear-selection', '.copy-config']
        .forEach(selector => { group.children[selector] = new Element(); });
    group.children['.config-type'].value = type;
    const defaults = Object.fromEntries(['docker', 'podman', 'containerd', 'nerdctl'].map(name => [name, {
        title: name + ' title <&"\'>', steps: ['Configure {registry} <&"\'>'],
    }]));
    const copied = [];
    const context = vm.createContext({
        URL,
        document: {
            getElementById: id => id === 'group-fixture' ? group : null,
            querySelectorAll(selector) {
                assert.equal(selector, '.group-content');
                return [group];
            },
        },
        configTemplates: { empty_hint: '// Select a mirror <&"\'>', ...defaults, ...templates },
        recommendedMirrors: recommended === undefined ? {} : { fixture: recommended },
        recommendedOnlyOnline: onlyOnline,
        copyText: text => copied.push(text),
    });
    vm.runInContext(generator, context, { filename: 'main.go:config-generator' });
    return {
        group,
        options: group.options,
        click: selector => group.querySelector(selector).dispatch('click'),
        type(value) {
            group.querySelector('.config-type').value = value;
            group.querySelector('.config-type').dispatch('change');
        },
        select(index, checked = true) {
            group.options[index].checkbox.checked = checked;
            group.options[index].checkbox.dispatch('change');
        },
        selected: () => Array.from(context.getSelectedMirrorsForGroup('fixture')),
        text: () => group.querySelector('.config-output').innerText,
        html: () => group.querySelector('.config-output').innerHTML,
        copied,
    };
}

function dockerJSON(text) {
    const start = text.indexOf('{\n');
    assert.ok(start >= 0, 'Docker Hub must produce daemon.json');
    return JSON.parse(text.slice(start));
}

test('non-Hub Docker output explains prefix pulls instead of producing daemon.json', () => {
    const page = fixture({ official: 'https://ghcr.io/v2/', targets: [{ url: 'https://mirror.example:5443/ghcr/v2/', checked: true }] });
    assert.doesNotMatch(page.text(), /registry-mirrors|\{\s*\n/);
    assert.match(page.text(), /Docker Hub/);
    assert.match(page.text(), /ghcr\.io\/<namespace>\/<image>:<tag>/);
    assert.match(page.text(), /mirror\.example:5443\/ghcr\/<namespace>\/<image>:<tag>/);
    assert.match(page.text(), /docker pull/);
});

test('Docker Hub aliases generate normalized, deduplicated mirror URLs', () => {
    for (const official of ['https://registry-1.docker.io/v2/', 'https://docker.io/', 'https://index.docker.io/v2']) {
        const page = fixture({ official, targets: [
            { url: 'https://mirror.example:5443/cache/v2/', checked: true },
            { url: 'https://mirror.example:5443/cache/', checked: true },
            { url: 'http://[2001:db8::1]:5000/prefix/v2', checked: true },
            { url: 'https://mirror.example/v2/nested/v20///', checked: true },
        ] });
        assert.deepEqual(dockerJSON(page.text())['registry-mirrors'], [
            'https://mirror.example:5443/cache', 'http://[2001:db8::1]:5000/prefix',
            'https://mirror.example/v2/nested/v20',
        ]);
        page.type('podman');
        assert.match(page.text(), /prefix = "docker\.io"/);
    }
});

test('official sources and Hub aliases are disabled references in every selection path', () => {
    const page = fixture({ targets: [
        { url: 'https://registry-1.docker.io/v2/' },
        { url: 'https://docker.io/' },
        { url: 'https://index.docker.io/v2' },
        { url: 'https://mirror.example/cache/v2/' },
        { url: 'https://mirror.example/cache/', status: 'error' },
    ], recommended: ['https://registry-1.docker.io', 'https://docker.io', 'https://mirror.example/cache'] });
    for (const option of page.options.slice(0, 3)) {
        assert.equal(option.checkbox.disabled, true);
        assert.match(option.querySelector('.mirror-url').textContent, /官方.*参考/);
    }
    page.click('.use-recommended');
    assert.deepEqual(page.selected(), ['https://mirror.example/cache']);
    assert.deepEqual(page.options.map(opt => opt.checkbox.checked), [false, false, false, true, false]);
    page.click('.select-all-online');
    assert.deepEqual(page.options.map(opt => opt.checkbox.checked), [false, false, false, true, false]);
    page.select(0); // Even programmatically checked references must never enter configuration.
    assert.deepEqual(dockerJSON(page.text())['registry-mirrors'], ['https://mirror.example/cache']);
    page.click('.clear-selection');
    assert.deepEqual(page.selected(), []);
    assert.match(page.text(), /Select a mirror/);
});

test('default recommendation counts only mirrors and retains five-mirror limit', () => {
    const page = fixture({ targets: [
        { url: 'https://registry-1.docker.io/v2/' },
        ...Array.from({ length: 6 }, (_, i) => ({ url: 'https://mirror' + i + '.example/v2/' })),
    ] });
    page.click('.use-recommended');
    assert.deepEqual(dockerJSON(page.text())['registry-mirrors'], [
        'https://mirror0.example', 'https://mirror1.example', 'https://mirror2.example',
        'https://mirror3.example', 'https://mirror4.example',
    ]);
});

test('non-Hub official endpoint uses exact host, port and path identity', () => {
    const page = fixture({ official: 'https://registry.example:5443/upstream/v2/', type: 'podman', targets: [
        { url: 'https://registry.example:5443/upstream/', checked: true },
        { url: 'https://registry.example:5443/upstream/v2', checked: true },
        { url: 'https://registry.example:5443/other/v2/', checked: true },
        { url: 'https://registry.example:5444/upstream/v2/', checked: true },
    ] });
    assert.deepEqual(page.selected(), ['https://registry.example:5443/other', 'https://registry.example:5444/upstream']);
    assert.deepEqual(page.options.map(opt => opt.checkbox.disabled), [true, true, false, false]);
});

test('Podman, Containerd and Nerdctl retain arbitrary registry support and path prefixes', () => {
    const page = fixture({ official: 'http://[2001:db8::2]:5000/v2/', type: 'podman', targets: [
        { url: 'http://[2001:db8::1]:5001/cache/v2/', checked: true },
        { url: 'https://mirror.example/prefix&value/v2', checked: true },
    ] });
    assert.match(page.text(), /prefix = "\[2001:db8::2\]:5000"/);
    assert.match(page.text(), /location = "\[2001:db8::1\]:5001\/cache"/);
    assert.doesNotMatch(page.text(), /location = "http/);
    page.type('containerd');
    assert.match(page.text(), /mirrors\."\[2001:db8::2\]:5000"/);
    assert.match(page.text(), /"http:\/\/\[2001:db8::1\]:5001\/cache"/);
    page.type('nerdctl');
    assert.match(page.text(), /server = "http:\/\/\[2001:db8::2\]:5000"/);
    assert.match(page.text(), /\[host\."https:\/\/mirror\.example\/prefix&value"\]/);
    page.click('.copy-config');
    assert.equal(page.copied[0], page.text());
    assert.doesNotMatch(page.copied[0], /<span/);
});

test('HTML escaping survives normalization, instructions, templates and the empty state', () => {
    const page = fixture({ official: 'https://ghcr.io', targets: [{ url: 'https://mirror.example/prefix&value/v2/', checked: true }] });
    assert.match(page.html(), /prefix&amp;value/);
    assert.match(page.html(), /&lt;namespace&gt;/);
    assert.doesNotMatch(page.html(), /<namespace>|<image>/);
    page.type('podman');
    assert.match(page.html(), /title &lt;&amp;&quot;&#39;&gt;/);
    assert.match(page.html(), /Configure ghcr\.io &lt;&amp;&quot;&#39;&gt;/);
    page.click('.clear-selection');
    assert.match(page.html(), /mirror &lt;&amp;&quot;&#39;&gt;/);
    assert.doesNotMatch(page.html(), /<&/);
});

test('configured offline recommendations never enable official references', () => {
    const page = fixture({ official: 'https://quay.io', onlyOnline: false, targets: [
        { url: 'https://quay.io/v2/', status: 'error' },
        { url: 'https://mirror.example/quay/v2/', status: 'error' },
    ], recommended: ['https://quay.io/', 'https://mirror.example/quay/'] });
    page.click('.use-recommended');
    assert.deepEqual(page.options.map(opt => opt.checkbox.checked), [false, true]);
    assert.deepEqual(page.selected(), ['https://mirror.example/quay']);
});

test('lookalike hosts and custom Hub paths or ports never receive daemon.json', () => {
    for (const official of ['https://docker.io.example', 'https://docker.io:5443',
        'https://registry-1.docker.io/prefix', 'https://index.docker.io/v20']) {
        const page = fixture({ official, targets: [{ url: 'https://mirror.example/v2/', checked: true }] });
        assert.doesNotMatch(page.text(), /registry-mirrors|\{\s*\n/);
        assert.match(page.text(), /docker pull/);
    }
});

test('quote and tag characters in mirror paths remain escaped in every output type', () => {
    const page = fixture({ targets: [{ url: 'https://mirror.example/cache"\'<script>&value/v2/', checked: true }] });
    const endpoint = "https://mirror.example/cache%22'%3Cscript%3E&value";
    assert.deepEqual(dockerJSON(page.text())['registry-mirrors'], [endpoint]);
    for (const type of ['docker', 'podman', 'containerd', 'nerdctl']) {
        page.type(type);
        assert.doesNotMatch(page.html(), /<script>|<script\s|<\/script>/);
        assert.match(page.html(), /%22&#39;%3Cscript%3E&amp;value/);
    }
});
