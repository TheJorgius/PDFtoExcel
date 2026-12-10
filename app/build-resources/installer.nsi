; PDFtoEXCEL NSIS Installer Script
; Generates a standard Windows installer without code signing requirements

!define APP_NAME "PDFtoEXCEL"
!define APP_VERSION "1.0.0"
!define APP_PUBLISHER "Jorge Lucena Sanz"
!define APP_EXE "PDFtoEXCEL.exe"
!define APP_DESCRIPTION "Convierte extractos PDF (Wise y genéricos) a Excel"
!define INSTALL_REGISTRY_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}"

; Standard all-users paths (work on all modern Windows versions)
!define ALLUSERS_STARTMENU "C:\ProgramData\Microsoft\Windows\Start Menu\Programs"
!define ALLUSERS_DESKTOP "C:\Users\Public\Desktop"

; Include Modern UI
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

; General settings
Name "${APP_NAME}"
OutFile "PDFtoEXCEL Setup ${APP_VERSION}.exe"
InstallDir "$PROGRAMFILES64\${APP_NAME}"
InstallDirRegKey HKLM "${INSTALL_REGISTRY_KEY}" "InstallLocation"
ShowInstDetails show
ShowUninstDetails show
XPStyle on
RequestExecutionLevel admin

; Icon
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"

; Uninstaller also needs admin rights
!define MUI_UNREQUESTEXECUTIONLEVEL admin

; Modern UI Pages
!define MUI_WELCOMEPAGE_TITLE "Bienvenido al instalador de ${APP_NAME}"
!define MUI_WELCOMEPAGE_TEXT "Este asistente instalará ${APP_NAME} ${APP_VERSION} en su equipo.$\n$\nHaga clic en Siguiente para continuar."

!define MUI_LICENSEPAGE_TEXT_TOP "Por favor, lea el siguiente acuerdo de licencia antes de instalar ${APP_NAME}."
!define MUI_LICENSEPAGE_TEXT_BOTTOM "Si acepta los términos del acuerdo, haga clic en Acepto para continuar."

!define MUI_DIRECTORYPAGE_TEXT_TOP "Seleccione la carpeta donde desea instalar ${APP_NAME}:"
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "Carpeta de destino"

!define MUI_INSTFILESPAGE_TEXT_INSTALLING "Instalando ${APP_NAME}..."
!define MUI_INSTFILEPSAGE_FINISHHEADER_TEXT "Instalación completada"
!define MUI_INSTFILEPSAGE_FINISHTEXT "La instalación de ${APP_NAME} ${APP_VERSION} se ha completado correctamente."

!define MUI_UNWELCOMEPAGE_TITLE "Desinstalar ${APP_NAME}"
!define MUI_UNWELCOMEPAGE_TEXT "Este asistente desinstalará ${APP_NAME} ${APP_VERSION} de su equipo."

!define MUI_UNFINISHPAGE_TITLE "Desinstalación completada"
!define MUI_UNFINISHPAGE_TEXT "${APP_NAME} se ha desinstalado correctamente de su equipo."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "LICENSE.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Ejecutar ${APP_NAME}"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_WELCOME
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "Spanish"

; Reserved files
ReserveFile "icon.ico"

Function .onInit
  ; Check if already installed (check both registry views)
  ReadRegStr $0 HKLM "${INSTALL_REGISTRY_KEY}" "UninstallString"
  StrCmp $0 "" check64
  goto alreadyInstalled
  check64:
  ReadRegStr $0 HKLM64 "${INSTALL_REGISTRY_KEY}" "UninstallString"
  StrCmp $0 "" notInstalled
  alreadyInstalled:
    MessageBox MB_ICONEXCLAMATION|MB_OK "${APP_NAME} ya está instalado. Use 'Agregar o quitar programas' para desinstalarlo primero."
    Abort
  notInstalled:
FunctionEnd

Section "MainSection" SEC01
  SectionIn RO
  
  ; Create install directory
  CreateDirectory "$INSTDIR"
  
  ; Copy all files from the portable distribution
  SetOutPath "$INSTDIR"
  File /r "dist\PDFtoEXCEL\*"
  
  ; Create Start Menu shortcuts (all users)
  CreateDirectory "${ALLUSERS_STARTMENU}\${APP_NAME}"
  CreateShortCut "${ALLUSERS_STARTMENU}\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\resources\app\icon.ico" 0
  CreateShortCut "${ALLUSERS_STARTMENU}\${APP_NAME}\Desinstalar ${APP_NAME}.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\resources\app\icon.ico" 0
  
  ; Create Desktop shortcut (all users)
  CreateShortCut "${ALLUSERS_DESKTOP}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\resources\app\icon.ico" 0
  
  ; Write uninstaller
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  
  ; Registry entries for Add/Remove Programs (32-bit view)
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "DisplayIcon" "$INSTDIR\resources\app\icon.ico"
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "NoRepair" 1
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "SystemComponent" 0
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "WindowsInstaller" 0
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "EstimatedSize" 256000
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "URLInfoAbout" "https://github.com/"
  
  ; Also write to 64-bit registry view (critical for Windows Settings on 64-bit Windows)
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "DisplayIcon" "$INSTDIR\resources\app\icon.ico"
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "NoModify" 1
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "NoRepair" 1
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "SystemComponent" 0
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "WindowsInstaller" 0
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "EstimatedSize" 256000
SectionEnd

Section -AdditionalIcons
  CreateShortCut "${ALLUSERS_STARTMENU}\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\resources\app\icon.ico" 0
  CreateShortCut "${ALLUSERS_DESKTOP}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\resources\app\icon.ico" 0
SectionEnd

Section -Post
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  
  ; Write registry entries (32-bit view)
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${INSTALL_REGISTRY_KEY}" "DisplayIcon" "$INSTDIR\resources\app\icon.ico"
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "NoRepair" 1
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "SystemComponent" 0
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "WindowsInstaller" 0
  WriteRegDWORD HKLM "${INSTALL_REGISTRY_KEY}" "EstimatedSize" 256000
  
  ; Also write to 64-bit registry view
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM64 "${INSTALL_REGISTRY_KEY}" "DisplayIcon" "$INSTDIR\resources\app\icon.ico"
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "NoModify" 1
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "NoRepair" 1
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "SystemComponent" 0
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "WindowsInstaller" 0
  WriteRegDWORD HKLM64 "${INSTALL_REGISTRY_KEY}" "EstimatedSize" 256000
SectionEnd

Function un.onInit
  MessageBox MB_ICONQUESTION|MB_YESNO|MB_DEFBUTTON2 \
    "¿Está seguro de que desea desinstalar ${APP_NAME} ${APP_VERSION}?" \
    IDYES +2
  Abort
FunctionEnd

Section Uninstall
  ; Remove Start Menu shortcuts (all users)
  RMDir /r "${ALLUSERS_STARTMENU}\${APP_NAME}"
  
  ; Remove Desktop shortcut (all users)
  Delete "${ALLUSERS_DESKTOP}\${APP_NAME}.lnk"
  
  ; Remove installed files (use REBOOTOK to handle locked files)
  RMDir /r /REBOOTOK "$INSTDIR"
  
  ; Remove registry entries (both views)
  DeleteRegKey HKLM "${INSTALL_REGISTRY_KEY}"
  DeleteRegKey HKLM64 "${INSTALL_REGISTRY_KEY}"
  
  ; Remove uninstaller registry key (sometimes Windows creates it)
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}_is1"
  DeleteRegKey HKLM64 "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}_is1"
SectionEnd