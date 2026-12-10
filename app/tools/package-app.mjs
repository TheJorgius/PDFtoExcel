'use strict';

/**
 * Crea una distribucion portable de la aplicacion sin depender de
 * electron-packager (que necesita descargar Electron desde la red).
 *
 * Resultado: dist/PDFtoEXCEL/PDFtoEXCEL.exe
 */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const fs = require('fs');
const path = require('path');

const APP_DIR = path.resolve(__dirname, '..');
const ELECTRON_DIST = path.join(APP_DIR, 'node_modules', 'electron', 'dist');
const OUT_ROOT = path.join(APP_DIR, 'dist');
const TARGET = path.join(OUT_ROOT, 'PDFtoEXCEL');
const APP_RESOURCES = path.join(TARGET, 'resources', 'app');
const EXE_NAME = 'PDFtoEXCEL.exe';

const APP_ENTRIES = [
  'main.js',
  'preload.js',
  'package.json',
  'src',
  'ui',
];

// Files to copy from build-resources
const BUILD_RESOURCE_FILES = ['icon.ico'];

// Dependencias de desarrollo: no se copian a la distribucion.
const EXCLUDED_MODULES = new Set(['electron', '@electron', '.bin', '.package-lock.json']);

function log(message) {
  console.log(`- ${message}`);
}

function assertDirectory(directory, label) {
  if (!fs.existsSync(directory)) {
    throw new Error(`Falta ${label}: ${directory}`);
  }
}

function copyDirectory(source, destination, options = {}) {
  fs.cpSync(source, destination, {
    recursive: true,
    dereference: false,
    force: true,
    filter: options.filter,
  });
}

async function main() {
  assertDirectory(ELECTRON_DIST, 'la distribucion de Electron (node_modules/electron/dist)');
  assertDirectory(path.join(APP_DIR, 'ui'), 'la carpeta ui');
  assertDirectory(path.join(APP_DIR, 'src'), 'la carpeta src');

  log(`Limpiando ${path.relative(APP_DIR, TARGET)}…`);
  fs.rmSync(TARGET, { recursive: true, force: true });
  fs.mkdirSync(TARGET, { recursive: true });

  log('Copiando el motor de Electron…');
  copyDirectory(ELECTRON_DIST, TARGET);

  const originalExe = path.join(TARGET, 'electron.exe');
  if (!fs.existsSync(originalExe)) {
    throw new Error('No se encontro electron.exe en la distribucion de Electron.');
  }
  fs.renameSync(originalExe, path.join(TARGET, EXE_NAME));

  // Patch the exe with icon and version info using rcedit
  log('Aplicando icono y metadatos al ejecutable…');
  const iconPath = path.join(APP_DIR, 'build-resources', 'icon.ico');
  const pkgJson = require(path.join(APP_DIR, 'package.json'));
  try {
    const { rcedit } = await import('rcedit');
    await rcedit(path.join(TARGET, EXE_NAME), {
      icon: iconPath,
      'file-version': pkgJson.version || '1.0.0',
      'product-version': pkgJson.version || '1.0.0',
      'version-string': {
        CompanyName: 'Jorge Lucena Sanz',
        FileDescription: pkgJson.description || 'Convierte extractos PDF a Excel',
        ProductName: 'PDFtoEXCEL',
        InternalName: 'PDFtoEXCEL',
        OriginalFilename: EXE_NAME,
        LegalCopyright: '© 2024 Jorge Lucena Sanz'
      }
    });
  } catch (e) {
    log(`Advertencia: no se pudo patchar el ejecutable: ${e.message}`);
  }

  log('Copiando la aplicacion…');
  fs.mkdirSync(APP_RESOURCES, { recursive: true });
  for (const entry of APP_ENTRIES) {
    const source = path.join(APP_DIR, entry);
    if (!fs.existsSync(source)) continue;
    const dest = path.join(APP_RESOURCES, entry);
    if (fs.statSync(source).isDirectory()) {
      copyDirectory(source, dest);
    } else {
      fs.copyFileSync(source, dest);
    }
  }

  // Copy build-resource files (icon.ico, etc.)
  const BUILD_RES_DIR = path.join(APP_DIR, 'build-resources');
  for (const file of BUILD_RESOURCE_FILES) {
    const source = path.join(BUILD_RES_DIR, file);
    if (fs.existsSync(source)) {
      fs.copyFileSync(source, path.join(APP_RESOURCES, file));
    }
  }

  log('Copiando dependencias de produccion…');
  copyDirectory(
    path.join(APP_DIR, 'node_modules'),
    path.join(APP_RESOURCES, 'node_modules'),
    {
      filter: (source) => {
        const relative = path.relative(path.join(APP_DIR, 'node_modules'), source);
        if (!relative) return true;
        const top = relative.split(path.sep)[0];
        if (EXCLUDED_MODULES.has(top)) return false;
        return true;
      },
    }
  );

  // En la distribucion las dependencias ya estan copiadas: se eliminan del
  // package.json para que nada intente instalarlas o resolverlas de nuevo.
  const packagePath = path.join(APP_RESOURCES, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  delete pkg.scripts;
  delete pkg.devDependencies;
  pkg.main = 'main.js';
  fs.writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

  const exePath = path.join(TARGET, EXE_NAME);
  const size = (() => {
    let total = 0;
    const stack = [TARGET];
    while (stack.length) {
      const current = stack.pop();
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (entry.isFile()) total += fs.statSync(full).size;
      }
    }
    return total;
  })();

  log('');
  log(`Listo: ${exePath}`);
  log(`Tamano total: ${(size / (1024 * 1024)).toFixed(1)} MB`);
}

try {
  await main();
} catch (error) {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
}
