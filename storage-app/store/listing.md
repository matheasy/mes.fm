# MES Storage

App name (both stores): MES Storage
Subtitle (App Store, max 30): See what fills your folders
Category: Utilities (App Store) / Tools (Play). Price: free. No ads, no in-app purchases, no tracking.

## Short description (Play, max 80)

See what takes up space in a folder: sunburst, treemap, biggest files. No ads.

## Full description

MES Storage shows what is taking up space in a folder on your phone, like a disk-usage analyzer on a computer.

• iPhone: see which photos and videos take the most space (with your permission)
• Android: one tap for camera photos, Pictures, Movies, Documents, Music and WhatsApp media
• Pick any other folder, or look at all your folders together
• The biggest files first, with small pictures; tap one to open it
• Sunburst rings and a treemap: tap a folder to zoom in, tap the middle to go back
• Totals by file type (videos, pictures, audio, documents...), old and large files
• Find exact copies: compares the files themselves, on your phone, and picks the extra ones for you
• Delete what you don't need: files go to your phone's trash / Recently Deleted where there is one, and the app always asks first
• Android: see how much each app takes, its cache, and apps you haven't opened lately (optional, you turn it on)
• Empty folders and a searchable folder table
• Your phone's free and total storage
• Folders you pick are remembered, so you can scan them again with one tap
• Save a CSV or JSON report

Honest about what a phone allows: Android and iPhone only let an app see the folders you pick (and, on iPhone, your photos if you allow it). No app can see other apps' data or the whole phone; your phone's own Settings > Storage screen shows that.

Private: the app reads file names, sizes and dates, and looks inside a file only to show its picture, open it, or compare copies when you ask. It never uploads anything, and deletes only the files you pick and confirm. No account, no ads, no tracking. Works offline.

Made by Math Easy Solutions (mes.fm). Also on the web at mes.fm/storage.

## Keywords (App Store, max 100)

storage,disk,space,folder,size,analyzer,files,cleaner,usage,treemap,big files,duplicates,free space

## What's new

New first screen: tap a place and see what fills it. iPhone: your photos and videos by size. Android: one tap for camera photos, Movies, WhatsApp media and more. Small pictures in the lists, open a file to see what it is, look at all your folders together, and find exact copies. Delete files safely: to the trash or Recently Deleted first. Android: see how much each app takes. The biggest files now come first, and the charts are larger. Fixed: missing Refresh and Fill window buttons.

## URLs

Support: https://mes.fm/contact  Marketing: https://mes.fm/storage  Privacy: https://mes.fm/privacy-policy#storage-app

## App Review notes

Tap "Choose a folder in Files" and pick any folder in the Files picker (On My iPhone or iCloud Drive). The app adds up the sizes of the files in it and shows charts and lists. "Photos & videos" asks for photo library access and lists photos and videos by file size; the user can delete photos they pick, through iOS's own confirmation (PHAssetChangeRequest). For files the user allows it reads names, sizes and dates, and reads contents on the device only for thumbnails, "Open it" and "Find the exact copies". Files are deleted only after the user picks them and confirms (moved to Recently Deleted where available). The camera and microphone texts are only for iOS's own "Take Photo or Video" choice under "Pick single files"; the app has no camera feature of its own. The app has no account, no ads, no in-app purchases and collects no data. "Try an example" shows the charts without picking a folder.

## Play: notes for the release

- "Usage access" (PACKAGE_USAGE_STATS) is optional and off by default. The app explains what it reads before opening Android's switch, and uses it only for the Apps list (size, cache, last opened), on the device. No QUERY_ALL_PACKAGES: only apps with a launcher icon are visible. If Play Console shows a declaration for it: core feature = showing storage used per app.
- Data safety: nothing is collected or shared (everything stays on the device).
