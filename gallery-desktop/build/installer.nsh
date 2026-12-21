; Windows "Default apps": lists MES Gallery with the types it opens, so it can be picked there (Settings, Apps, Default apps)
!macro mesAssoc EXT ID
  WriteRegStr HKCU "Software\MES Gallery\Capabilities\FileAssociations" "${EXT}" "${ID}"
!macroend
!macro customInstall
  WriteRegStr HKCU "Software\MES Gallery\Capabilities" "ApplicationName" "MES Gallery"
  WriteRegStr HKCU "Software\MES Gallery\Capabilities" "ApplicationDescription" "Opens your photos and videos and finds them in plain words."
  !insertmacro mesAssoc ".mp4" "MESGallery.video"
  !insertmacro mesAssoc ".m4v" "MESGallery.video"
  !insertmacro mesAssoc ".mov" "MESGallery.video"
  !insertmacro mesAssoc ".webm" "MESGallery.video"
  !insertmacro mesAssoc ".mkv" "MESGallery.video"
  !insertmacro mesAssoc ".ogv" "MESGallery.video"
  !insertmacro mesAssoc ".3gp" "MESGallery.video"
  !insertmacro mesAssoc ".jpg" "MESGallery.image"
  !insertmacro mesAssoc ".jpeg" "MESGallery.image"
  !insertmacro mesAssoc ".png" "MESGallery.image"
  !insertmacro mesAssoc ".gif" "MESGallery.image"
  !insertmacro mesAssoc ".webp" "MESGallery.image"
  !insertmacro mesAssoc ".avif" "MESGallery.image"
  !insertmacro mesAssoc ".bmp" "MESGallery.image"
  !insertmacro mesAssoc ".heic" "MESGallery.image"
  !insertmacro mesAssoc ".heif" "MESGallery.image"
  !insertmacro mesAssoc ".tif" "MESGallery.image"
  !insertmacro mesAssoc ".tiff" "MESGallery.image"
  WriteRegStr HKCU "Software\RegisteredApplications" "MES Gallery" "Software\MES Gallery\Capabilities"
!macroend
!macro customUnInstall
  DeleteRegValue HKCU "Software\RegisteredApplications" "MES Gallery"
  DeleteRegKey HKCU "Software\MES Gallery"
!macroend
