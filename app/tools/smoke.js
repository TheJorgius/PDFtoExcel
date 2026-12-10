'use strict';

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow } = require('electron');

const APP_DIR = path.resolve(__dirname, '..');
const UI = path.join(APP_DIR, 'ui', 'index.html');

require(path.join(APP_DIR, 'main.js'));

function waitFor(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fail(message) {
  console.error('SMOKE-FAIL:', message);
  app.exit(1);
}

app.whenReady().then(async () => {
  try {
    let win = BrowserWindow.getAllWindows().find((candidate) =>
      String(candidate.webContents.getURL()).includes('index.html')
    );
    for (let attempt = 0; !win && attempt < 40; attempt += 1) {
      await waitFor(100);
      win = BrowserWindow.getAllWindows().find((candidate) =>
        String(candidate.webContents.getURL()).includes('index.html')
      );
    }
    if (!win) throw new Error('No se creó la ventana principal');

    win.webContents.on('console-message', (_event, level, message, line, source) => {
      if (level >= 2) console.error(`CONSOLE[${line}] ${source}: ${message}`);
    });

    const apiOk = await win.webContents.executeJavaScript(`
      !!(window.api && typeof window.api.convert === 'function' && typeof window.api.onProgress === 'function')
    `);
    if (!apiOk) throw new Error('La API segura no está disponible en renderer.js');

    // La conversión de prueba requiere un PDF local indicado por la variable PDF_TEST_FILE.
    // Si no existe, se omite esta parte del smoke test.
    const testFile = process.env.PDF_TEST_FILE
      ? path.resolve(process.env.PDF_TEST_FILE)
      : path.resolve(APP_DIR, '..', 'test.pdf');
    if (!fs.existsSync(testFile)) {
      console.log('SMOKE-OK: UI y API cargadas (sin PDF de prueba, se omite la conversión)');
      app.quit();
      return;
    }

    const outputDir = path.resolve(APP_DIR, '..', 'salida_ui');

    await win.webContents.executeJavaScript(`
      window.__pdfaexcel.setMode('auto');
      window.__pdfaexcel.setOutputDir(${JSON.stringify(outputDir)});
      window.__pdfaexcel.addPaths([${JSON.stringify(testFile)}]);
    `);

    await waitFor(800);
    let state = await win.webContents.executeJavaScript('window.__pdfaexcel.getState()');
    if (state.files.length !== 1) throw new Error(`La lista debería tener 1 PDF, tiene ${state.files.length}`);

    await win.webContents.executeJavaScript('window.__pdfaexcel.startConversion()');

    for (let attempt = 0; attempt < 80; attempt += 1) {
      await waitFor(250);
      state = await win.webContents.executeJavaScript('window.__pdfaexcel.getState()');
      if (!state.converting && state.files[0] && state.files[0].status !== 'pending') break;
    }

    if (state.converting) throw new Error('La conversión no terminó');
    if (!state.files[0] || state.files[0].status !== 'done') {
      throw new Error(`Estado inesperado: ${JSON.stringify(state.files[0])}`);
    }

    const result = state.files[0].result;
    if (!result || !result.mode || typeof result.transactions !== 'number') {
      throw new Error(`Resultado incorrecto: ${JSON.stringify(result)}`);
    }

    if (!fs.existsSync(result.output)) throw new Error('No se creó el XLSX');

    console.log('SMOKE-OK:', JSON.stringify({
      output: result.output,
      mode: result.mode,
      transactions: result.transactions,
    }));

    await win.webContents.executeJavaScript('document.getElementById("modalAccept").click()');
    app.quit();
  } catch (error) {
    fail(error.message || error.stack);
  }
});
