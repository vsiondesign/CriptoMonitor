import { app, BrowserWindow, dialog, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import path from 'path';

let mainWindow: BrowserWindow | null = null;
let updateCheckTimer: ReturnType<typeof setInterval> | null = null;
let isPromptingUpdate = false;

function setupAutoUpdater() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.allowPrerelease = true;
  autoUpdater.channel = 'latest';
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (info) => {
    if (isPromptingUpdate || !mainWindow || mainWindow.isDestroyed()) return;
    isPromptingUpdate = true;

    void dialog
      .showMessageBox(mainWindow, {
        type: 'info',
        title: 'Atualização disponível',
        message: `Uma nova versão (${info.version}) está disponível.`,
        detail:
          'Deseja baixar e instalar agora? Seus dados, portfólio e configurações serão mantidos.',
        buttons: ['Baixar e atualizar', 'Depois'],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) {
          void autoUpdater.downloadUpdate();
        }
      })
      .finally(() => {
        isPromptingUpdate = false;
      });
  });

  autoUpdater.on('download-progress', (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setProgressBar(Math.max(0, Math.min(1, progress.percent / 100)));
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setProgressBar(-1);

    void dialog
      .showMessageBox(mainWindow, {
        type: 'info',
        title: 'Atualização pronta',
        message: `A versão ${info.version} foi baixada.`,
        detail:
          'O aplicativo será reiniciado para concluir a atualização sem perder seus dados.',
        buttons: ['Reiniciar e atualizar', 'Depois'],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) {
          autoUpdater.quitAndInstall(false, true);
        }
      });
  });

  autoUpdater.on('error', (err) => {
    console.error('Auto-updater error:', err);
  });

  const checkForUpdatesSafely = () => {
    void autoUpdater.checkForUpdates().catch(() => {
      // Ignore transient network errors when offline
    });
  };

  checkForUpdatesSafely();
  if (!updateCheckTimer) {
    updateCheckTimer = setInterval(checkForUpdatesSafely, 15 * 60 * 1000);
  }
}

async function createWindow() {
  process.env.CRIPTO_ELECTRON = '1';
  process.env.NODE_ENV = 'production';
  process.env.PORT = process.env.PORT || '3456';
  process.env.CRIPTO_DATA_DIR = app.getPath('userData');
  process.env.CRIPTO_DIST_DIR = path.join(__dirname, '../dist');

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { startServer } = require(path.join(__dirname, 'server.cjs')) as {
    startServer: () => Promise<{ port: number }>;
  };

  const { port } = await startServer();

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#111113',
    autoHideMenuBar: true,
    title: `CriptoMonitor v${app.getVersion()}`,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || (!input.control && !input.meta)) return;
    const wc = mainWindow?.webContents;
    if (!wc) return;

    if (input.key === '+' || input.key === '=' || input.code === 'NumpadAdd') {
      event.preventDefault();
      wc.setZoomLevel(Math.min(3, wc.getZoomLevel() + 0.5));
    } else if (input.key === '-' || input.key === '_' || input.code === 'NumpadSubtract') {
      event.preventDefault();
      wc.setZoomLevel(Math.max(-3, wc.getZoomLevel() - 0.5));
    } else if (input.key === '0' || input.code === 'Numpad0') {
      event.preventDefault();
      wc.setZoomLevel(0);
    }
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}`);
  mainWindow.setTitle(`CriptoMonitor v${app.getVersion()}`);
  mainWindow.on('page-title-updated', (e) => {
    e.preventDefault();
  });
  setupAutoUpdater();

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (updateCheckTimer) {
      clearInterval(updateCheckTimer);
      updateCheckTimer = null;
    }
  });
}

app.whenReady().then(() => {
  void createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
