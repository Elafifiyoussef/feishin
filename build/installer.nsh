; Custom NSIS pieces for the mubox installer (electron-builder `nsis.include`).
;
; The uninstaller gets one extra page with a checkbox, unchecked by default: "Also delete my mubox
; data". Left unchecked (and always for a silent uninstall or an update) only the program is
; removed and %APPDATA%\mubox stays: the library's database, settings and downloads.

!include nsDialogs.nsh
!include LogicLib.nsh

; Per user only (ADR-0011): with `perMachine: false` and the assisted installer, electron-builder still
; asks "Only for me" or "Anyone who uses this computer". "Anyone" installs to Program Files (admin) and
; makes the uninstaller look for the data in the all-users AppData. This skips the question, in the
; installer and the uninstaller.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!ifdef BUILD_UNINSTALLER
  Var DeleteDataCheckbox
  Var DeleteDataChecked

  Function un.DeleteDataPageCreate
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0 0 100% 44u "Uninstalling removes the mubox program. Your data (the library's database with play counts and playlists, edits, trash and settings) stays on this PC unless you tick the box below. Your music folder is never deleted."
    Pop $0
    ${NSD_CreateCheckbox} 0 56u 100% 12u "Also delete my mubox data"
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
