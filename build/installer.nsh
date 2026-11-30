; Edgeboard installer additions (electron-builder NSIS, per-user).

!macro customInit
  ; Close a running Edgeboard so its files can be replaced. Harmless when it isn't installed or running.
  IfFileExists "$LOCALAPPDATA\Programs\Edgeboard\Edgeboard.exe" 0 +3
    nsExec::Exec '"$LOCALAPPDATA\Programs\Edgeboard\Edgeboard.exe" --quit'
    Sleep 2000
!macroend

!macro customUnInstall
  ; Remove "start at sign-in" on a real uninstall only; an update keeps the user's choice.
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Edgeboard"
  ${endIf}
!macroend
