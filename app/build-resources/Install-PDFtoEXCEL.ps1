<#
.SYNOPSIS
    Instalador de PDFtoEXCEL - Convierte PDF a Excel
.DESCRIPTION
    Instala PDFtoEXCEL en %LocalAppData%\PDFtoEXCEL y crea accesos directos
    en el Menú Inicio y Escritorio.
.NOTES
    Ejecutar como administrador para instalación para todos los usuarios
    (se instalará en %ProgramFiles%\PDFtoEXCEL)
#>

param(
    [switch]$AllUsers,
    [switch]$NoShortcuts,
    [string]$InstallDir = ""
)

$ErrorActionPreference = "Stop"

# Configuración
$AppName = "PDFtoEXCEL"
$Version = "1.0.0"
$Publisher = "Jorge Lucena Sanz"
$ExeName = "PDFtoEXCEL.exe"

# Determinar directorio de instalación
if (-not $InstallDir) {
    if ($AllUsers -and ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        $InstallDir = "${env:ProgramFiles}\$AppName"
    } else {
        $InstallDir = "${env:LocalAppData}\$AppName"
    }
}

$StartMenuDir = if ($AllUsers) { "${env:ProgramData}\Microsoft\Windows\Start Menu\Programs\$AppName" } else { "${env:AppData}\Microsoft\Windows\Start Menu\Programs\$AppName" }
$DesktopDir = if ($AllUsers) { "${env:Public}\Desktop" } else { "${env:UserProfile}\Desktop" }

Write-Host "==========================================" -ForegroundColor Green
Write-Host "  Instalador de $AppName v$Version" -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Directorio de instalación: $InstallDir"
Write-Host "Menú Inicio: $StartMenuDir"
Write-Host "Escritorio: $DesktopDir"
Write-Host ""

# Verificar si ya está instalado
if (Test-Path "$InstallDir\$ExeName") {
    $confirm = Read-Host "$AppName ya está instalado. ¿Reinstalar? (s/N)"
    if ($confirm -notmatch '^[sS]') {
        Write-Host "Instalación cancelada." -ForegroundColor Yellow
        exit 0
    }
    Write-Host "Eliminando instalación anterior..." -ForegroundColor Yellow
    Remove-Item "$InstallDir" -Recurse -Force -ErrorAction SilentlyContinue
}

# Crear directorio
Write-Host "Creando directorio de instalación..." -ForegroundColor Cyan
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null

# Copiar archivos (asumiendo que el script está junto a la carpeta PDFtoEXCEL)
$SourceDir = "$PSScriptRoot\..\dist\PDFtoEXCEL"
if (-not (Test-Path $SourceDir)) {
    # Buscar en ubicaciones comunes
    $possiblePaths = @(
        "$PSScriptRoot\..\dist\PDFtoEXCEL",
        "$PSScriptRoot\PDFtoEXCEL",
        (Split-Path $MyInvocation.MyCommand.Definition -Parent) + "\..\dist\PDFtoEXCEL"
    )
    foreach ($p in $possiblePaths) {
        if (Test-Path $p) { $SourceDir = $p; break }
    }
}

if (-not (Test-Path "$SourceDir\$ExeName")) {
    Write-Error "No se encontró la aplicación en $SourceDir"
    Write-Host "Asegúrate de haber ejecutado 'npm run dist' primero." -ForegroundColor Red
    exit 1
}

Write-Host "Copiando archivos..." -ForegroundColor Cyan
Copy-Item "$SourceDir\*" -Destination $InstallDir -Recurse -Force

# Crear accesos directos
if (-not $NoShortcuts) {
    Write-Host "Creando accesos directos..." -ForegroundColor Cyan
    
    $WshShell = New-Object -ComObject WScript.Shell
    
    # Menú Inicio
    New-Item -ItemType Directory -Path $StartMenuDir -Force | Out-Null
    $Shortcut = $WshShell.CreateShortcut("$StartMenuDir\$AppName.lnk")
    $Shortcut.TargetPath = "$InstallDir\$ExeName"
    $Shortcut.WorkingDirectory = $InstallDir
    $Shortcut.Description = "Convierte extractos PDF a Excel"
    $Shortcut.Save()
    
    $ShortcutUninst = $WshShell.CreateShortcut("$StartMenuDir\Desinstalar $AppName.lnk")
    $ShortcutUninst.TargetPath = "$InstallDir\Uninstall.exe"
    $ShortcutUninst.WorkingDirectory = $InstallDir
    $ShortcutUninst.Description = "Desinstalar $AppName"
    $ShortcutUninst.Save()
    
    # Escritorio
    $ShortcutDesk = $WshShell.CreateShortcut("$DesktopDir\$AppName.lnk")
    $ShortcutDesk.TargetPath = "$InstallDir\$ExeName"
    $ShortcutDesk.WorkingDirectory = $InstallDir
    $ShortcutDesk.Description = "Convierte extractos PDF a Excel"
    $ShortcutDesk.Save()
}

# Crear desinstalador simple
$UninstallScript = @"
`$ErrorActionPreference = "Stop"
`$AppName = "$AppName"
`$InstallDir = "$InstallDir"
`$StartMenuDir = "$StartMenuDir"
`$DesktopDir = "$DesktopDir"

Write-Host "Desinstalando `$AppName..."

# Eliminar accesos directos
Remove-Item "`$StartMenuDir" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item "`$DesktopDir\`$AppName.lnk" -Force -ErrorAction SilentlyContinue

# Eliminar archivos
Remove-Item "`$InstallDir" -Recurse -Force -ErrorAction SilentlyContinue

# Limpiar claves de registro (opcional)
Remove-Item "HKCU:\Software\`$AppName" -Recurse -Force -ErrorAction SilentlyContinue
if (`$AllUsers) { Remove-Item "HKLM:\Software\`$AppName" -Recurse -Force -ErrorAction SilentlyContinue }

Write-Host "`$AppName desinstalado correctamente." -ForegroundColor Green
Read-Host "Presione Enter para salir"
"@

$UninstallPath = "$InstallDir\Uninstall.ps1"
$UninstallScript | Set-Content -Path $UninstallPath -Encoding UTF8

# Crear Uninstall.exe wrapper (usa PowerShell)
$UninstallWrapper = @"
@echo off
powershell -ExecutionPolicy Bypass -File "%~dp0Uninstall.ps1"
"@
Set-Content -Path "$InstallDir\Uninstall.bat" -Value $UninstallWrapper -Encoding ASCII

# Registro para "Aplicaciones instaladas" (opcional)
$RegPath = if ($AllUsers) { "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$AppName" } else { "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$AppName" }
New-Item -Path $RegPath -Force | Out-Null
New-ItemProperty -Path $RegPath -Name "DisplayName" -Value "$AppName" -PropertyType String -Force | Out-Null
New-ItemProperty -Path $RegPath -Name "DisplayVersion" -Value $Version -PropertyType String -Force | Out-Null
New-ItemProperty -Path $RegPath -Name "Publisher" -Value $Publisher -PropertyType String -Force | Out-Null
New-ItemProperty -Path $RegPath -Name "UninstallString" -Value "`"$InstallDir\Uninstall.bat`"" -PropertyType String -Force | Out-Null
New-ItemProperty -Path $RegPath -Name "QuietUninstallString" -Value "`"$InstallDir\Uninstall.bat`" /S" -PropertyType String -Force | Out-Null
New-ItemProperty -Path $RegPath -Name "InstallLocation" -Value $InstallDir -PropertyType String -Force | Out-Null
New-ItemProperty -Path $RegPath -Name "NoModify" -Value 1 -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path $RegPath -Name "NoRepair" -Value 1 -PropertyType DWord -Force | Out-Null

Write-Host ""
Write-Host "==========================================" -ForegroundColor Green
Write-Host "  ¡Instalación completada!" -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Green
Write-Host ""
Write-Host "PDFtoEXCEL se instaló en: $InstallDir"
Write-Host ""
Write-Host "Para desinstalar: Ejecute 'Uninstall.bat' en la carpeta de instalación"
Write-Host "                o use 'Agregar o quitar programas' en Windows."
Write-Host ""
Read-Host "Presione Enter para salir"