'use strict';

// rail.js を合成の DOM と chrome で動かし、ページが投げる合成イベント（isTrusted=false）で
// レールが開かないこと・ドラッグが動かないこと、展開直後のクリックでタブを閉じないことを確かめる。

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'rail.js'), 'utf8');

class ClassList {
  constructor(node) { this.node = node; }
  _get() { return new Set(String(this.node.className || '').split(/\s+/).filter(Boolean)); }
  _set(set) { this.node.className = [...set].join(' '); }
  add(...names) { const s = this._get(); names.forEach(n => s.add(n)); this._set(s); }
  remove(...names) { const s = this._get(); names.forEach(n => s.delete(n)); this._set(s); }
  contains(name) { return this._get().has(name); }
  toggle(name, force) {
    const s = this._get();
    const on = force === undefined ? !s.has(name) : !!force;
    if (on) s.add(name); else s.delete(name);
    this._set(s);
    return on;
  }
}

class Node {
  constructor(tagName) {
    this.tagName = tagName;
    this.className = '';
    this.children = [];
    this.parent = null;
    this.listeners = {};
    this.style = {};
    this.dataset = {};
    this.attributes = {};
    this.hidden = false;
    this.title = '';
    this.classList = new ClassList(this);
    this.offsetWidth = 0;
    this.offsetHeight = 0;
  }
  set textContent(v) { this.children = []; this._text = String(v); }
  get textContent() { return this._text || ''; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter(f => f !== fn); }
  emit(type, event) { for (const fn of [...(this.listeners[type] || [])]) fn(event); }
  _adopt(child) {
    if (child.tagName === '#fragment') return child.children.splice(0).map(c => this._adopt(c)).flat();
    child.parent = this;
    return [child];
  }
  appendChild(child) { this.children.push(...this._adopt(child)); return child; }
  append(...children) { for (const c of children) this.appendChild(c); }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  replaceWith(other) {
    if (!this.parent) return;
    const i = this.parent.children.indexOf(this);
    if (i >= 0) this.parent.children.splice(i, 1, ...this.parent._adopt(other));
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); }
  contains(node) { return this === node || this.children.some(c => c.contains(node)); }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k] ?? null; }
  removeAttribute(k) { delete this.attributes[k]; }
  focus() {}
  blur() {}
  attachShadow() { this.shadowForTest = new Node('#shadow'); return this.shadowForTest; }
  find(pred) {
    if (pred(this)) return this;
    for (const c of this.children) { const f = c.find(pred); if (f) return f; }
    return null;
  }
}

function loadRail({ autoExpand }) {
  const clock = { now: 1000 };
  const sent = [];
  const document = new Node('#document');
  document.documentElement = new Node('html');
  document.visibilityState = 'visible';
  document.activeElement = null;
  document.createElement = tag => new Node(tag);
  document.createDocumentFragment = () => new Node('#fragment');
  document.getElementById = () => null;
  const listeners = { addListener() {} };
  const snapshot = {
    tabs: [{ id: 11, index: 0, title: 'Synthetic A', url: '', groupId: -1 },
      { id: 12, index: 1, title: 'Synthetic B', url: '', groupId: -1 }],
    groups: [], mode: 'translucent', position: 'right', autoExpand, span: null, free: null, lang: null
  };
  const chrome = {
    i18n: { getMessage: key => key, getUILanguage: () => 'en' },
    runtime: {
      lastError: undefined,
      getURL: p => `chrome-extension://synthetic/${String(p).replace(/^\//, '')}`,
      onMessage: listeners,
      onConnect: listeners,
      sendMessage(msg, cb) {
        sent.push(msg);
        if (msg && msg.type === 'rail-init' && typeof cb === 'function') cb(snapshot);
      }
    }
  };
  vm.runInNewContext(source, {
    document, chrome, console, URL,
    CSSStyleSheet: class { replaceSync() {} },
    location: { hostname: 'example.test' },
    window: { innerWidth: 1000, innerHeight: 800, addEventListener() {} },
    performance: { now: () => clock.now },
    setTimeout: () => 0,
    clearTimeout: () => {}
  });
  const host = document.documentElement.children[0];
  const shadow = host.shadowForTest;
  const byClass = name => shadow.find(n => n.classList.contains(name));
  const rail = byClass('rail');
  return { document, rail, byClass, sent, clock };
}

const ev = (extra) => ({
  isTrusted: false, button: 0, clientX: 0, clientY: 0,
  preventDefault() {}, stopPropagation() {}, ...extra
});

test('a synthetic mousemove at the edge does not open the rail', () => {
  const { document, rail } = loadRail({ autoExpand: true });
  document.emit('mousemove', ev({ isTrusted: false, clientX: 998, clientY: 200 }));
  assert.equal(rail.classList.contains('is-open'), false);
});

test('a real mousemove at the edge still opens the rail', () => {
  const { document, rail } = loadRail({ autoExpand: true });
  document.emit('mousemove', ev({ isTrusted: true, clientX: 998, clientY: 200 }));
  assert.equal(rail.classList.contains('is-open'), true);
});

test('a click on a row right after the rail opens does not close or switch tabs', () => {
  const { document, rail, byClass, sent, clock } = loadRail({ autoExpand: true });
  document.emit('mousemove', ev({ isTrusted: true, clientX: 998, clientY: 200 }));
  assert.equal(rail.classList.contains('is-open'), true);
  const close = byClass('close');
  const main = byClass('main');
  clock.now += 50;
  close.emit('click', ev({ isTrusted: true }));
  main.emit('click', ev({ isTrusted: true }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-close' || m.type === 'rail-activate'), []);
  clock.now += 1000;
  close.emit('click', ev({ isTrusted: true }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-close').map(m => m.tabId), [11]);
});

test('a click on the collapsed band works when the rail never opened', () => {
  const { byClass, sent } = loadRail({ autoExpand: false });
  byClass('main').emit('click', ev({ isTrusted: true }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-activate').map(m => m.tabId), [11]);
});

test('synthetic pointer events do not drive a grip drag', () => {
  const { document, rail, byClass, sent } = loadRail({ autoExpand: true });
  byClass('grip').emit('pointerdown', ev({ isTrusted: true, clientX: 990, clientY: 400 }));
  document.emit('pointermove', ev({ isTrusted: false, clientX: 100, clientY: 400 }));
  assert.equal(rail.classList.contains('is-dock-dragging'), false);
  document.emit('pointerup', ev({ isTrusted: false, clientX: 100, clientY: 400 }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-pref'), []);
});

test('a synthetic pointerdown on the grip does not start a drag', () => {
  const { document, rail, byClass } = loadRail({ autoExpand: true });
  byClass('grip').emit('pointerdown', ev({ isTrusted: false, clientX: 990, clientY: 400 }));
  document.emit('pointermove', ev({ isTrusted: true, clientX: 100, clientY: 400 }));
  assert.equal(rail.classList.contains('is-dock-dragging'), false);
});

test('a synthetic pointerdown on a span cap does not start a span drag', () => {
  const { rail, byClass } = loadRail({ autoExpand: true });
  byClass('cap-a').emit('pointerdown', ev({ isTrusted: false, clientX: 990, clientY: 10 }));
  assert.equal(rail.classList.contains('is-span-drag'), false);
});
