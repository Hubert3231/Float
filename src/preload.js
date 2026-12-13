'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const SEND = new Set([
  'tab:new', 'tab:close', 'tab:activate', 'tab:move', 'tab:menu', 'tab:mute', 'tab:open',
  'nav:go', 'nav:back', 'nav:forward', 'nav:reload', 'nav:stop', 'nav:home',
  'bookmark:toggle', 'menu:open', 'shield:open', 'ui:focus-page',
  'pinned:open', 'pinned:menu', 'pinned:add', 'settings:open',
  'find:query', 'find:close', 'translate:toggle', 'bm:open', 'bm:remove', 'bm:menu', 'bm:rename', 'prompt:answer',
  'overlay:open', 'overlay:shown', 'overlay:close', 'cmd:run',
  'group:assign', 'group:rename', 'group:color', 'group:collapse', 'group:ungroup', 'group:close', 'group:menu',
  'reading:open', 'reading:remove', 'reading:toggle', 'sidebar:tab', 'zoom:set',
]);
const INVOKE = new Set(['suggest', 'overview', 'privacy', 'top', 'reading', 'bookmarks', 'history']);

const on = (ch) => (cb) => ipcRenderer.on(ch, (_e, a) => cb(a));

contextBridge.exposeInMainWorld('api', {
  send: (channel, ...args) => { if (SEND.has(channel)) ipcRenderer.send(channel, ...args); },
  invoke: (name, arg) => (INVOKE.has(name) ? ipcRenderer.invoke('ui:invoke', name, arg) : Promise.resolve(null)),
  onState: on('state'),
  onFocusUrl: (cb) => ipcRenderer.on('focus-url', () => cb()),
  onBmEdit: on('gb:bm-edit'),
  onFindOpen: (cb) => ipcRenderer.on('find:open', () => cb()),
  onFindResult: on('find:result'),
  onToast: on('toast'),
  onUiOpen: on('ui:open'),
  onOverlaySnap: on('overlay:snap'),
  onOverlayResized: (cb) => ipcRenderer.on('overlay:resized', () => cb()),
  getInfo: () => ipcRenderer.invoke('info'),
});
