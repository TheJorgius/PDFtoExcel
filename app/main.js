'use strict';

const path = require('path');
const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');

const { convertPdf } = require('./src/convert');

let mainWindow = null;
let converting = false;

function sendProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('convert:progress', payload);
  }
}

function createWindow() {
  // icon.ico is copied to resources/app/icon.ico in the packaged app
  const iconPath = path.join(__dirname, 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 820,
    minWidth: 860,
    minHeight: 620,
    show: false,
    backgroundColor: '#eef3ea',
    title: 'PDFtoEXCEL',
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

function buildMenu() {
  const template = [
    {
      label: 'Archivo',
      submenu: [
        {
          label: 'Añadir PDF…',
          accelerator: 'CmdOrCtrl+O',
          click: () => mainWindow && mainWindow.webContents.send('app:add-files'),
        },
        {
          label: 'Elegir carpeta de destino…',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => mainWindow && mainWindow.webContents.send('app:choose-folder'),
        },
        { type: 'separator' },
        { label: 'Salir', accelerator: 'CmdOrCtrl+Q', role: 'quit' },
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { label: 'Deshacer', role: 'undo' },
        { label: 'Rehacer', role: 'redo' },
        { type: 'separator' },
        { label: 'Copiar', role: 'copy' },
        { label: 'Pegar', role: 'paste' },
        { label: 'Seleccionar todo', role: 'selectAll' },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { label: 'Recargar', role: 'reload' },
        { label: 'Tamaño real', role: 'resetZoom' },
        { label: 'Acercar', role: 'zoomIn' },
        { label: 'Alejar', role: 'zoomOut' },
        { type: 'separator' },
        { label: 'Pantalla completa', role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Ayuda',
      submenu: [
        {
          label: 'Acerca de PDFtoEXCEL',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'PDFtoEXCEL',
              message: 'PDFtoEXCEL',
              detail: 'Convierte extractos Wise y tablas PDF a hojas de cálculo.\nToda la conversión se realiza en local.',
              buttons: ['Aceptar'],
            });
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('dialog:open-pdfs', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Seleccionar archivos PDF',
    filters: [
      { name: 'Archivos PDF', extensions: ['pdf'] },
      { name: 'Todos los archivos', extensions: ['*'] },
    ],
    properties: ['openFile', 'multiSelections'],
  });

  if (result.canceled) return [];
  return result.filePaths;
});

ipcMain.handle('dialog:choose-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Carpeta donde guardar los Excel',
    properties: ['openDirectory', 'createDirectory'],
  });

  if (result.canceled) return '';
  return result.filePaths[0] || '';
});

ipcMain.handle('files:inspect', async (_event, paths) => {
  const fs = require('fs');
  const results = [];

  for (const filePath of Array.isArray(paths) ? paths : []) {
    try {
      const stats = fs.statSync(filePath);
      results.push({
        path: filePath,
        name: path.basename(filePath),
        size: stats.size,
        isDirectory: stats.isDirectory(),
        ok: stats.isFile(),
      });
    } catch (error) {
      results.push({
        path: filePath,
        name: path.basename(filePath),
        size: 0,
        ok: false,
        error: error.message,
      });
    }
  }

  return results;
});

ipcMain.handle('convert:run', async (_event, options) => {
  if (converting) {
    throw new Error('Ya hay una conversión en curso.');
  }
  converting = true;

  const files = Array.isArray(options.files) ? options.files : [];
  const outputDir = options.outputDir || path.dirname(files[0] || process.cwd());
  const results = [];
  const warnings = [];

  try {
    for (let index = 0; index < files.length; index += 1) {
      const input = files[index];
      sendProgress({
        phase: 'file-start',
        file: input,
        index,
        total: files.length,
        percent: Math.round((index / files.length) * 100),
        message: 'Iniciando…',
      });

      try {
        const result = await convertPdf(input, {
          outputDir,
          mode: options.mode || 'auto',
          overwrite: Boolean(options.overwrite),
          onProgress: (progress) => {
            const withinFile = (index + progress.percent / 100) / files.length;
            sendProgress({
              ...progress,
              file: input,
              index,
              total: files.length,
              percent: Math.round(withinFile * 100),
            });
          },
        });

        warnings.push(...result.warnings);
        results.push({
          ...result,
          ok: true,
          fileName: result.fileName || path.basename(result.output),
        });

        sendProgress({
          phase: 'file-done',
          file: input,
          index,
          total: files.length,
          percent: Math.round(((index + 1) / files.length) * 100),
          message: 'Completado.',
        });

        if (options.openAfter && index === files.length - 1 && result.output) {
          await shell.openPath(result.output);
        }
      } catch (error) {
        results.push({
          input,
          fileName: path.basename(input),
          ok: false,
          error: error.message || 'No se pudo convertir el archivo.',
        });

        sendProgress({
          phase: 'file-error',
          file: input,
          index,
          total: files.length,
          percent: Math.round(((index + 1) / files.length) * 100),
          message: error.message || 'Error',
        });
      }
    }

    return { results, outputDir, warnings };
  } finally {
    converting = false;
  }
});

ipcMain.handle('shell:open-path', async (_event, target) => {
  if (!target) return;
  const fs = require('fs');
  const error = await shell.openPath(target);
  if (error) throw new Error(error);
  return fs.existsSync(target);
});

ipcMain.handle('shell:show-item', async (_event, target) => {
  if (!target) return;
  if (process.platform === 'darwin') {
    shell.showItemInFolder(target);
  } else if (process.platform === 'linux') {
    const error = await shell.openPath(require('path').dirname(target));
    if (error) throw new Error(error);
  } else {
    shell.showItemInFolder(target);
  }
});

ipcMain.on('app:quit', () => app.quit());
