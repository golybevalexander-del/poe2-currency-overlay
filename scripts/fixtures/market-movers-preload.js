'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  uiLang: 'en',
  marketMoversOptions: () => ipcRenderer.invoke('movers-fixture-options'),
  marketMovers: () => ipcRenderer.invoke('movers-fixture-query'),
  setMarketMoversSettings: (value) => ipcRenderer.invoke('movers-fixture-save', value),
  onLeagueAutoChanged: (fn) => ipcRenderer.on('movers-fixture-league', fn),
  onShown: () => {}
});
