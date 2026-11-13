; Custom NSIS pieces for the mubox installer (electron-builder `nsis.include`).
;
; The uninstaller gets one extra page with a checkbox, unchecked by default: "Also delete my mubox
; data". Left unchecked (and always for a silent uninstall or an update) only the program is
; removed and %APPDATA%\mubox stays: saved servers, settings and kept offline songs.

!include nsDialogs.nsh
!include LogicLib.nsh

!ifdef BUILD_UNINSTALLER
  Var DeleteDataCheckbox
  Var DeleteDataChecked

  Function un.DeleteDataPageCreate
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0 0 100% 36u "Uninstalling removes the mubox program. Your data (saved servers, settings and the songs you kept offline) stays on this PC unless you tick the box below."
    Pop $0
    ${NSD_CreateCheckbox} 0 48u 100% 12u "Also delete my mubox data"
    Pop $DeleteDataCheckbox
    nsDialogs::Show
  FunctionEnd

  Function un.DeleteDataPageLeave
    ${NSD_GetState} $DeleteDataCheckbox $DeleteDataChecked
  FunctionEnd
!endif

!macro customUnWelcomePage
  !insertmacro MUI_UNPAGE_WELCOME
  !ifdef BUILD_UNINSTALLER
    UninstPage custom un.DeleteDataPageCreate un.DeleteDataPageLeave
  !endif
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ${If} $DeleteDataChecked == ${BST_CHECKED}
      RMDir /r "$APPDATA\${APP_FILENAME}"
    ${EndIf}
  ${endif}
!macroend
