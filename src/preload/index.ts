import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

const api = {
  authStatus: () => ipcRenderer.invoke('auth:status'),
  authSave: (token: string) => ipcRenderer.invoke('auth:save', token),
  authClear: () => ipcRenderer.invoke('auth:clear'),
  chatCreate: (model: string) => ipcRenderer.invoke('chat:create', model),
  chatList: () => ipcRenderer.invoke('chat:list'),
  chatMessages: (chatId: number) => ipcRenderer.invoke('chat:messages', chatId),
  chatSend: (args: { chatId: number; text: string }) => ipcRenderer.invoke('chat:send', args),
  onDelta: (fn: (p: { chatId: number; messageId: number; text: string }) => void): (() => void) => {
    const l = (_: IpcRendererEvent, p: { chatId: number; messageId: number; text: string }): void => fn(p)
    ipcRenderer.on('chat:delta', l)
    return () => ipcRenderer.removeListener('chat:delta', l)
  },
  onDone: (fn: (p: { chatId: number; messageId: number; content: string }) => void): (() => void) => {
    const l = (_: IpcRendererEvent, p: { chatId: number; messageId: number; content: string }): void => fn(p)
    ipcRenderer.on('chat:done', l)
    return () => ipcRenderer.removeListener('chat:done', l)
  },
  onError: (fn: (p: { chatId: number; message: string }) => void): (() => void) => {
    const l = (_: IpcRendererEvent, p: { chatId: number; message: string }): void => fn(p)
    ipcRenderer.on('chat:error', l)
    return () => ipcRenderer.removeListener('chat:error', l)
  }
}
contextBridge.exposeInMainWorld('axon', api)
export type AxonApi = typeof api
