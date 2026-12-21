#!/usr/bin/env python3.14
"""
build-msix.py -- the Microsoft Store package (MSIX) of MES Gallery, made on a Mac.

electron-builder's "appx" target only runs on Windows, so this script packs it with Microsoft's own open-source
`makemsix` (github.com/microsoft/msix-packaging, built from source into ~/.cache/mes-msix; see MAKEMSIX below).
Input = dist/win-unpacked (from `npm run dist:win`). It writes an AppxManifest.xml for a full-trust desktop app with
the Store identity of the reserved product (Partner Center > MES Gallery > Product identity: reserve the name first, then check IDENTITY below), the tile images
(from build/icon.png, Pillow) and packs dist/MES-Gallery-<version>.msix. The package is unsigned on purpose: the
Store signs it after review (an unsigned MSIX can't be installed by double-click; it is only for uploading).

Usage: python3.14 build-msix.py  (needs `npm run dist:win` first). Bump VERSION with package.json: the Store needs
x.y.z.0 and a higher number for every upload.
"""
import json
import shutil
import subprocess
from pathlib import Path
from PIL import Image

APP = Path(__file__).resolve().parent
DIST = APP / "dist"
SRC = DIST / "win-unpacked"
STAGE = DIST / "msix-stage"
VERSION = json.loads((APP / "package.json").read_text())["version"] + ".0"
OUT = DIST / ("MES-Gallery-%s.msix" % VERSION[:-2])
MAKEMSIX = Path.home() / ".cache/mes-msix/msix-packaging/.vs/bin/makemsix"

IDENTITY = dict(name="MathEasySolutions.MESGallery", publisher="CN=989B49C8-5685-4AFB-BEE9-0BC8E84CCD21",
                display="MES Gallery", publisher_display="Math Easy Solutions",
                desc="Opens your photos and videos, finds them in plain words, plays videos at any speed. Nothing is uploaded.")

MANIFEST = """<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:uap5="http://schemas.microsoft.com/appx/manifest/uap/windows10/5"
  xmlns:desktop="http://schemas.microsoft.com/appx/manifest/desktop/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap uap5 desktop rescap">
  <Identity Name="%(name)s" Publisher="%(publisher)s" Version="%(version)s" ProcessorArchitecture="x64"/>
  <Properties>
    <DisplayName>%(display)s</DisplayName>
    <PublisherDisplayName>%(publisher_display)s</PublisherDisplayName>
    <Logo>assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0"/>
  </Dependencies>
  <Resources>
    <Resource Language="en-us"/>
  </Resources>
  <Applications>
    <Application Id="MESGallery" Executable="app\\MES Gallery.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="%(display)s" Description="%(desc)s" BackgroundColor="transparent"
        Square150x150Logo="assets\\Square150x150Logo.png" Square44x44Logo="assets\\Square44x44Logo.png">
        <uap:DefaultTile Wide310x150Logo="assets\\Wide310x150Logo.png" Square310x310Logo="assets\\Square310x310Logo.png" Square71x71Logo="assets\\SmallTile.png"/>
      </uap:VisualElements>
      <Extensions>
        <uap:Extension Category="windows.fileTypeAssociation">
          <uap:FileTypeAssociation Name="mesgalleryvideo"><uap:DisplayName>Video</uap:DisplayName><uap:SupportedFileTypes>%(videos)s</uap:SupportedFileTypes></uap:FileTypeAssociation>
        </uap:Extension>
        <uap:Extension Category="windows.fileTypeAssociation">
          <uap:FileTypeAssociation Name="mesgallerypicture"><uap:DisplayName>Picture</uap:DisplayName><uap:SupportedFileTypes>%(images)s</uap:SupportedFileTypes></uap:FileTypeAssociation>
        </uap:Extension>
      </Extensions>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust"/>
  </Capabilities>
</Package>
"""


def types(i):
    """the same endings the installer registers (package.json, build.win.fileAssociations)"""
    ext = json.loads((APP / "package.json").read_text())["build"]["win"]["fileAssociations"][i]["ext"]
    return "".join("<uap:FileType>.%s</uap:FileType>" % e for e in ext)


def tile(size, out, pad=0.12):
    icon = Image.open(APP / "build" / "icon.png").convert("RGBA")
    # build/icon.png has the macOS margin (824 of 1024): use the art itself
    art = icon.crop((100, 100, 924, 924))
    w, h = size
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    s = int(min(w, h) * (1 - 2 * pad))
    a = art.resize((s, s), Image.LANCZOS)
    im.paste(a, ((w - s) // 2, (h - s) // 2), a)
    im.save(out)


def main():
    assert SRC.exists(), "run `npm run dist:win` first (dist/win-unpacked missing)"
    assert MAKEMSIX.exists(), "build makemsix first (see the docstring)"
    if STAGE.exists():
        shutil.rmtree(STAGE)
    shutil.copytree(SRC, STAGE / "app")
    (STAGE / "assets").mkdir()
    for name, size, pad in [("StoreLogo", (50, 50), 0), ("Square44x44Logo", (44, 44), 0), ("Square150x150Logo", (150, 150), 0.14),
                            ("Wide310x150Logo", (310, 150), 0.14), ("Square310x310Logo", (310, 310), 0.14), ("SmallTile", (71, 71), 0.1)]:
        tile(size, STAGE / "assets" / (name + ".png"), pad)
    (STAGE / "AppxManifest.xml").write_text(MANIFEST % dict(IDENTITY, version=VERSION, videos=types(0), images=types(1)), encoding="utf-8")
    if OUT.exists():
        OUT.unlink()
    subprocess.run([str(MAKEMSIX), "pack", "-d", str(STAGE), "-p", str(OUT)], check=True)
    print("written", OUT, OUT.stat().st_size // (1024 * 1024), "MB")


if __name__ == "__main__":
    main()
