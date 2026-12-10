# PDF a Excel

Aplicación de escritorio para Windows que convierte extractos y tablas PDF en libros de Excel (`.xlsx`). Todo el proceso ocurre en el ordenador: no se sube ningún archivo a internet.

Está pensada especialmente para los extractos de **Wise** (y PDFs genéricos con tablas).

## Instalación (Recomendado)

Para instalar la aplicación correctamente en Windows (con accesos directos en Menú Inicio, Escritorio y registro en "Agregar o quitar programas"):

1. **Doble clic en `Instalar PDFtoEXCEL.bat`** (en esta carpeta)
2. Acepta el control de cuentas de usuario (UAC) cuando se solicite
3. La instalación es silenciosa y automática

Esto instalará PDFtoEXCEL en `C:\Program Files\PDFtoEXCEL` y creará:
- Accesos directos en Menú Inicio → Programas → PDFtoEXCEL
- Acceso directo en el Escritorio (para todos los usuarios)
- Entrada en "Agregar o quitar programas" de Windows

Para desinstalar: usa "Agregar o quitar programas" de Windows o ejecuta `Uninstall.exe` en la carpeta de instalación.

## Cómo abrirla (sin instalar)

Tienes tres formas, de la más cómoda a la más técnica:

1. **Doble clic en `Iniciar PDFtoEXCEL.bat`** (en esta carpeta). Abre la versión portable si existe, o la instalada.
2. **Ejecutable portable:** `app\dist\PDFtoEXCEL\PDFtoEXCEL.exe`. Puedes crear un acceso directo en el escritorio.
3. **Modo desarrollo:** abre una consola en `app` y ejecuta `npm start`.

## Cómo se usa

1. Arrastra uno o varios PDF a la zona de la izquierda, o pulsa sobre ella para elegirlos.
2. Elige el **modo de conversión**:
   - **Automático** (recomendado): detecta si es un extracto de Wise y usa el lector especializado; si no, reconstruye la tabla de forma genérica.
   - **Extracto Wise**: fuerza el lector de Wise (cabecera, comisiones e importes).
   - **Genérico**: agrupa el texto por filas y columnas según su posición en la página.
3. Elige la **carpeta de destino**. Si no eliges ninguna, se guarda junto al PDF original.
4. Pulsa **Convertir a Excel**.

Opciones adicionales:

- **Sobrescribir**: reemplaza el `.xlsx` si ya existe. Si está desactivado, se crea `nombre (1).xlsx`, `nombre (2).xlsx`, etc.
- **Abrir el Excel al terminar**: lanza el archivo con la aplicación asociada del sistema.

Atajos: `Ctrl+O` añadir PDF, `Ctrl+Shift+O` elegir carpeta, `Ctrl+Enter` convertir.

## Qué contiene el Excel

Cuando el PDF es un extracto de Wise se genera **una única hoja** (`Extracto`) que reproduce el documento original:

- La **cabecera** completa: dirección de Wise, título, periodo, fecha de generación, titular, membresía, filtros aplicados y rango de fechas.
- La **tabla** con las mismas tres columnas del PDF: descripción, comisión (`Fee`) e importe (`Amount`).
- El **pie** legal del documento.

Las filas mantienen la separación vertical del PDF, de modo que los bloques de movimientos se leen igual que en el original. No hay colores, bordes ni hojas adicionales.

Detalles del formato:

- Los importes son **números reales** con el código de moneda (`USD`, `EUR`…) tal como aparece en el PDF.
- Las fechas de la tabla se conservan como texto, porque así figuran en el extracto original.
- Se respetan los decimales que muestra cada importe (`17.30`, `13,750`).
- Los movimientos cancelados aparecen en su sitio, igual que en el PDF.

En modo genérico se crea una hoja por página (`Página 1`, `Página 2`…) intentando respetar la posición de las columnas del PDF.

## Límites conocidos

- El PDF debe tener **texto seleccionable**. Un PDF escaneado (una imagen) necesitaría OCR y no se puede convertir con esta herramienta.
- El lector de Wise está ajustado a un formato de referencia. Cambios en la maquetación de Wise pueden requerir ajustes.
- Algunos textos de cabecera del PDF están recortados en el propio documento (por ejemplo, la línea `Type: …` termina en `Rew`); se copian tal cual aparecen.

## Estructura del proyecto

```
De PDF a excel/
├─ Instalar PDFtoEXCEL.bat      Instalador con elevación UAC (recomendado)
├─ Iniciar PDFtoEXCEL.bat       Lanzador (usa versión instalada o portable)
├─ app/
│  ├─ main.js                   Proceso principal de Electron (diálogos, conversión)
│  ├─ preload.js                Puente seguro entre la interfaz y Electron
│  ├─ src/
│  │  ├─ pdf-text.js            Extracción de texto y coordenadas con pdf.js
│  │  ├─ wise.js                Lector especializado de extractos Wise
│  │  ├─ generic.js             Reconstrucción genérica de tablas
│  │  ├─ xlsx-writer.js         Generación del libro con ExcelJS
│  │  └─ convert.js             Orquestación de la conversión
│  ├─ ui/                       Interfaz (HTML, CSS y JavaScript)
│  ├─ tools/                    Utilidades de conversión, empaquetado y pruebas
│  ├─ build-resources/          Recursos del instalador (icono, licencia, script NSIS)
│  └─ dist/                     Versión portable (PDFtoEXCEL.exe)
└─ README.md
```

## Desarrollo

Requisitos: Node.js 20 o superior (probado con Node 26) y Windows.

```powershell
cd app
npm install
npm start
```

Conversión sin interfaz, útil para pruebas:

```powershell
node tools/convert-cli.js "ruta\a\tu\extracto.pdf" "ruta\de\salida" auto --overwrite
```

Pruebas:

```powershell
# Flujo completo en modo desarrollo (Electron + UI + conversión)
npx electron tools/smoke.js

# Recompilar la distribución portable
npm run dist

# Verificar la distribución empaquetada de principio a fin
npm run verify
```

## Construcción del instalador

Para crear el instalador de Windows (`.exe`) que se distribuye a los usuarios:

```powershell
cd app
npm run build:installer
```

Esto genera:
- `app/dist-installer/PDFtoEXCEL Setup 1.0.0.exe` — Instalador completo con NSIS
- Requiere NSIS instalado (`winget install NSIS.NSIS`)

El instalador:
- Se ejecuta con `Instalar PDFtoEXCEL.bat` (maneja elevación UAC)
- Instala en `C:\Program Files\PDFtoEXCEL`
- Crea accesos directos en Menú Inicio y Escritorio (todos los usuarios)
- Se registra en "Agregar o quitar programas"
- Incluye desinstalador completo

> El empaquetado (`npm run dist`) copia el motor de Electron ya instalado en `node_modules` y las dependencias de producción, sin descargar nada de internet. El resultado queda en `app/dist/PDFtoEXCEL/`.

> Nota: si `npm install` no extrae bien el binario de Electron, se puede descomprimir el ZIP de su caché (`%LOCALAPPDATA%\electron\Cache`) dentro de `app\node_modules\electron\dist` y crear `path.txt` con el texto `electron.exe`.
