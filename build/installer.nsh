!define WAVEZZ_UNINSTALL_UI_EXE "WavezzUninstallUI.exe"

!macro customInstall
  ; The launcher treats this as proof that files, registry entries, and shortcuts were written.
  SetErrorLevel 42
!macroend

!macro customUnInit
  !if "$%WAVEZZ_UNINSTALL_UI_PATH%" != ""
    ; Embed the UI in the real uninstaller and extract it only for interactive
    ; removal. Upgrades and silent removal never start it.
    ${IfNot} ${Silent}
      InitPluginsDir
      SetOutPath "$PLUGINSDIR"
      ClearErrors
      File /oname=${WAVEZZ_UNINSTALL_UI_EXE} "$%WAVEZZ_UNINSTALL_UI_PATH%"
      ${IfNot} ${Errors}
        ExecWait '"$PLUGINSDIR\${WAVEZZ_UNINSTALL_UI_EXE}" $installMode "$INSTDIR"' $0
        ${IfNot} ${Errors}
          SetErrorLevel $0
          Quit
        ${EndIf}
      ${EndIf}
      SetOutPath "$INSTDIR"
    ${EndIf}
  !endif
!macroend
