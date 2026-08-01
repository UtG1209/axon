import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { createStore } from './store'
import { createAuth } from './auth'
import { createAgent, realDeps } from './agent'
import { registerIpc } from './ipc'
import { ensureSectionWorkspace, sectionWorkspaceDir } from './skillManager'

let win: BrowserWindow | null = null

function createWindow(): void {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'Axon',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (e) => e.preventDefault())

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.electron')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const dataDir = app.getPath('userData')
  const store = createStore(join(dataDir, 'axon.db'))
  const auth = createAuth(join(dataDir, 'token.bin'), safeStorage)
  const agent = createAgent(realDeps())
  const sectionsRoot = join(dataDir, 'sections')
  const skillsRoot = join(dataDir, 'skills')

  // Every section (including the migration-created Uncategorized one) needs a
  // real workspace dir before its first chat can run — the SDK session's cwd is
  // never optional now that settingSources stays on unconditionally (Task 3).
  for (const section of store.listSections()) {
    await ensureSectionWorkspace(sectionWorkspaceDir(sectionsRoot, section.slug))
  }

  // A skill install that was mid-flight when the app last quit/crashed left its
  // row stuck at status: 'installing' forever — nothing else ever revisits it.
  // Sweep those to 'failed' on startup so SectionBuilder's retry action can
  // pick them back up instead of them silently blocking forever.
  store.markStuckInstallsFailed()

  registerIpc({
    ipcMain,
    getWebContents: () => win!.webContents,
    store,
    auth,
    agent,
    encryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    sectionsRoot,
    skillsRoot,
    skillManagerDeps: { fetchImpl: fetch }
  })

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
