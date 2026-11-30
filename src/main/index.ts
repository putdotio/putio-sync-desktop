import { app, BrowserWindow, dialog, Menu, net, shell, Tray, type MenuItem } from 'electron'
import { spawn, spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as nodeNet from 'node:net'
import * as os from 'node:os'
import * as path from 'node:path'
import PutioAPI from '@putdotio/api-client'
import * as Sentry from '@sentry/electron/main'
import log from 'electron-log/main'
import settings from 'electron-settings'
import { autoUpdater } from 'electron-updater'
import * as tus from 'tus-js-client'

const isProduction = app.isPackaged

const sentryDsn = process.env.SENTRY_DSN
if (sentryDsn) {
  log.info('Initializing Sentry')
  Sentry.init({ dsn: sentryDsn, debug: !isProduction })
} else {
  process.on('unhandledRejection', (reason, promise) => {
    log.error('Unhandled Rejection at:', promise, 'reason:', reason)
  })
}

async function quitApp () {
  if (sentryDsn) await Sentry.close(2000)
  app.quit()
}

const staticPath = app.isPackaged
  ? path.join(process.resourcesPath, 'static')
  : path.join(app.getAppPath(), 'static')
const iconPath = path.join(staticPath, 'img', process.platform === 'win32' ? 'IconTemplate.ico' : 'IconTemplate.png')
const host = '127.0.0.1'
const logPath = log.transports.file.getFile().path
const binPath = path.join(staticPath, 'bin')
const exitCodeConfigError = 10
const exitCodeAuthenticationError = 11
const oauthClientID = 4865
const authParams = new URLSearchParams({
  response_type: 'token',
  client_id: String(oauthClientID),
  client_name: os.hostname(),
  redirect_uri: 'http://localhost',
  isolated: 'true',
  popup: 'true'
})
const authURL = `https://api.put.io/v2/oauth2/authenticate?${authParams.toString()}`
const exe = os.platform() === 'win32' ? 'putio-sync.exe' : 'putio-sync'
const binFile = path.join(binPath, exe)
const configPathResult = spawnSync(binFile, ['-print-config-path'], { encoding: 'utf8' })
if (configPathResult.error) {
  log.error(`Failed to run ${binFile}:`, configPathResult.error)
}
const configPath = (configPathResult.stdout ?? '').trim()
const API = new PutioAPI({ clientID: oauthClientID })
const tusEndpoint = 'https://upload.put.io/files/'

let tray: Tray | null = null
let isLoginWindowOpen = false
let pendingUpdate = false

log.info(`Starting putio-sync-desktop version: ${app.getVersion()}`)
log.info(`Settings file: ${settings.file()}`)

function getFreePort (listenHost: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = nodeNet.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, listenHost, () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Failed to allocate ephemeral port')))
        return
      }
      const { port } = address
      server.close((err) => {
        if (err) reject(err)
        else resolve(port)
      })
    })
  })
}

async function openConfig () {
  if (!configPath) return
  fs.mkdirSync(path.dirname(configPath), { recursive: true })
  fs.closeSync(fs.openSync(configPath, 'a'))
  await shell.openPath(configPath)
}

function onAutoLaunchClick (menuItem: MenuItem) {
  app.setLoginItemSettings({ openAtLogin: menuItem.checked })
}

function createMenu (syncStatus: string) {
  return Menu.buildFromTemplate([
    { label: 'Go to put.io', click: () => { shell.openExternal('https://put.io') } },
    { label: syncStatus, id: 'syncStatus', enabled: false },
    { label: 'Launch on startup', id: 'autoLaunch', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: onAutoLaunchClick },
    { label: 'Open log file', click: () => { shell.openPath(logPath) } },
    { label: 'Logout', click: async () => { await settings.unset('token'); await quitApp() } },
    { label: 'Quit', click: () => { void quitApp() } }
  ])
}

function isMagnetLink (s: string) {
  return s.startsWith('magnet:')
}

function isURL (s: string) {
  return s.startsWith('http://') || s.startsWith('https://')
}

function onAppReady () {
  if (isProduction && !settings.getSync('setAutoLaunch')) {
    log.info('First run of the application. Setting app to launch on login.')
    app.setLoginItemSettings({ openAtLogin: true })
    void settings.set('setAutoLaunch', true)
  }

  tray = new Tray(iconPath)
  tray.setToolTip('Putio Sync')
  tray.setContextMenu(createMenu('Starting to sync...'))
  tray.on('drop-text', async (_event, text) => {
    log.debug('Text dropped on tray icon:', text)
    if (!API.token) {
      return
    }
    if (!isMagnetLink(text) && !isURL(text)) {
      log.error('Text is not a magnet or URL')
      return
    }
    log.info('Adding transfer from:', text)
    await API.Transfers.Add({ url: text })
  })
  tray.on('drop-files', async (_event, files) => {
    if (!API.token || !files) {
      return
    }
    const fpath = files[0]
    if (!fpath) {
      return
    }
    log.debug('File dropped on tray icon:', fpath)
    if (!fpath.endsWith('.torrent')) {
      log.error('Dropped file is not torrent')
      return
    }
    const file = fs.createReadStream(fpath)
    const size = fs.statSync(fpath).size
    log.info(`TUS uploading file: ${fpath}`)
    const upload = new tus.Upload(file, {
      endpoint: tusEndpoint,
      metadata: {
        name: path.basename(fpath),
        torrent: 'true'
      },
      uploadSize: size,
      headers: { authorization: `token ${API.token}` },
      onError: (error) => { log.error(`TUS upload failed because: ${error}`) },
      onProgress: (bytesUploaded, bytesTotal) => {
        const percentage = (bytesUploaded / bytesTotal * 100).toFixed(2)
        log.info('TUS upload progress: ', bytesUploaded, bytesTotal, percentage + '%')
      },
      onSuccess: () => { log.info(`File uploaded to: ${upload.url}`) }
    })
    upload.start()
  })

  async function startApp () {
    const port = await getFreePort(host)
    const timer = setInterval(() => {
      const statusURL = `http://${host}:${port}/status`
      const request = net.request(statusURL)
      request.on('response', (response) => {
        if (response.statusCode !== 200) {
          return
        }
        response.on('data', (chunk) => {
          let parsed: unknown = null
          try {
            parsed = JSON.parse(String(chunk))
          } catch {
            return
          }
          if (typeof parsed === 'object' && parsed !== null && 'status' in parsed && typeof parsed.status === 'string') {
            tray?.setContextMenu(createMenu(parsed.status))
          }
        })
      })
      request.on('error', (error) => {
        log.error(`ERROR: ${error}`)
      })
      request.end()
    }, 1000)

    const token = await settings.get('token')
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PUTIO_Password: `token/${typeof token === 'string' ? token : ''}`,
      PUTIO_Server: `${host}:${port}`
    }
    const child = spawn(binFile, [], { stdio: ['ignore', 'ignore', 'pipe'], env })
    app.once('before-quit', () => {
      if (!child.killed) child.kill('SIGKILL')
    })
    let lastStderrLine = ''
    child.stderr.on('data', (data) => {
      lastStderrLine = String(data).trim()
      log.info(lastStderrLine)
    })
    child.on('close', async (code) => {
      log.error(`child process exited with code ${code}`)
      clearInterval(timer)
      switch (code) {
        case exitCodeConfigError: {
          if (configPath && !fs.existsSync(configPath)) {
            fs.mkdirSync(path.dirname(configPath), { recursive: true })
            fs.writeFileSync(configPath, 'username = ""\npassword = ""\n')
          }
          dialog.showMessageBoxSync({
            type: 'error',
            title: 'Error in config',
            message: 'Error in config: ' + lastStderrLine,
            detail: 'Press OK to edit config file. Relaunch the app after editing config.'
          })
          await openConfig()
          await quitApp()
          break
        }
        case exitCodeAuthenticationError: {
          isLoginWindowOpen = true
          const window = new BrowserWindow({ title: 'Login to put.io', backgroundColor: '#333333' })
          window.removeMenu()
          let gotToken = false
          window.on('close', async () => {
            await window.webContents.session.clearStorageData()
          })
          window.on('closed', () => {
            isLoginWindowOpen = false
            if (pendingUpdate) {
              autoUpdater.quitAndInstall(true, true)
            } else if (gotToken) {
              void startApp()
            } else {
              void quitApp()
            }
          })
          window.on('page-title-updated', (event) => {
            event.preventDefault()
          })
          const handleAuthRedirect = async (event: Electron.Event, url: string) => {
            if (url.startsWith('http://localhost')) {
              event.preventDefault()
              const hash = url.split('#', 2)[1] ?? ''
              const parsedHash = new URLSearchParams(hash)
              const accessToken = parsedHash.get('access_token')
              if (accessToken) {
                API.setToken(accessToken)
                await settings.set('token', accessToken)
              }
              gotToken = true
              window.close()
            }
          }
          window.webContents.on('will-redirect', handleAuthRedirect)
          window.webContents.on('will-navigate', handleAuthRedirect)
          window.webContents.setWindowOpenHandler(({ url }) => {
            void shell.openExternal(url)
            return { action: 'deny' }
          })
          window.loadURL(authURL).catch((err: unknown) => {
            if (window.isDestroyed()) return
            log.error('Failed to load login URL:', err)
          })
          break
        }
        default: {
          await quitApp()
        }
      }
    })
  }

  void startApp()
  if (isProduction) {
    void checkUpdate()
    setInterval(() => {
      void checkUpdate()
    }, 10 * 60 * 1000)
  }
}

let checkingUpdate = false
async function checkUpdate () {
  if (checkingUpdate) {
    return
  }
  checkingUpdate = true
  try {
    await autoUpdater.checkForUpdates()
  } catch {
    checkingUpdate = false
  }
}

autoUpdater.logger = log
autoUpdater.on('error', () => { checkingUpdate = false })
autoUpdater.on('update-not-available', () => { checkingUpdate = false })
autoUpdater.on('update-downloaded', () => {
  log.warn('Update downloaded, application will be quit for update.')
  if (isLoginWindowOpen) {
    pendingUpdate = true
  } else {
    autoUpdater.quitAndInstall(true, true)
  }
})
autoUpdater.on('download-progress', (progressObj) => {
  log.info(`Update download speed: ${(progressObj.bytesPerSecond / 1024).toFixed()} KBps, downloaded: ${progressObj.percent.toFixed(2)} %`)
})

app.on('window-all-closed', () => {})

if (app.requestSingleInstanceLock()) {
  app.on('ready', onAppReady)
  void settings.get('token').then((token) => {
    if (typeof token === 'string' && token.length > 0) {
      API.setToken(token)
    }
  })
} else {
  log.warn('An instance of Putio Sync is already running. Quitting this instance.')
  void quitApp()
}
