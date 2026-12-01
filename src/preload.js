const { contextBridge, ipcRenderer } = require('electron');

const on = (channel, fn) => {
  const listener = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('launcher', {
  boot: () => ipcRenderer.invoke('boot'),
  probe: () => ipcRenderer.invoke('probe'),
  status: () => ipcRenderer.invoke('status'),
  diagnoseNetwork: () => ipcRenderer.invoke('diagnose-network'),
  launch: payload => ipcRenderer.invoke('launch', payload),
  quitInstances: payload => ipcRenderer.invoke('quit-instances', payload),
  focusApp: payload => ipcRenderer.invoke('app:focus', payload),
  saveApp: payload => ipcRenderer.invoke('app:save', payload),
  deleteApp: payload => ipcRenderer.invoke('app:delete', payload),
  selectApp: payload => ipcRenderer.invoke('app:select', payload),
  pickAppPath: payload => ipcRenderer.invoke('app:pick-path', payload),
  detectTemplate: payload => ipcRenderer.invoke('app:detect-template', payload),
  exportApps: () => ipcRenderer.invoke('app:export-json'),
  importApps: () => ipcRenderer.invoke('app:import-json'),
  chooseWorkDir: () => ipcRenderer.invoke('choose-work-dir'),
  openTerminal: type => ipcRenderer.invoke('open-terminal', { type }),
  getProxyCommands: () => ipcRenderer.invoke('get-proxy-commands'),
  setProxy: url => ipcRenderer.invoke('set-proxy', url),
  setProxyMode: mode => ipcRenderer.invoke('set-proxy-mode', mode),
  setPreflight: on => ipcRenderer.invoke('set-preflight', on),
  setUiPanels: payload => ipcRenderer.invoke('set-ui-panels', payload),
  mihomoStatus: () => ipcRenderer.invoke('mihomo:status'),
  mihomoSaveConfig: payload => ipcRenderer.invoke('mihomo:save-config', payload),
  mihomoStart: () => ipcRenderer.invoke('mihomo:start'),
  mihomoStop: () => ipcRenderer.invoke('mihomo:stop'),
  mihomoRestart: () => ipcRenderer.invoke('mihomo:restart'),
  mihomoUpdateSub: () => ipcRenderer.invoke('mihomo:update-sub'),
  mihomoOpenWebUi: () => ipcRenderer.invoke('mihomo:open-web-ui'),
  mihomoPickBinary: () => ipcRenderer.invoke('mihomo:pick-binary'),
  mihomoPickYaml: () => ipcRenderer.invoke('mihomo:pick-yaml'),
  pbStatus: () => ipcRenderer.invoke('proxybridge:status'),
  pbSaveConfig: payload => ipcRenderer.invoke('proxybridge:save-config', payload),
  pbStart: () => ipcRenderer.invoke('proxybridge:start'),
  pbStop: () => ipcRenderer.invoke('proxybridge:stop'),
  pbOpenUi: () => ipcRenderer.invoke('proxybridge:open-ui'),
  pbTest: () => ipcRenderer.invoke('proxybridge:test'),
  pbPickPath: payload => ipcRenderer.invoke('proxybridge:pick-path', payload),
  openExternal: url => ipcRenderer.invoke('open-external', url),
  win: action => ipcRenderer.send('win', action),
  onLog: fn => on('log', fn),
  onCandidate: fn => on('probe:candidate', fn),
  onLaunchStage: fn => on('launch:stage', fn),
  onVisibility: fn => on('visibility', fn),
  onWinState: fn => on('win-state', fn),
});
