'use strict';

/**
 * Construye el instalador NSIS a partir de la distribución portable.
 * No requiere firma de código ni electron-builder.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const APP_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(APP_DIR, 'dist', 'PDFtoEXCEL');
const BUILD_RESOURCES = path.join(APP_DIR, 'build-resources');
const NSI_SCRIPT = path.join(BUILD_RESOURCES, 'installer.nsi');
const OUTPUT_DIR = path.join(APP_DIR, 'dist-installer');

function log(message) {
  console.log(`[build-installer] ${message}`);
}

function runCommand(cmd, cwd) {
  log(`Ejecutando: ${cmd}`);
  try {
    execSync(cmd, { cwd, stdio: 'inherit', shell: true });
    return true;
  } catch (error) {
    log(`ERROR: ${error.message}`);
    return false;
  }
}

function main() {
  log('=== Construyendo instalador PDFtoEXCEL ===');
  
  // 1. Verificar que existe la distribución portable
  const exePath = path.join(DIST_DIR, 'PDFtoEXCEL.exe');
  if (!fs.existsSync(exePath)) {
    log('No se encuentra la distribución portable. Ejecutando package-app.mjs...');
    const packageScript = path.join(APP_DIR, 'tools', 'package-app.mjs');
    if (!runCommand(`node "${packageScript}"`, APP_DIR)) {
      throw new Error('Falló la creación de la distribución portable');
    }
  } else {
    log(`Distribución portable encontrada: ${exePath}`);
  }
  
  // 2. Preparar directorio de salida
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }
  
  // 3. Copiar la distribución a build-resources/dist para que NSIS la encuentre
  const nsiDistSource = path.join(BUILD_RESOURCES, 'dist', 'PDFtoEXCEL');
  log(`Copiando distribución a ${nsiDistSource}...`);
  
  if (fs.existsSync(nsiDistSource)) {
    fs.rmSync(nsiDistSource, { recursive: true, force: true });
  }
  fs.cpSync(DIST_DIR, nsiDistSource, { recursive: true });
  
  // 4. Copiar LICENSE.txt y icon.ico a build-resources si no están
  const licenseSrc = path.join(BUILD_RESOURCES, 'LICENSE.txt');
  const iconSrc = path.join(BUILD_RESOURCES, 'icon.ico');
  
  if (!fs.existsSync(licenseSrc)) {
    throw new Error('Falta LICENSE.txt en build-resources');
  }
  if (!fs.existsSync(iconSrc)) {
    throw new Error('Falta icon.ico en build-resources');
  }
  
  // 5. Compilar el instalador NSIS
  log('Compilando instalador NSIS...');
  
  // Buscar makensis
  let makensisPath = 'makensis';
  const possiblePaths = [
    'C:\\Program Files (x86)\\NSIS\\makensis.exe',
    'C:\\Program Files\\NSIS\\makensis.exe',
    path.join(process.env.LOCALAPPDATA, 'NSIS', 'makensis.exe'),
  ];
  
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      makensisPath = `"${p}"`;
      break;
    }
  }
  
  // Cambiar al directorio build-resources para que las rutas relativas funcionen
  const cmd = `${makensisPath} "${NSI_SCRIPT}"`;
  if (!runCommand(cmd, BUILD_RESOURCES)) {
    throw new Error('Falló la compilación NSIS. ¿Está NSIS instalado?');
  }
  
  // 6. Mover el instalador generado a dist-installer
  const generatedInstaller = path.join(BUILD_RESOURCES, `PDFtoEXCEL Setup 1.0.0.exe`);
  const finalInstaller = path.join(OUTPUT_DIR, `PDFtoEXCEL Setup 1.0.0.exe`);
  
  if (fs.existsSync(generatedInstaller)) {
    if (fs.existsSync(finalInstaller)) {
      fs.unlinkSync(finalInstaller);
    }
    fs.renameSync(generatedInstaller, finalInstaller);
    log(`Instalador creado: ${finalInstaller}`);
    
    const stats = fs.statSync(finalInstaller);
    log(`Tamaño: ${(stats.size / (1024 * 1024)).toFixed(1)} MB`);
  } else {
    throw new Error('No se generó el instalador NSIS');
  }
  
  // 7. Limpiar archivos temporales
  fs.rmSync(nsiDistSource, { recursive: true, force: true });
  
  log('=== Instalador completado correctamente ===');
}

try {
  main();
} catch (error) {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
}