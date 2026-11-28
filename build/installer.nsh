; Jarvis PC installer extras.
; Anil keeps all Jarvis work on the D drive: the first install goes to D:\Jarvis-App\Jarvis-PC\app
; (fixed folder, so an upgrade never moves the app into a new sub-folder). The app keeps its data NEXT to that folder, in
; D:\Jarvis-App\Jarvis-PC\data, so a new version or an uninstall never deletes his settings or logs.
!macro preInit
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  StrCmp $0 "" 0 jarvis_done
  IfFileExists "D:\*.*" 0 jarvis_done
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "D:\Jarvis-App\Jarvis-PC\app"
  jarvis_done:
!macroend
