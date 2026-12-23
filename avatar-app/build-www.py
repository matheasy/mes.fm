#!/usr/bin/env python3
"""
build-www.py -- assemble avatar-app/www/ (MES Avatar, fm.mes.avatar) from the live page mes.fm/avatar/index.html + js/avatar.js and
main_js/avatar-kit.js. Keeps the tool block <div class="tu av" id="av">, the page's inline CSS and the scripts. Web-only parts (site
header, AdSense, sidebar, comments, track.js, the text under the maker, cloud accounts, Hive, web speech) are left out: no ads, no
tracking, no server, everything works offline.

window.MESAvatarApp (below) is what the page asks for in the app: save / send a file, share a link, speak one sentence, the About text.
All of it goes to the AvatarNative plugin (ios/App/App/AvatarNativePlugin.swift, android/.../AvatarNativePlugin.java).
Run with python3, then `npx cap sync`.
"""
import json
import re
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SITE = REPO / "mes.fm"
SRC = SITE / "avatar"
WWW = APP / "www"
EXT = "https://mes.fm"
IOS_ID = "6851374973"   # App Store Connect app id: fill in once the store record exists

APP_CSS = """
*,*:before,*:after{box-sizing:border-box;}
html,body{margin:0;padding:0;height:100%;overflow:hidden;overscroll-behavior:none;}
html,body,button,a,input,label{touch-action:manipulation;}
body{background:#efe7ff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;}
body.dark-mode{background:#221d2e;}
#av{position:fixed;inset:0;margin:0;padding:0;max-width:none;}
#av .av-app.mes-pfill{border-radius:0;padding:calc(env(safe-area-inset-top) + 6px) calc(env(safe-area-inset-right) + 8px) calc(env(safe-area-inset-bottom) + 4px) calc(env(safe-area-inset-left) + 8px) !important;}
#av .av-app.mes-pside .av-stage{height:var(--mes-sh,100%);}
#av .av-ov{padding:calc(env(safe-area-inset-top) + 8px) calc(env(safe-area-inset-right) + 8px) calc(env(safe-area-inset-bottom) + 8px) calc(env(safe-area-inset-left) + 8px) !important;}
#av .mes-pbtns,#av .mes-pbtn,#av .mes-hgrip,#av .av-help{display:none !important;}
#av input,#av textarea{font-size:16px;}
"""

ABOUT = ("<p>Make people, dress them up and give them a home. Everything works without internet.</p>"
         "<p><b>For parents:</b> no ads, no accounts, no chat, no tracking and nothing to buy. The people, the village and the friends' "
         "avatars stay on this device. A picture used to start an avatar is only looked at on the device and is never stored or sent. "
         "Sharing gives out a code with the look and a made-up nickname, nothing else.</p>"
         "<p><a href='%(e)s/avatar' target='_blank' rel='noopener'>On the web</a> &middot; <a href='%(e)s/privacy-policy#avatar-app' target='_blank' rel='noopener'>Privacy policy</a> &middot; "
         "<a href='%(e)s/contact' target='_blank' rel='noopener'>Contact</a> &middot; <a href='%(e)s/mobile-apps' target='_blank' rel='noopener'>More MES apps</a></p>"
         "<p class='av-sub'>Version %(v)s &middot; Math Easy Solutions, mes.fm</p>")

BOOT = """
(function(){var m=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)");function t(){document.body.classList.toggle("dark-mode",!!(m&&m.matches));}t();if(m&&m.addEventListener)m.addEventListener("change",t);})();
(function(){
  var C=window.Capacitor,P=C&&(C.Plugins&&C.Plugins.AvatarNative||C.registerPlugin&&C.registerPlugin("AvatarNative"))||null,ios=!!C&&C.getPlatform&&C.getPlatform()==="ios",android=!!C&&C.getPlatform&&C.getPlatform()==="android";
  function b64(u8){var s="",i;for(i=0;i<u8.length;i+=32768)s+=String.fromCharCode.apply(null,u8.subarray(i,i+32768));return btoa(s);}
  function put(blob,name,mode){
    if(!P)return Promise.reject(new Error("Only in the app."));
    return P.saveBegin({name:name}).then(function(){return blob.arrayBuffer();}).then(function(ab){
      var u=new Uint8Array(ab),n=786432,i=0;function next(){if(i>=u.length)return;var c=u.subarray(i,i+n);i+=n;return P.saveChunk({data:b64(c)}).then(next);}return next();
    }).then(function(){return P.saveEnd({mode:mode,mime:/png$/.test(name)?"image/png":"application/octet-stream",folder:"MES Avatar"});}).then(function(r){return mode==="share"?"":r&&r.msg;});
  }
  window.MESAvatarApp={
    save:function(b,n){return put(b,n,/\\.png$/.test(n)?"save":ios?"files":"share");},
    send:function(b,n){return put(b,n,"share").catch(function(){});},
    share:function(t){if(P)P.shareText({text:t});},
    speak:function(){return P?P.speak().then(function(r){return r&&r.text;}):Promise.reject(new Error("Only in the app."));},
    speakNote:android?"The words are read on this phone. When you speak, your phone's own speech app writes the words down.":"Your voice and the words stay on this device.",
    about:%s
  };
  /* Android's Back button (MainActivity asks this first) */
  window.MESBack=function(){return !!(window.MESAvatarPage&&MESAvatarPage.back());};
})();
"""


def patch(s, pairs, what):
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:80])
        s = s.replace(old, new)
    return s


def extract(html):
    css = "\n".join(x for x in re.findall(r"<style[^>]*>(.*?)</style>", html, flags=re.S) if "#av" in x or ".tu" in x)
    a = html.index('<div class="tu av" id="av"')
    b = html.index('<div class="tu-seo">', a) if '<div class="tu-seo">' in html[a:] else html.index("av-help", a)
    b = html.rfind("<div", a, b + 5)
    tool = html[a:b]
    tool += "</div>" * (len(re.findall(r"<div\b", tool)) - len(re.findall(r"</div>", tool)))
    return css, re.sub(r"<script\b.*?</script>", "", tool, flags=re.S).replace("/avatar/img/", "img/")


def main():
    if WWW.exists():
        shutil.rmtree(WWW)
    (WWW / "js").mkdir(parents=True); (WWW / "img/c").mkdir(parents=True)
    css, tool = extract((SRC / "index.html").read_text(encoding="utf-8"))
    ver = re.search(r'versionName\s+"([^"]+)', (APP / "android/app/build.gradle").read_text()).group(1)
    boot = BOOT % json.dumps(ABOUT % dict(e=EXT, v=ver))
    (WWW / "index.html").write_text("""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>MES Avatar</title>
<style>%s</style>
<style>%s</style>
</head>
<body>
%s
<script>%s</script>
<script src="js/panel-view.js"></script>
<script src="js/avatar-kit.js"></script>
<script src="js/avatar.js"></script>
</body>
</html>
""" % (css, APP_CSS, tool, boot), encoding="utf-8")
    js = patch((SRC / "js/avatar.js").read_text(encoding="utf-8"), [('IMG = "/avatar/img/"', 'IMG = "img/"')], "avatar.js")
    (WWW / "js/avatar.js").write_text(js, encoding="utf-8")
    for f in ("avatar-kit.js", "panel-view.js"):
        shutil.copy(SITE / "main_js" / f, WWW / "js" / f)
    for f in (SRC / "img/c").glob("*.webp"):
        shutil.copy(f, WWW / "img/c" / f.name)
    out = (WWW / "index.html").read_text(encoding="utf-8")
    bad = [p for p in ("googletagmanager", "adsbygoogle.js", "fastcomments", 'src="/', 'href="/') if p in out]
    print("  index.html %d bytes, avatar.js %d bytes%s" % (len(out), len(js), "  <-- CHECK: " + ", ".join(bad) if bad else ""))
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "avatar", IOS_ID, "fm.mes.avatar", "index.html")
    print("done ->", WWW)


if __name__ == "__main__":
    main()
