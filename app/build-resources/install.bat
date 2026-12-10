@echo off
setlocal
title Instalador PDFtoEXCEL

echo ==========================================
echo   Instalador de PDFtoEXCEL v1.0.0
echo ==========================================
echo.

REM Detectar si estamos en la carpeta correcta
set "SCRIPT_DIR=%~dp0"
set "APP_DIR=%SCRIPT_DIR%\..\dist\PDFtoEXCEL"

if not exist "%APP_DIR%\PDFtoEXCEL.exe" (
    echo Error: No se encuentra la aplicacion en %APP_DIR%
    echo Ejecute primero: npm run dist
    echo.
    pause
    exit /b 1
)

echo Copiando archivos de instalacion...
powershell -ExecutionPolicy Bypass -File "%SCRIPT_DIR%\Install-PDFtoEXCEL.ps1" %*

pause