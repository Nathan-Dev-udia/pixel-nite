Unicode true

!include "wails_tools.nsh"

# Versão em 4 partes exigida pelo Windows PE Header
VIProductVersion "${INFO_PRODUCTVERSION}.0"
VIFileVersion    "${INFO_PRODUCTVERSION}.0"

VIAddVersionKey "CompanyName"     "${INFO_COMPANYNAME}"
VIAddVersionKey "FileDescription" "Instalador do ${INFO_PRODUCTNAME}"
VIAddVersionKey "ProductVersion"  "${INFO_PRODUCTVERSION}"
VIAddVersionKey "FileVersion"     "${INFO_PRODUCTVERSION}"
VIAddVersionKey "LegalCopyright"  "${INFO_COPYRIGHT}"
VIAddVersionKey "ProductName"     "${INFO_PRODUCTNAME}"

# Suporte a telas HiDPI
ManifestDPIAware true

!include "MUI2.nsh"

# Ícone do app no instalador e no desinstalador
!define MUI_ICON "..\icon.ico"
!define MUI_UNICON "..\icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "sidebar.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "sidebar.bmp"

# Exibe descrição abaixo da lista para não cortar os nomes dos componentes
!define MUI_COMPONENTSPAGE_SMALLDESC
!define MUI_FINISHPAGE_NOAUTOCLOSE
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchApp
!define MUI_FINISHPAGE_RUN_TEXT "Iniciar o ${INFO_PRODUCTNAME}"

# Páginas do instalador (com seleção opcional do atalho na Área de Trabalho)
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

# Páginas do desinstalador
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

# Idioma Português (Brasil)
!insertmacro MUI_LANGUAGE "PortugueseBR"

Name "${INFO_PRODUCTNAME}"
OutFile "..\..\bin\${INFO_PROJECTNAME}-${ARCH}-installer.exe"
InstallDir "$PROGRAMFILES64\${INFO_PRODUCTNAME}"
ShowInstDetails show

Function .onInit
   !insertmacro wails.checkArchitecture
FunctionEnd

Function LaunchApp
   Exec '"$WINDIR\explorer.exe" "$INSTDIR\${PRODUCT_EXECUTABLE}"'
FunctionEnd

Section "Pixelnite (obrigatório)" SecCore
    SectionIn RO
    !insertmacro wails.setShellContext

    !insertmacro wails.webview2runtime

    # Fecha instâncias abertas sem /T (não mata o próprio instalador)
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "${PRODUCT_EXECUTABLE}"'
    Pop $0
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "Pixelnite.InputBridge.exe"'
    Pop $0
    Sleep 400

    SetOutPath "$INSTDIR"

    !insertmacro wails.files

    # Inclui o sidecar C# (DualShock / telemetria / botão Home / ViGEmBus)
    SetOutPath "$INSTDIR\sidecar\bin"
    File /nonfatal /r "..\..\..\sidecar\bin\*.*"
    SetOutPath "$INSTDIR"

    CreateShortcut "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}" "" "$INSTDIR\${PRODUCT_EXECUTABLE}" 0

    !insertmacro wails.associateFiles
    !insertmacro wails.associateCustomProtocols

    !insertmacro wails.writeUninstaller
SectionEnd

Section /o "Atalho na Área de Trabalho" SecDesktop
    !insertmacro wails.setShellContext
    CreateShortcut "$DESKTOP\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}" "" "$INSTDIR\${PRODUCT_EXECUTABLE}" 0
SectionEnd

LangString DESC_SecCore ${LANG_PORTUGUESEBR} "Instala o Pixelnite, o sidecar de controles e o atalho no Menu Iniciar."
LangString DESC_SecDesktop ${LANG_PORTUGUESEBR} "Cria um atalho opcional do Pixelnite na Área de Trabalho."

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} $(DESC_SecCore)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} $(DESC_SecDesktop)
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "uninstall"
    !insertmacro wails.setShellContext

    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "${PRODUCT_EXECUTABLE}"'
    Pop $0
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "Pixelnite.InputBridge.exe"'
    Pop $0
    Sleep 400

    # Remove apenas o cache do WebView2; preserva os jogos e configs em %APPDATA%\pixelnite
    RMDir /r "$AppData\${PRODUCT_EXECUTABLE}"

    RMDir /r "$INSTDIR"

    Delete "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk"
    Delete "$DESKTOP\${INFO_PRODUCTNAME}.lnk"

    !insertmacro wails.unassociateFiles
    !insertmacro wails.unassociateCustomProtocols

    !insertmacro wails.deleteUninstaller
SectionEnd
