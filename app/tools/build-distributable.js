'use strict';

/**
 * Crea un paquete distribuible completo:
 * - Portable app (de package-app.js)
 * - Instalador PowerShell + batch wrapper
 * - README de instalación
 * Todo empaquetado en un ZIP listo para subir a GitHub Releases / web
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const APP_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(APP_DIR, 'dist');
const PORTABLE_DIR = path.join(DIST_DIR, 'PDFtoEXCEL');
const INSTALLER_DIR = path.join(APP_DIR, 'build-resources');
const OUTPUT_DIR = path.join(DIST_DIR, 'releases');
const VERSION = require(path.join(APP_DIR, 'package.json')).version;

const ZIP_NAME = `PDFtoEXCEL-${VERSION}-windows-x64.zip`;
const PORTABLE_ZIP_NAME = `PDFtoEXCEL-${VERSION}-portable-windows-x64.zip`;

function log(msg) {
  console.log(`- ${msg}`);
}

function run(cmd, cwd = APP_DIR) {
  log(`Ejecutando: ${cmd}`);
  execSync(cmd, { cwd, stdio: 'inherit', shell: true });
}

function copyDir(src, dest) {
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function main() {
  log('=== Construyendo paquete distribuible PDFtoEXCEL ===');
  
  // 1. Verificar que existe la app portable
  if (!fs.existsSync(path.join(PORTABLE_DIR, 'PDFtoEXCEL.exe'))) {
    log('La app portable no existe. Ejecutando package-app.mjs...');
    run('node tools/package-app.mjs');
  }
  
  // 2. Limpiar y crear directorio de salida
  log(`Limpiando ${OUTPUT_DIR}...`);
  fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  
  // 3. Crear ZIP portable (solo la app)
  log(`Creando ${PORTABLE_ZIP_NAME}...`);
  const portableZipPath = path.join(OUTPUT_DIR, PORTABLE_ZIP_NAME);
  run(`powershell -Command "Compress-Archive -Path '${PORTABLE_DIR}\\*' -DestinationPath '${portableZipPath}' -Force"`);
  
  // 4. Crear paquete completo con instalador
  log('Creando paquete completo con instalador...');
  const fullPkgDir = path.join(OUTPUT_DIR, `PDFtoEXCEL-${VERSION}-full`);
  fs.rmSync(fullPkgDir, { recursive: true, force: true });
  fs.mkdirSync(fullPkgDir, { recursive: true });
  
  // Copiar app portable
  copyDir(PORTABLE_DIR, path.join(fullPkgDir, 'PDFtoEXCEL'));
  
  // Copiar instalador
  fs.copyFileSync(
    path.join(INSTALLER_DIR, 'Install-PDFtoEXCEL.ps1'),
    path.join(fullPkgDir, 'Install-PDFtoEXCEL.ps1')
  );
  fs.copyFileSync(
    path.join(INSTALLER_DIR, 'install.bat'),
    path.join(fullPkgDir, 'install.bat')
  );
  fs.copyFileSync(
    path.join(INSTALLER_DIR, 'icon.ico'),
    path.join(fullPkgDir, 'icon.ico')
  );
  
  // Copiar README
  const readmeSrc = path.join(APP_DIR, 'README.md');
  if (fs.existsSync(readmeSrc)) {
    fs.copyFileSync(readmeSrc, path.join(fullPkgDir, 'README.md'));
  }
  
  // Crear README de instalación específico
  const installReadme = `# PDFtoEXCEL v${VERSION} - Paquete Completo

## Instalación Rápida (Recomendada)

### Opción 1: Instalador Automático (crea accesos directos)
\`\`\`cmd
install.bat
\`\`\`
- Instala en \`%LocalAppData%\\PDFtoEXCEL\` (usuario actual)
- Crea accesos directos en Menú Inicio y Escritorio
- Registra en "Agregar o quitar programas"

### Opción 2: Instalación para Todos los Usuarios (requiere Admin)
\`\`\`cmd
install.bat -AllUsers
\`\`\`
- Instala en \`%ProgramFiles%\\PDFtoEXCEL\`
- Accesos directos para todos los usuarios

### Opción 3: Portable (sin instalación)
Simplemente ejecute \`PDFtoEXCEL\\PDFtoEXCEL.exe\` directamente.

## Desinstalación
- Desde "Agregar o quitar programas" en Windows
- O ejecute \`Uninstall.bat\` en la carpeta de instalación

## Requisitos
- Windows 10/11 (x64)
- No requiere .NET, Java ni runtimes adicionales

## Modos de Conversión
1. **Automático** - Detecta Wise, bancos genéricos, tablas o texto
2. **Extracto Wise** - Estructura específica de Wise
3. **Extracto Bancario** - Otros bancos (BBVA, Santander, CaixaBank, etc.)
4. **Tablas y Texto** - Detección mejorada de columnas
5. **Literal** - Fidelidad visual exacta al PDF

## Licencia
Propietaria - Copyright (c) 2026 Jorge Lucena Sanz. Todos los derechos reservados.
Software solicitado por Uncrewed Aerosystems Ibérica, S.L.
Uso personal gratuito. Prohibida la distribucion y modificacion sin autorizacion.
`;
  fs.writeFileSync(path.join(fullPkgDir, 'INSTALACION.md'), installReadme, 'utf8');
  
  // Crear ZIP completo (usar 7zip para rutas largas)
  log(`Creando ${ZIP_NAME}...`);
  const fullZipPath = path.join(OUTPUT_DIR, ZIP_NAME);
  
  // Verificar si 7zip está disponible
  let has7zip = false;
  try {
    execSync('7z', { stdio: 'ignore' });
    has7zip = true;
  } catch {}
  
  if (has7zip) {
    run(`7z a -tzip "${fullZipPath}" "${fullPkgDir}\\*" -mx=5`);
  } else {
    // Fallback: copiar solo lo esencial (sin node_modules profundo)
    log('7zip no disponible, usando método alternativo...');
    const essentialDir = path.join(OUTPUT_DIR, `PDFtoEXCEL-${VERSION}-essential`);
    fs.rmSync(essentialDir, { recursive: true, force: true });
    fs.mkdirSync(essentialDir, { recursive: true });
    
    // Copiar solo lo necesario
    copyDir(path.join(fullPkgDir, 'PDFtoEXCEL'), path.join(essentialDir, 'PDFtoEXCEL'));
    fs.copyFileSync(path.join(fullPkgDir, 'Install-PDFtoEXCEL.ps1'), path.join(essentialDir, 'Install-PDFtoEXCEL.ps1'));
    fs.copyFileSync(path.join(fullPkgDir, 'install.bat'), path.join(essentialDir, 'install.bat'));
    fs.copyFileSync(path.join(fullPkgDir, 'icon.ico'), path.join(essentialDir, 'icon.ico'));
    if (fs.existsSync(path.join(fullPkgDir, 'README.md'))) {
      fs.copyFileSync(path.join(fullPkgDir, 'README.md'), path.join(essentialDir, 'README.md'));
    }
    fs.copyFileSync(path.join(fullPkgDir, 'INSTALACION.md'), path.join(essentialDir, 'INSTALACION.md'));
    
    run(`powershell -Command "Compress-Archive -Path '${essentialDir}\\*' -DestinationPath '${fullZipPath}' -Force"`);
    fs.rmSync(essentialDir, { recursive: true, force: true });
  }
  
  // Limpiar directorio temporal
  fs.rmSync(fullPkgDir, { recursive: true, force: true });
  
  // Mostrar resultados
  log('');
  log('=== Paquetes creados ===');
  const files = fs.readdirSync(OUTPUT_DIR);
  for (const file of files) {
    const stats = fs.statSync(path.join(OUTPUT_DIR, file));
    const sizeMB = (stats.size / (1024 * 1024)).toFixed(1);
    log(`  ${file} (${sizeMB} MB)`);
  }
  
  log('');
  log('Listo para distribuir!');
  log(`Subir a GitHub Releases: ${OUTPUT_DIR}\\${ZIP_NAME}`);
}

try {
  main();
} catch (error) {
  console.error('ERROR:', error.message);
  process.exit(1);
}