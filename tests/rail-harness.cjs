'use strict';

// rail.js を合成の DOM と chrome で動かすための土台（テストから require する。値はすべて合成）。

const fs = require('node:fs');
const path = require('node:path');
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

function syntheticTabs() {
  return [{ id: 11, index: 0, title: 'Synthetic A', url: '', groupId: -1 },
    { id: 12, index: 1, title: 'Synthetic B', url: '', groupId: -1 }];
}

// snapshot: rail-init への返事の中身（既定値に上書きする分だけ渡す）
// onInit: rail-init を受けたときの返事を差し替える（msg を受けて snapshot を返す）
// getMessage: chrome.i18n.getMessage の代わり（既定はキーをそのまま返す）
function loadRail({ autoExpand = false, snapshot: extra = {}, onInit, getMessage = key => key } = {}) {
  const clock = { now: 1000 };
  const sent = [];
  const messageListeners = [];
  const document = new Node('#document');
  document.documentElement = new Node('html');
  document.visibilityState = 'visible';
  document.activeElement = null;
  document.createElement = tag => new Node(tag);
  document.createDocumentFragment = () => new Node('#fragment');
  document.getElementById = () => null;
  const snapshot = {
    tabs: syntheticTabs(),
    groups: [], mode: 'translucent', position: 'right', autoExpand, span: null, free: null, lang: null,
    ...extra
  };
  const chrome = {
    i18n: { getMessage, getUILanguage: () => 'en' },
    runtime: {
      lastError: undefined,
      getURL: p => `chrome-extension://synthetic/${String(p).replace(/^\//, '')}`,
      onMessage: { addListener(fn) { messageListeners.push(fn); } },
      onConnect: { addListener() {} },
      sendMessage(msg, cb) {
        sent.push(msg);
        if (msg && msg.type === 'rail-init' && typeof cb === 'function') {
          const resp = onInit ? onInit(msg) : snapshot;
          if (resp) cb(resp);
        }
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
  const list = byClass('list');
  const rowOf = tabId => list.children.find(n => n.dataset.tabId === String(tabId));
  // background からの配信を渡す。sendResponse で返された値があれば返す
  const dispatch = (msg) => {
    let reply;
    for (const fn of messageListeners) fn(msg, {}, (r) => { reply = r; });
    return reply;
  };
  const pushTabs = (tabs, more = {}) => dispatch({ ...snapshot, type: 'rail-tabs', tabs, ...more });
  return { document, rail, list, byClass, rowOf, sent, clock, dispatch, pushTabs, snapshot };
}

const ev = (extra) => ({
  isTrusted: false, button: 0, clientX: 0, clientY: 0,
  preventDefault() {}, stopPropagation() {}, ...extra
});

module.exports = { loadRail, ev, syntheticTabs };
