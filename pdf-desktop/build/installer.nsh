; MES PDF: tell Windows that this program can open PDFs (Settings > Apps > Default apps, and "Open with").
; It does not take over as the default by itself: Windows leaves that choice to the person.
!macro customInstall
  WriteRegStr SHCTX "Software\Classes\MESPDF.Document" "" "PDF document"
  WriteRegStr SHCTX "Software\Classes\MESPDF.Document\DefaultIcon" "" "$INSTDIR\resources\mes-pdf.ico"
  WriteRegStr SHCTX "Software\Classes\MESPDF.Document\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr SHCTX "Software\Classes\.pdf\OpenWithProgids" "MESPDF.Document" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".pdf" ""
  WriteRegStr SHCTX "Software\Math Easy Solutions\MES PDF\Capabilities" "ApplicationName" "MES PDF"
  WriteRegStr SHCTX "Software\Math Easy Solutions\MES PDF\Capabilities" "ApplicationDescription" "Open, sign, fill in, annotate and edit PDFs"
  WriteRegStr SHCTX "Software\Math Easy Solutions\MES PDF\Capabilities\FileAssociations" ".pdf" "MESPDF.Document"
  WriteRegStr SHCTX "Software\RegisteredApplications" "MES PDF" "Software\Math Easy Solutions\MES PDF\Capabilities"
  ; mespdf:// = the "Open in app" button on mes.fm/pdf
  WriteRegStr SHCTX "Software\Classes\mespdf" "" "URL:MES PDF"
  WriteRegStr SHCTX "Software\Classes\mespdf" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\mespdf\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegKey SHCTX "Software\Classes\MESPDF.Document"
  DeleteRegKey SHCTX "Software\Classes\mespdf"
  DeleteRegValue SHCTX "Software\Classes\.pdf\OpenWithProgids" "MESPDF.Document"
  DeleteRegKey SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
  DeleteRegKey SHCTX "Software\Math Easy Solutions\MES PDF"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "MES PDF"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
