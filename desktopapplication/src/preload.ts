import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('mybillDesktop', {
  isDesktop: true,
  platform: process.platform,
  getServerUrl: (): Promise<string> => ipcRenderer.invoke('desktop:get-server-url'),
  setServerUrl: (url: string): Promise<string> => ipcRenderer.invoke('desktop:set-server-url', url),
  testServerHealth: (url: string): Promise<{ ok: boolean; message: string }> =>
    ipcRenderer.invoke('desktop:test-server-health', url),
  printCurrentWindow: (): Promise<void> => ipcRenderer.invoke('desktop:print'),
});
