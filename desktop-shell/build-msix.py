#!/usr/bin/env python3.14
"""
build-msix.py <app> -- the Microsoft Store package (MSIX) of one app, made on a Mac from out/<app>/dist/win-unpacked.
Packed with Microsoft's open-source makemsix (github.com/microsoft/msix-packaging, built into ~/.cache/mes-msix). Identity = "msIdentity"
of app.json (Partner Center > the product > Product identity). Unsigned on purpose: the Store signs it after review.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
A = json.loads(subprocess.run(["node", str(HERE / "app-info.js"), sys.argv[1]], check=True, capture_output=True, text=True).stdout)
DIST = HERE / "out" / A["id"] / "dist"
SRC, STAGE, OUT = DIST / "win-unpacked", DIST / "msix-stage", DIST / ("%s-%s.msix" % (A["file"], A["version"]))
MAKEMSIX = Path.home() / ".cache/mes-msix/msix-packaging/.vs/bin/makemsix"
esc = lambda s: s.replace("&", "&amp;").replace('"', "&quot;").replace("<", "&lt;")
MANIFEST = """<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity Name="%(ident)s" Publisher="CN=989B49C8-5685-4AFB-BEE9-0BC8E84CCD21" Version="%(version)s.0" ProcessorArchitecture="x64"/>
  <Properties>
    <DisplayName>%(store)s</DisplayName>
    <PublisherDisplayName>Math Easy Solutions</PublisherDisplayName>
    <Logo>assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0"/>
  </Dependencies>
  <Resources>
    <Resource Language="en-us"/>
  </Resources>
  <Applications>
    <Application Id="%(key)s" Executable="app\\%(name)s.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="%(name)s" Description="%(desc)s" BackgroundColor="transparent"
        Square150x150Logo="assets\\Square150x150Logo.png" Square44x44Logo="assets\\Square44x44Logo.png">
        <uap:DefaultTile Wide310x150Logo="assets\\Wide310x150Logo.png" Square310x310Logo="assets\\Square310x310Logo.png" Square71x71Logo="assets\\SmallTile.png"/>
      </uap:VisualElements>
%(types)s    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust"/>%(caps)s
  </Capabilities>
</Package>
"""


def tile(size, out, pad):
    art = Image.open(Path(A["dir"]) / "icon.png").convert("RGBA").crop((100, 100, 924, 924))   # the art without the Mac margin
    im = Image.new("RGBA", size, (0, 0, 0, 0))
    s = int(min(size) * (1 - 2 * pad))
    a = art.resize((s, s), Image.LANCZOS)
    im.paste(a, ((size[0] - s) // 2, (size[1] - s) // 2), a)
    im.save(out)


assert SRC.exists(), "build the Windows version first (release.sh %s win)" % A["id"]
if STAGE.exists():
    shutil.rmtree(STAGE)
shutil.copytree(SRC, STAGE / "app")
(STAGE / "assets").mkdir()
for n, size, pad in [("StoreLogo", (50, 50), 0), ("Square44x44Logo", (44, 44), 0), ("Square150x150Logo", (150, 150), .14), ("Wide310x150Logo", (310, 150), .14), ("Square310x310Logo", (310, 310), .14), ("SmallTile", (71, 71), .1)]:
    tile(size, STAGE / "assets" / (n + ".png"), pad)
caps = '\n    <DeviceCapability Name="microphone"/>\n    <DeviceCapability Name="webcam"/>' if A.get("media") else ""
(STAGE / "AppxManifest.xml").write_text(MANIFEST % dict(ident=A["msIdentity"], version=A["version"], name=esc(A["name"]), store=esc(A.get("msName", A["name"])), key=A["key"], desc=esc(A["desc"]), types="      <Extensions>\n%s\n      </Extensions>\n" % A["msixTypes"] if A["msixTypes"] else "", caps=caps), encoding="utf-8")
OUT.unlink(missing_ok=True)
subprocess.run([str(MAKEMSIX), "pack", "-d", str(STAGE), "-p", str(OUT)], check=True, stdout=subprocess.DEVNULL)
shutil.rmtree(STAGE)
print("written", OUT, OUT.stat().st_size // (1024 * 1024), "MB")
