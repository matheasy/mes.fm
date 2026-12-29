# recorder-app

- **1.0.2** (2026-12-29): 👁 Check (`rec-sections.md`), on GitHub. Once in three runs the packaged test reported "A VideoFrame was garbage collected without being closed" (one frame, at an end; the code of `R.steady` is older); two more runs were clean. Not looked into.

- **MES Screen Recorder** (2026-12-25, `fm.mes.recorder`, Mac and Windows only): `mes.fm/record` as a program. Folder `desktop-shell/apps/recorder/`
  (`build.py` changes the page, `page.js` joins it to the shell), shell part `desktop-shell/src/recorder.js` (`"recorder": true` in app.json, page calls
  `MESDesk.call("rec", what, ...)`). MES Screenshot takes still pictures only, so the two do not double each other.
- **Test:** `node desktop-shell/apps/recorder/test.js` (40 checks, about 35 s: real files, checked with ffprobe; a killed program; quitting while it records). It
  records a drawn stream, so no screen permission is needed. Page tests: `node tool_apps_src/screen-recorder-tests.js`, `node tool_apps_src/recorder-keys-tests.js`.
- **Long recordings** (2026-12-25): 30 minutes of 1280x720 at 30 pictures a second: 54,027 pictures, memory of the whole program between 560 and 700 MB from the first to the last minute, 909 MB for
  the 3 seconds in which the 328 MB file is finished.
- **Files:** always into a folder (`S.to = "dir"`), a piece about every 2 s (`videoKeyFrameIntervalDuration`: Chrome writes an MP4 piece at each full picture).
  Default `Movies/MES Screen Recorder`; the Mac App Store version has none and asks at the first recording. While it records the file is `.name.mp4.part`
  beside its empty final file. After a stop `mp4-fix.js` writes an ordinary MP4 through a second `.part` (the shell must not write straight into the target
  here, not even in the App Store version, because the same file is being read). After a crash `rescue` (next start) or `dropOut` turns the part into the recording.
- **1.0.1** (2026-12-28): the fix below; the Mac App Store build is uploaded, submit it once 1.0.0 is through review (`node asc-submit.mjs recorder --apply`).
- **First and last second** (2026-12-28, `MESRec.head` / `tail` / `steady().flush` in `tool_apps_src/screen-recorder/lib.js`, used by /record and MES Notes): the browser counts the first picture as time 0, and on a still screen it came up to 1 s late (picture ahead of the voice in the whole file); the last one was up to 1 s old; sound reaches the recorder 0.1 to 0.2 s late. So a picture is sent right after start and resume, and a pause or stop waits 0.3 s (`R.TAIL`), sends one more, then acts (a Stop pressed meanwhile follows). Tests must wait about 0.7 s after a pause.
  Measured with a voice whose pitch is a clock: before, the voice in the file ended 115 to 262 ms BEFORE the click and the picture was 0.8 to 1.2 s early; now it ends up to 0.2 s after the click, and the picture is within 0.1 s in Notes and the program (0.2 to 0.3 s on /record in a test under load).
- **Traps:** a recording that starts before the first picture of a new source is known gets a wrong size and a changed encoder in the middle
  (`MESRecHost.before` waits). Electron limits a captured screen to 1920 when only `frameRate` is asked with a maximum: ask for `width: {max: 7680}`.
  `desktopCapturer` lists no screen while the display sleeps. In hidden tests the first source is taken without asking.
- **Sound of the computer** on a Mac: `audio: "loopback"` (macOS 14.2+). It needs its own permission (Screen & System Audio Recording); without it the sound track ends at once
  or is silent, and the page says where to allow it. The plain Electron of the tests never gets it.
- **Shortcuts:** `globalShortcut`, Cmd/Ctrl+Shift+7 / 8 / 9 (start-stop, pause, picture), changed on the page (`S.gk`), "in use" is shown.
- **Menu bar / tray:** `call("live", { title, badge, run, items, menu })`; `menu` (lines that change) is new in `tray-core.js`. `run` = 1 only while recording: then closing the window
  keeps the program, otherwise closing ends it. Quit asks, then stops and saves.
- **MES Video Editor:** `open -b fm.mes.video <file>` on a Mac; on Windows the path from the registry. Not installed: the button opens mes.fm/desktop-apps#video.

## State (2026-12-25)

- GitHub release `recorder-v1.0.0` is out (Mac Apple chip, Mac Intel, Windows). The built Mac program and the App Store build in the sandbox passed all 41 tests; the built program recorded the real screen.
- App Store record 6852000357 (Mac only; made with `asc-new.mjs`, texts and pictures filled in). The owner confirmed the declarations on 2026-12-25; age rating (4+) and content rights are set.
  App Privacy ("Data Not Collected") is published. **Submitted 2026-12-25** (Mac 1.0.0), released by itself after approval. The owner tried the sound of the computer and said it works.
  My own tests never got that sound: started from a terminal, macOS counts the terminal's program as the one that asks, so the sound track ends at once. Start the program from
  Finder for such a test. The camera with a real device and Windows are untested.
- Microsoft: texts and pictures ready, nothing before 2027-01-14. No Google Play (computers only).
- The link on mes.fm/record comes from `build_desktop_apps.py` through `build_app_registry.py --apply` (page `/record`), no rebuild of the page needed.
