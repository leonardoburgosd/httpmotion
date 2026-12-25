const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = {
  minimize: 'window:minimize',
  toggleMaximize: 'window:toggle-maximize',
  close: 'window:close',
  isMaximized: 'window:is-maximized',
  stateChanged: 'window:state-changed',
  updateGetState: 'update:get-state',
  updateCheck: 'update:check',
  updateInstall: 'update:install',
  updateStateChanged: 'update:state-changed',
  openExternal: 'shell:open-external',
  reportGetContext: 'report:get-context',
  reportOpenExternal: 'report:open-external',
  reportCopyText: 'report:copy-text',
  reportClearFailures: 'report:clear-failures',
  reportDiscard: 'report:discard',
};

function isWindowState(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof value.maximized === 'boolean' &&
    typeof value.fullscreen === 'boolean' &&
    typeof value.focused === 'boolean'
  );
}

function isUpdateState(value) {
  if (value === null || typeof value !== 'object') return false;
  if (typeof value.phase !== 'string') return false;
  if (typeof value.error !== 'string' && value.error !== null) return false;
  if (value.available !== null) {
    if (typeof value.available !== 'object') return false;
    if (
      typeof value.available.commit !== 'string' ||
      typeof value.available.version !== 'string' ||
      typeof value.available.notes !== 'string'
    ) {
      return false;
    }
  }
  if (value.progress !== null) {
    if (typeof value.progress !== 'object') return false;
    if (typeof value.progress.done !== 'number' || typeof value.progress.total !== 'number') {
      return false;
    }
  }
  return true;
}

contextBridge.exposeInMainWorld('httpmotionDesktop', {
  minimize: () => {
    ipcRenderer.send(CHANNELS.minimize);
  },
  toggleMaximize: () => {
    ipcRenderer.send(CHANNELS.toggleMaximize);
  },
  close: () => {
    ipcRenderer.send(CHANNELS.close);
  },
  isMaximized: () => ipcRenderer.invoke(CHANNELS.isMaximized),
  onWindowStateChange: (callback) => {
    if (typeof callback !== 'function') return () => undefined;
    const listener = (_event, state) => {
      if (isWindowState(state)) {
        callback({ maximized: state.maximized, focused: state.focused });
      }
    };
    ipcRenderer.on(CHANNELS.stateChanged, listener);
    return () => {
      ipcRenderer.removeListener(CHANNELS.stateChanged, listener);
    };
  },
  openExternal: (url) => {
    if (typeof url !== 'string') return Promise.resolve(false);
    return ipcRenderer.invoke(CHANNELS.openExternal, url);
  },
});

if (process.argv.includes('--httpmotion-report=1')) {
  contextBridge.exposeInMainWorld('httpmotionReport', {
    getContext: () => ipcRenderer.invoke(CHANNELS.reportGetContext),
    openExternal: (url) => {
      if (typeof url !== 'string') return Promise.resolve(false);
      return ipcRenderer.invoke(CHANNELS.reportOpenExternal, url);
    },
    copyText: (text) => {
      if (typeof text !== 'string') return Promise.resolve(false);
      return ipcRenderer.invoke(CHANNELS.reportCopyText, text);
    },
    clearFailures: () => ipcRenderer.invoke(CHANNELS.reportClearFailures),
    discard: () => {
      ipcRenderer.send(CHANNELS.reportDiscard);
    },
  });
}

if (process.argv.includes('--httpmotion-updates=1')) {
  contextBridge.exposeInMainWorld('httpmotionUpdater', {
    getState: () => ipcRenderer.invoke(CHANNELS.updateGetState),
    check: () => ipcRenderer.invoke(CHANNELS.updateCheck),
    install: () => ipcRenderer.invoke(CHANNELS.updateInstall),
    onStateChange: (callback) => {
      if (typeof callback !== 'function') return () => undefined;
      const listener = (_event, state) => {
        if (isUpdateState(state)) callback(state);
      };
      ipcRenderer.on(CHANNELS.updateStateChanged, listener);
      return () => {
        ipcRenderer.removeListener(CHANNELS.updateStateChanged, listener);
      };
    },
  });
}
