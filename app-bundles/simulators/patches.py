"""What the simulators need changed inside the app (everything else is the web page as it is)."""
OUT = 'window.open("https://www.youtube.com/watch?v=" + %s, "_blank", "noopener"); return; '
PATCH = {
    # a video of someone else plays in YouTube, not inside the app
    "luders-bands": {"js": [('yt.addEventListener("click", function () { var f', 'yt.addEventListener("click", function () { ' + OUT % 'yt.getAttribute("data-id")' + "var f")]},
    "ductile-fracture-simulator": {"js": [('f = document.createElement("iframe"); f.src', 'f = document.createElement("iframe"); ' + OUT % "id" + "f.src")]},
    # the hand tracker is a separate 20 MB download and needs the camera: it stays on the web page
    "hand-anatomy": {
        "css": "#ha .ha-checks:has(#ha-cam-btn){display:none}",
        "html": [("<dt>Does the webcam option send my video anywhere?</dt>", ""), ("<dd>No. The hand tracker runs on your own computer inside the browser. Only the program files are downloaded the first time.</dd>", ""),
                 (" and the webcam picture never leaves your computer.", ""), ("nothing is uploaded,", "nothing is uploaded."), (" With your webcam you can make the model copy your own hand (it runs in your browser; no video leaves your computer).", ""),
                 ("""The webcam option uses Google's free MediaPipe hand tracker (about 8 MB, downloaded the first time you press the button). It finds 21 points on your hand in each video frame and the page turns them into joint angles. The video stays on your device.""",
                  'On <a href="https://mes.fm/hand-anatomy">mes.fm/hand-anatomy</a> the model can also copy your own hand through the camera.')]},
    # the parts about browsers and backups of the website
    # and without the live ML-KEM / ML-DSA demo: real encryption code would need another export statement in the stores
    "quantum-cryptography": {
        "html": [('<button type="button" role="tab" data-t="pqc">Try post-quantum crypto</button>', ""), ("running in your browser", "running in this app"), ('<button type="button" role="tab" data-t="backup">Your MES backups</button>', ""), ('<a class="cg-tablink" href="/quantum-safe-check">Check a website ›</a>', "")],
        "css": '#qc .tu-card:has(#qc-mybr){display:none}',
        "js": [('var NOBLE = "https://cdn.jsdelivr.net/npm/@noble/post-quantum@0.7.1/"', 'var NOBLE = ""'), ('imp(NOBLE + name + ".js/+esm").catch(function () { return imp("https://esm.sh/@noble/post-quantum@0.7.1/" + name + ".js"); })', 'Promise.reject()')]},
    "metric-tensor": {"js": [("Starting the algebra engine (first use downloads ~10 MB)…", "Starting the algebra engine (some seconds the first time)…")]},
}
