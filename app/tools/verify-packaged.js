'use strict';

/**
 * Verifica la distribucion empaquetada de principio a fin:
 * arranca el .exe, comprueba que la interfaz carga, lanza una conversion
 * real desde la propia UI y confirma que el XLSX existe.
 *
 * Uso: node tools/verify-packaged.js
 */

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const APP_DIR = path.resolve(__dirname, '..');
const EXE = path.join(APP_DIR, 'dist', 'PDFtoEXCEL', 'PDFtoEXCEL.exe');
// Ruta al PDF de prueba: se pasa como argumento o por la variable PDF_TEST_FILE.
const INPUT = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(process.env.PDF_TEST_FILE || path.join(APP_DIR, '..', 'test.pdf'));
const OUTPUT_DIR = path.resolve(APP_DIR, '..', '_verify_out');
const USER_DATA_DIR = path.join(os.tmpdir(), 'pdftoexcel-verify');
const PORT = 9333;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function findPage() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const targets = await response.json();
      const page = targets.find(
        (target) => target.type === 'page' && /index\.html/.test(target.url || '') && target.webSocketDebuggerUrl
      );
      if (page) return page;
    } catch {
      // El depurador todavía no está listo.
    }
    await wait(300);
  }
  return null;
}

function createClient(wsUrl) {
  const socket = new WebSocket(wsUrl);
  const pending = new Map();
  let nextId = 1;

  const ready = new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve());
    socket.addEventListener('error', () => reject(new Error('No se pudo conectar al depurador.')));
  });

  socket.addEventListener('message', (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    }
  });

  return {
    ready,
    send(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    async evaluate(expression) {
      const result = await this.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description || 'Error al evaluar en la UI.');
      }
      return result.result ? result.result.value : undefined;
    },
    close() {
      try {
        socket.close();
      } catch {
        // Ignorar.
      }
    },
  };
}

async function main() {
  if (!fs.existsSync(EXE)) throw new Error(`No existe ${EXE}`);
  const hasInput = fs.existsSync(INPUT);

  fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });

  const child = spawn(EXE, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${USER_DATA_DIR}`], {
    cwd: path.dirname(EXE),
    stdio: 'ignore',
  });

  let client = null;
  try {
    const page = await findPage();
    if (!page) throw new Error('La ventana empaquetada no cargó la interfaz');

    client = createClient(page.webSocketDebuggerUrl);
    await client.ready;
    await client.send('Runtime.enable');

    const title = await client.evaluate('document.title');
    if (title !== 'PDFtoEXCEL') throw new Error(`Título inesperado: ${title}`);

    const apiOk = await client.evaluate(
      "!!(window.api && typeof window.api.convert === 'function' && window.__pdfaexcel)"
    );
    if (!apiOk) throw new Error('El puente seguro no está disponible en la app empaquetada');

    // Sin PDF de prueba disponible, solo se valida que la app empaquetada arranca y carga.
    if (!hasInput) {
      console.log('PACKAGED-OK:', JSON.stringify({
        title,
        note: 'Sin PDF de prueba: solo se verificó el arranque de la app empaquetada',
      }));
      return;
    }

    await client.evaluate(
      `window.__pdfaexcel.setMode('auto'); window.__pdfaexcel.setOutputDir(${JSON.stringify(OUTPUT_DIR)}); window.__pdfaexcel.addPaths([${JSON.stringify(INPUT)}]); true`
    );

    for (let attempt = 0; attempt < 40; attempt += 1) {
      const count = await client.evaluate('window.__pdfaexcel.getState().files.length');
      if (count === 1) break;
      await wait(150);
    }

    await client.evaluate('window.__pdfaexcel.startConversion(); true');

    let state = null;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      await wait(250);
      state = await client.evaluate('window.__pdfaexcel.getState()');
      if (!state.converting && state.files[0] && state.files[0].status !== 'pending') break;
    }

    if (!state || state.converting) throw new Error('La conversión no terminó a tiempo');
    const file = state.files[0];
    if (!file || file.status !== 'done') {
      throw new Error(`La conversión falló: ${file ? file.error || file.status : 'sin archivo'}`);
    }
    if (!file.result || !file.result.mode || typeof file.result.transactions !== 'number') {
      throw new Error(`Resultado inesperado: ${JSON.stringify(file.result)}`);
    }
    if (!fs.existsSync(file.result.output)) {
      throw new Error('El XLSX no se creó en el disco');
    }

    console.log('PACKAGED-OK:', JSON.stringify({
      title,
      mode: file.result.mode,
      transactions: file.result.transactions,
      output: file.result.output,
    }));
  } finally {
    if (client) client.close();
    child.kill();
    await wait(600);
  }
}

main().catch((error) => {
  console.error('PACKAGED-FAIL:', error.message);
  process.exit(1);
});
