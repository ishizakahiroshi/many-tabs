'use strict';

// sidepanel.js を合成の DOM と chrome で動かすための土台（テストから require する。値はすべて合成）。

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'sidepanel.js'), 'utf8');

async function panel({ tabs, groups = [] }) {
  const current = { tabs, groups };
  class Element {
    constructor(tagName) {
      this.tagName = tagName;
      this.children = [];
      this.parent = null;
      this.handlers = {};
      this.dataset = {};
      this.style = { setProperty() {} };
      this.value = '';
      this.className = '';
      this.attributes = {};
      this.offsetHeight = 0;
      this.classList = { add() {}, remove() {}, toggle() {} };
    }
    addEventListener(name, handler) { this.handlers[name] = handler; }
    emit(name, event = {}) { this.handlers[name]?.(event); }
    _adopt(list) {
      return list.flatMap(child => child.tagName === '#fragment' ? child.children.splice(0) : [child])
        .map(child => { child.parent = this; return child; });
    }
    append(...children) { this.children.push(...this._adopt(children)); }
    replaceChildren(...children) {
      if (this.children.some(child => child.contains(document.activeElement))) document.activeElement = document.body;
      for (const child of this.children) child.parent = null;
      this.children = this._adopt(children);
    }
    replaceWith() {}
    contains(element) { return this === element || this.children.some(child => child.contains(element)); }
    querySelector(selector) { return selector === 'button' ? this.querySelectorAll('button')[0] || null : null; }
    querySelectorAll(selector) {
      if (selector !== 'button') return [];
      return this.children.flatMap(child => [...(child.tagName === 'button' ? [child] : []), ...child.querySelectorAll('button')]);
    }
    getBoundingClientRect() { return { width: 0, height: 0, left: 0, right: 0, top: 0, bottom: 0 }; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    focus() { document.activeElement = this; }
    blur() { if (document.activeElement === this) document.activeElement = document.body; }
  }
  class Input extends Element {}
  const ids = Object.fromEntries([
    'tabList', 'tabCount', 'menu', 'toast', 'appVersion', 'langButton', 'newTabButton', 'refreshButton'
  ].map(id => [id, new Element('div')]));
  ids.tabSearch = new Input('input');
  ids.menu.hidden = true;
  const document = Object.assign(new Element('#document'), {
    body: new Element('body'),
    documentElement: {},
    createElement: tag => new Element(tag),
    createDocumentFragment: () => new Element('#fragment'),
    getElementById: id => ids[id],
    querySelectorAll: () => []
  });
  document.activeElement = document.body;
  const event = { addListener() {} };
  const events = {};
  const calls = []; // 拡張の API を呼んだ記録（[名前, ...引数]）
  const record = name => async (...args) => { calls.push([name, ...args]); };
  const chrome = {
    i18n: { getMessage: key => key, getUILanguage: () => 'en' },
    runtime: { getManifest: () => ({ version: '0.0.0' }), getURL: p => `chrome-extension://synthetic${p}`, onMessage: event, sendMessage() {} },
    windows: { getCurrent: async () => ({ id: 1 }) },
    tabs: { query: async () => current.tabs.map(t => ({ ...t })), move: record('move'), update: record('update'), remove: record('remove') },
    tabGroups: { TAB_GROUP_ID_NONE: -1, query: async () => current.groups.map(g => ({ ...g })) }
  };
  for (const name of ['Created', 'Removed', 'Updated', 'Moved', 'Attached', 'Detached', 'Activated', 'Replaced']) {
    chrome.tabs['on' + name] = { addListener(fn) { events[name] = fn; } };
    chrome.tabGroups['on' + name] = event;
  }
  vm.runInNewContext(source, {
    document, chrome, URL, HTMLInputElement: Input, HTMLTextAreaElement: class extends Element {},
    window: { addEventListener() {}, innerWidth: 800, innerHeight: 600 }, console, setTimeout, clearTimeout
  });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  const list = ids.tabList;
  const row = tabId => list.children.find(n => n.dataset.tabId === String(tabId));
  const buttons = tabId => row(tabId).querySelectorAll('button');
  const rerender = () => ids.tabSearch.emit('input');
  const reload = async (nextTabs, nextGroups = current.groups) => {
    current.tabs = nextTabs;
    current.groups = nextGroups;
    ids.refreshButton.emit('click');
    await settle();
  };
  const key = (name, extra = {}) => document.emit('keydown', { key: name, target: document.activeElement, preventDefault() {}, ...extra });
  return { ids, document, list, row, buttons, rerender, reload, settle, key, calls, events, api: chrome.tabs };
}

const tab = (id, index, extra = {}) => ({ id, index, title: `Synthetic ${id}`, url: '', groupId: -1, ...extra });

module.exports = { panel, tab };
