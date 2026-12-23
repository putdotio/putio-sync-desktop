import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import {
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { hostname } from "node:os";
import path from "node:path";

import PutioAPI from "@putdotio/api-client";
import { close as closeSentry, init as initSentry } from "@sentry/electron/main";
import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  net,
  shell,
  Tray,
  type Event as ElectronEvent,
  type MenuItem,
} from "electron";
import log from "electron-log/main";
import settings from "electron-settings";
import { autoUpdater } from "electron-updater";
import { Upload } from "tus-js-client";
import { z } from "zod";

const AddressSchema = z.object({ port: z.number() });
const SyncStatusSchema = z.object({ status: z.string() });
const TokenSchema = z.string().min(1);

const isProduction = app.isPackaged;
const sentryDsn = process.env.SENTRY_DSN;

if (sentryDsn) {
  log.info("Initializing Sentry");
  initSentry({
    debug: !isProduction,
    dsn: sentryDsn,
    ignoreErrors: ["Cannot update while running on a read-only volume"],
  });
} else {
  process.on("unhandledRejection", (reason, promise) => {
    log.error("Unhandled Rejection at:", promise, "reason:", reason);
  });
}

let isQuitting = false;
let activeChild: ChildProcess | null = null;
let stoppingEngine: Promise<void> | null = null;

function removeEnginePidFile(pid: number | undefined) {
  if (!pid || !existsSync(enginePidPath)) {
    return;
  }

  try {
    if (Number.parseInt(readFileSync(enginePidPath, "utf8"), 10) === pid) {
      rmSync(enginePidPath, { force: true });
    }
  } catch {
    rmSync(enginePidPath, { force: true });
  }
}

function stopActiveEngine(): Promise<void> {
  if (stoppingEngine) {
    return stoppingEngine;
  }

  const child = activeChild;

  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) {
    if (activeChild === child) {
      activeChild = null;
    }

    removeEnginePidFile(child?.pid);

    return Promise.resolve();
  }

  const pid = child.pid;

  stoppingEngine = new Promise<void>((resolve) => {
    let settled = false;

    const finish = () => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(killTimer);

      if (activeChild === child) {
        activeChild = null;
      }

      removeEnginePidFile(pid);
      resolve();
    };

    const killTimer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill("SIGKILL");
        } catch (err) {
          log.error("Failed to force-kill putio-sync:", err);
        }
      }

      setTimeout(finish, 500).unref();
    }, engineStopTimeoutMs);

    killTimer.unref();

    child.once("exit", finish);

    try {
      const signaled = child.kill("SIGTERM");

      if (!signaled && !isProcessAlive(pid)) {
        finish();
      }
    } catch (err) {
      log.error("Failed to stop putio-sync:", err);
      finish();
    }
  }).finally(() => {
    stoppingEngine = null;
  });

  return stoppingEngine;
}

async function quitApp() {
  if (isQuitting) {
    return;
  }

  isQuitting = true;

  try {
    await stopActiveEngine();

    if (sentryDsn) {
      await closeSentry(2000);
    }
  } catch (err) {
    log.error("Failed to clean up before quit:", err);
  } finally {
    app.quit();
  }
}

async function installUpdate() {
  if (isQuitting) {
    return;
  }

  isQuitting = true;
  await stopActiveEngine();
  autoUpdater.quitAndInstall(true, true);
}

const staticPath = app.isPackaged
  ? path.join(process.resourcesPath, "static")
  : path.join(app.getAppPath(), "static");

const iconPath = path.join(
  staticPath,
  "img",
  process.platform === "win32" ? "IconTemplate.ico" : "IconTemplate.png",
);

const host = "127.0.0.1";
const logPath = log.transports.file.getFile().path;
const binPath = path.join(staticPath, "bin");
const enginePidPath = path.join(app.getPath("userData"), "putio-sync.pid");
const engineStopTimeoutMs = 5000;
const exitCodeConfigError = 10;
const exitCodeAuthenticationError = 11;
const oauthClientID = 4865;

const authParams = new URLSearchParams({
  client_id: String(oauthClientID),
  client_name: hostname(),
  isolated: "true",
  popup: "true",
  redirect_uri: "http://localhost",
  response_type: "token",
});

const authURL = `https://api.put.io/v2/oauth2/authenticate?${authParams.toString()}`;
const exe = process.platform === "win32" ? "putio-sync.exe" : "putio-sync";
const binFile = path.join(binPath, exe);
const configPathResult = spawnSync(binFile, ["-print-config-path"], { encoding: "utf8" });

if (configPathResult.error) {
  log.error(`Failed to run ${binFile}:`, configPathResult.error);
}

const configPath = (configPathResult.stdout ?? "").trim();
const API = new PutioAPI({ clientID: oauthClientID });
const tusEndpoint = "https://upload.put.io/files/";

let tray: Tray | null = null;
let isLoginWindowOpen = false;
let pendingUpdate = false;
let checkingUpdate = false;

log.info(`Starting putio-sync-desktop version: ${app.getVersion()}`);

log.info(`Settings file: ${settings.file()}`);

function getFreePort(listenHost: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);

    server.listen(0, listenHost, () => {
      const parsed = AddressSchema.safeParse(server.address());

      if (!parsed.success) {
        server.close(() => reject(new Error("Failed to allocate ephemeral port")));

        return;
      }

      const { port } = parsed.data;

      server.close((err) => {
        if (err) {
          reject(err);
        } else {
          resolve(port);
        }
      });
    });
  });
}

async function openConfig() {
  if (!configPath) {
    return;
  }

  mkdirSync(path.dirname(configPath), { recursive: true });
  closeSync(openSync(configPath, "a"));
  await shell.openPath(configPath);
}

function onAutoLaunchClick(menuItem: MenuItem) {
  app.setLoginItemSettings({ openAtLogin: menuItem.checked });
}

async function logout() {
  await settings.unset("token");
  await quitApp();
}

function createMenu(syncStatus: string) {
  return Menu.buildFromTemplate([
    {
      click: () => {
        void shell.openExternal("https://put.io");
      },
      label: "Go to put.io",
    },
    { enabled: false, id: "syncStatus", label: syncStatus },
    {
      checked: app.getLoginItemSettings().openAtLogin,
      click: onAutoLaunchClick,
      id: "autoLaunch",
      label: "Launch on startup",
      type: "checkbox",
    },
    {
      click: () => {
        void shell.openPath(logPath);
      },
      label: "Open log file",
    },
    {
      click: () => {
        void logout();
      },
      label: "Logout",
    },
    {
      click: () => {
        void quitApp();
      },
      label: "Quit",
    },
  ]);
}

function isMagnetLink(s: string) {
  return s.startsWith("magnet:");
}

function isURL(s: string) {
  return s.startsWith("http://") || s.startsWith("https://");
}

async function getStoredToken(): Promise<string> {
  const parsed = TokenSchema.safeParse(await settings.get("token"));

  return parsed.success ? parsed.data : "";
}

async function handleDropText(text: string) {
  log.debug("Text dropped on tray icon:", text);

  if (!API.token) {
    return;
  }

  if (!isMagnetLink(text) && !isURL(text)) {
    log.error("Text is not a magnet or URL");

    return;
  }

  log.info("Adding transfer from:", text);
  await API.Transfers.Add({ url: text });
}

function handleDropFiles(files: Array<string>) {
  if (!API.token) {
    return;
  }

  const fpath = files[0];

  if (!fpath) {
    return;
  }

  log.debug("File dropped on tray icon:", fpath);

  if (!fpath.endsWith(".torrent")) {
    log.error("Dropped file is not torrent");

    return;
  }

  const file = createReadStream(fpath);
  const { size } = statSync(fpath);

  log.info(`TUS uploading file: ${fpath}`);

  const upload = new Upload(file, {
    endpoint: tusEndpoint,
    headers: { authorization: `token ${API.token}` },
    metadata: {
      name: path.basename(fpath),
      torrent: "true",
    },
    onError: (error) => {
      log.error(`TUS upload failed because: ${error}`);
    },
    onProgress: (bytesUploaded, bytesTotal) => {
      const percentage = ((bytesUploaded / bytesTotal) * 100).toFixed(2);
      log.info("TUS upload progress: ", bytesUploaded, bytesTotal, `${percentage}%`);
    },
    onSuccess: () => {
      log.info(`File uploaded to: ${upload.url}`);
    },
    uploadSize: size,
  });

  upload.start();
}

function isEngineProcess(pid: number): boolean {
  if (process.platform === "win32") {
    const result = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], {
      encoding: "utf8",
    });

    const name = (result.stdout ?? "").trim().split(",")[0]?.replaceAll('"', "") ?? "";

    return path.basename(name) === exe;
  }

  const result = spawnSync("ps", ["-p", String(pid), "-o", "comm="], { encoding: "utf8" });
  const name = (result.stdout ?? "").trim();

  return path.basename(name) === exe;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch (err) {
    return err instanceof Error && "code" in err && err.code === "EPERM";
  }
}

async function stopOrphanedEngine(): Promise<void> {
  if (!existsSync(enginePidPath)) {
    return;
  }

  const pid = Number.parseInt(readFileSync(enginePidPath, "utf8"), 10);
  rmSync(enginePidPath, { force: true });

  if (!Number.isInteger(pid) || pid <= 0 || !isEngineProcess(pid)) {
    return;
  }

  log.warn(`Stopping orphaned putio-sync process ${pid}`);

  try {
    process.kill(pid, "SIGTERM");
  } catch (err) {
    log.error(`Failed to stop orphaned putio-sync process ${pid}:`, err);

    return;
  }

  const deadline = Date.now() + engineStopTimeoutMs;

  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) {
      return;
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, 100);
    });
  }

  if (!isProcessAlive(pid) || !isEngineProcess(pid)) {
    return;
  }

  log.warn(`Force-killing orphaned putio-sync process ${pid}`);

  try {
    process.kill(pid, "SIGKILL");
  } catch (err) {
    log.error(`Failed to force-kill orphaned putio-sync process ${pid}:`, err);
  }
}

async function startApp() {
  const port = await getFreePort(host);

  const timer = setInterval(() => {
    const statusURL = `http://${host}:${port}/status`;
    const request = net.request(statusURL);

    request.on("response", (response) => {
      if (response.statusCode !== 200) {
        return;
      }

      const chunks: Array<Buffer> = [];

      response.on("data", (chunk) => {
        chunks.push(chunk);
      });

      response.on("end", () => {
        let raw: unknown;

        try {
          raw = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          return;
        }

        const parsed = SyncStatusSchema.safeParse(raw);

        if (parsed.success) {
          tray?.setContextMenu(createMenu(parsed.data.status));
        }
      });
    });

    request.on("error", (error) => {
      log.error(`ERROR: ${error}`);
    });

    request.end();
  }, 1000);

  const token = await getStoredToken();

  if (isQuitting) {
    clearInterval(timer);

    return;
  }

  await stopOrphanedEngine();

  if (isQuitting) {
    clearInterval(timer);

    return;
  }

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PUTIO_Password: `token/${token}`,
    PUTIO_Server: `${host}:${port}`,
  };

  const child = spawn(binFile, [], { env, stdio: ["ignore", "ignore", "pipe"] });
  activeChild = child;

  if (child.pid) {
    mkdirSync(path.dirname(enginePidPath), { recursive: true });
    writeFileSync(enginePidPath, String(child.pid));
  }

  child.on("error", (err) => {
    log.error(`Failed to spawn ${binFile}:`, err);
    clearInterval(timer);

    if (activeChild === child) {
      activeChild = null;
    }

    removeEnginePidFile(child.pid);
    void quitApp();
  });

  let lastStderrLine = "";

  child.stderr.on("data", (data) => {
    lastStderrLine = String(data).trim();
    log.info(lastStderrLine);
  });

  const handleChildClose = async (code: number | null) => {
    clearInterval(timer);

    if (activeChild === child) {
      activeChild = null;
    }

    removeEnginePidFile(child.pid);

    if (isQuitting) {
      return;
    }

    log.error(`child process exited with code ${code}`);

    switch (code) {
      case exitCodeConfigError: {
        if (configPath && !existsSync(configPath)) {
          mkdirSync(path.dirname(configPath), { recursive: true });
          writeFileSync(configPath, 'username = ""\npassword = ""\n');
        }

        dialog.showMessageBoxSync({
          detail: "Press OK to edit config file. Relaunch the app after editing config.",
          message: `Error in config: ${lastStderrLine}`,
          title: "Error in config",
          type: "error",
        });

        await openConfig();
        await quitApp();

        break;
      }

      case exitCodeAuthenticationError: {
        isLoginWindowOpen = true;

        const window = new BrowserWindow({
          backgroundColor: "#333333",
          title: "Login to put.io",
        });

        window.removeMenu();

        let gotToken = false;

        window.on("close", () => {
          void window.webContents.session.clearStorageData();
        });

        window.on("closed", () => {
          isLoginWindowOpen = false;

          if (pendingUpdate) {
            void installUpdate();
          } else if (gotToken) {
            void startApp();
          } else {
            void quitApp();
          }
        });

        window.on("page-title-updated", (event) => {
          event.preventDefault();
        });

        const handleAuthRedirect = (event: ElectronEvent, url: string) => {
          if (!url.startsWith("http://localhost")) {
            return;
          }

          event.preventDefault();

          const hash = url.split("#", 2)[1] ?? "";
          const accessToken = new URLSearchParams(hash).get("access_token");

          void (async () => {
            if (accessToken) {
              API.setToken(accessToken);
              await settings.set("token", accessToken);
            }

            gotToken = true;
            window.close();
          })();
        };

        window.webContents.on("will-redirect", handleAuthRedirect);
        window.webContents.on("will-navigate", handleAuthRedirect);

        window.webContents.setWindowOpenHandler(({ url }) => {
          void shell.openExternal(url);

          return { action: "deny" };
        });

        window.loadURL(authURL).catch((err: unknown) => {
          if (window.isDestroyed()) {
            return;
          }

          log.error("Failed to load login URL:", err);
        });

        break;
      }

      default: {
        await quitApp();
      }
    }
  };

  child.on("close", (code) => {
    void handleChildClose(code);
  });
}

async function checkUpdate() {
  if (checkingUpdate) {
    return;
  }

  checkingUpdate = true;

  try {
    const result = await autoUpdater.checkForUpdates();
    await result?.downloadPromise;
  } catch (err) {
    log.error("Update failed:", err);
    checkingUpdate = false;
  }
}

function moveToApplicationsFolder(): boolean {
  if (!isProduction || process.platform !== "darwin" || app.isInApplicationsFolder()) {
    return false;
  }

  app.focus({ steal: true });

  const choice = dialog.showMessageBoxSync({
    buttons: ["Move to Applications", "Not Now"],
    cancelId: 1,
    defaultId: 0,
    detail: "Putio Sync can't update itself outside the Applications folder.",
    message: "Move Putio Sync to the Applications folder?",
    type: "question",
  });

  if (choice !== 0) {
    return false;
  }

  try {
    return app.moveToApplicationsFolder();
  } catch (err) {
    log.error("Failed to move to Applications folder:", err);

    return false;
  }
}

function onAppReady() {
  if (moveToApplicationsFolder()) {
    return;
  }

  void restoreToken();

  if (isProduction && !settings.getSync("setAutoLaunch")) {
    log.info("First run of the application. Setting app to launch on login.");
    app.setLoginItemSettings({ openAtLogin: true });
    void settings.set("setAutoLaunch", true);
  }

  tray = new Tray(iconPath);
  tray.setToolTip("Putio Sync");
  tray.setContextMenu(createMenu("Starting to sync..."));

  tray.on("drop-text", (_event, text) => {
    void handleDropText(text);
  });

  tray.on("drop-files", (_event, files) => {
    handleDropFiles(files);
  });

  void startApp();

  if (isProduction) {
    void checkUpdate();

    setInterval(
      () => {
        void checkUpdate();
      },
      10 * 60 * 1000,
    );
  }
}

async function restoreToken() {
  const token = await getStoredToken();

  if (token) {
    API.setToken(token);
  }
}

autoUpdater.logger = log;

autoUpdater.on("error", () => {
  checkingUpdate = false;
});

autoUpdater.on("update-not-available", () => {
  checkingUpdate = false;
});

autoUpdater.on("update-downloaded", () => {
  log.warn("Update downloaded, application will be quit for update.");

  if (isLoginWindowOpen) {
    pendingUpdate = true;
  } else {
    void installUpdate();
  }
});

autoUpdater.on("download-progress", (progressObj) => {
  log.info(
    `Update download speed: ${(progressObj.bytesPerSecond / 1024).toFixed()} KBps, downloaded: ${progressObj.percent.toFixed(2)} %`,
  );
});

app.on("window-all-closed", () => {});

app.on("before-quit", (event) => {
  isQuitting = true;

  if (activeChild?.pid && activeChild.exitCode === null && activeChild.signalCode === null) {
    event.preventDefault();
    void stopActiveEngine().finally(() => {
      app.quit();
    });
  }
});

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => {
    tray?.popUpContextMenu();
  });
  app.on("ready", onAppReady);
} else {
  log.warn("An instance of Putio Sync is already running. Quitting this instance.");
  void quitApp();
}
