import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
// Type-only import: erased at compile time, zero runtime/bundle cost. Lets tsc
// check this bridge's declared return shapes against the real store types
// instead of the renderer's independently-declared copies in lib/api.ts
// silently drifting out of sync (mirrors how index.d.ts imports AxonApi
// type-only from ./index).
import type { Section, Skill, Chat, Message } from '../main/store'
import type { GraphNode, GraphEdge } from '../main/vaultGraph'

interface ToolPolicyInput {
  readFiles: boolean
  writeFiles: boolean
  runCode: boolean
  web: boolean
}
interface SectionInput {
  name: string
  icon: string
  color: string
  toolPolicy: ToolPolicyInput
  extraStartupPrompt: string
  defaultModel: string
}

interface OkOrError {
  ok: boolean
  error?: string
}

const api = {
  authStatus: (): Promise<{ hasToken: boolean; encryptionAvailable: boolean }> =>
    ipcRenderer.invoke('auth:status'),
  authSave: (token: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('auth:save', token),
  authClear: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('auth:clear'),

  sectionCreate: (input: SectionInput): Promise<Section> =>
    ipcRenderer.invoke('section:create', input),
  sectionList: (): Promise<Section[]> => ipcRenderer.invoke('section:list'),
  sectionUpdate: (
    id: number,
    patch: Partial<SectionInput & { sortOrder: number }>
  ): Promise<{ ok: boolean }> => ipcRenderer.invoke('section:update', id, patch),
  sectionDelete: (id: number): Promise<{ ok: boolean }> => ipcRenderer.invoke('section:delete', id),

  skillInstall: (input: { name: string; sourceUrl: string }): Promise<Skill> =>
    ipcRenderer.invoke('skill:install', input),
  skillListForSection: (sectionId: number): Promise<Skill[]> =>
    ipcRenderer.invoke('skill:listForSection', sectionId),
  skillAttach: (sectionId: number, skillId: number): Promise<OkOrError> =>
    ipcRenderer.invoke('skill:attach', { sectionId, skillId }),
  skillDetach: (sectionId: number, skillId: number): Promise<OkOrError> =>
    ipcRenderer.invoke('skill:detach', { sectionId, skillId }),

  chatCreate: (model: string, sectionId: number): Promise<Chat> =>
    ipcRenderer.invoke('chat:create', { model, sectionId }),
  chatList: (sectionId?: number): Promise<Chat[]> => ipcRenderer.invoke('chat:list', sectionId),
  chatMessages: (chatId: number): Promise<Message[]> => ipcRenderer.invoke('chat:messages', chatId),
  chatDelete: (chatId: number): Promise<OkOrError> => ipcRenderer.invoke('chat:delete', chatId),
  chatSend: (args: { chatId: number; text: string }): Promise<OkOrError> =>
    ipcRenderer.invoke('chat:send', args),
  vaultSync: (): Promise<{
    synced: number
    skipped: number
    failed: { chatId: number; title: string; error: string }[]
  }> => ipcRenderer.invoke('vault:sync'),
  brainGraph: (): Promise<{
    graph: { nodes: GraphNode[]; edges: GraphEdge[] }
    notesParsed: number
    notesSkipped: number
  }> => ipcRenderer.invoke('brain:graph'),
  brainSearch: (queryText: string): Promise<{ path: string; title: string }[]> =>
    ipcRenderer.invoke('brain:search', queryText),
  brainReadNote: (notePath: string): Promise<string | null> =>
    ipcRenderer.invoke('brain:readNote', notePath),

  onDelta: (fn: (p: { chatId: number; messageId: number; text: string }) => void): (() => void) => {
    const l = (_: IpcRendererEvent, p: { chatId: number; messageId: number; text: string }): void =>
      fn(p)
    ipcRenderer.on('chat:delta', l)
    return () => ipcRenderer.removeListener('chat:delta', l)
  },
  onDone: (
    fn: (p: { chatId: number; messageId: number; content: string }) => void
  ): (() => void) => {
    const l = (
      _: IpcRendererEvent,
      p: { chatId: number; messageId: number; content: string }
    ): void => fn(p)
    ipcRenderer.on('chat:done', l)
    return () => ipcRenderer.removeListener('chat:done', l)
  },
  onError: (fn: (p: { chatId: number; message: string }) => void): (() => void) => {
    const l = (_: IpcRendererEvent, p: { chatId: number; message: string }): void => fn(p)
    ipcRenderer.on('chat:error', l)
    return () => ipcRenderer.removeListener('chat:error', l)
  },
  onVaultSyncProgress: (
    fn: (p: { completed: number; total: number; chatTitle: string }) => void
  ): (() => void) => {
    const l = (
      _: IpcRendererEvent,
      p: { completed: number; total: number; chatTitle: string }
    ): void => fn(p)
    ipcRenderer.on('vault:sync-progress', l)
    return () => ipcRenderer.removeListener('vault:sync-progress', l)
  }
}
contextBridge.exposeInMainWorld('axon', api)
export type AxonApi = typeof api
