"""What the games need changed inside the app (everything else is the web page as it is).
   The app is played offline: playing with people online, Hive and the leaderboards stay on the website.
   MGS("...") = the small sounds of tool-extra.js, for the games whose page has none."""
ONLINE = "%s [data-t=online],%s [data-t=lb],#%s-hsave,#%s-hpost,#%s-obar,#%s-p-online,#%s-p-lb,#%s-share{display:none!important}"


def off(p):
    return ONLINE.replace("%s [", "#main-content [", 2) % ((p,) * 6)


WINS = [('msg = w.p < 0 ? "Draw." : %s.playerName(cfg, w.p) + " wins!";', 'msg = w.p < 0 ? "Draw." : %s.playerName(cfg, w.p) + " wins!"; window.MGS(w.p < 0 ? "draw" : "win");'),
        ('msg = res === "w" ? "You win! 🎉"', 'window.MGS(res === "w" ? "win" : res === "d" ? "draw" : "lose"); msg = res === "w" ? "You win! 🎉"')]


def wins(n):
    return [(a.replace("%s", n), b.replace("%s", n)) for a, b in WINS]


PATCH = {
    "chess": {
        "css": off("ch") + "#ch-pgo,#ch-arena,#ch-link{display:none!important}",
        "skip": "splinterlands|img/fantasy3d/",
        # the Splinterlands pieces are another company's characters: allowed on the website, not taken into the app
        "html": [('<option value="splinterlands">Splinterlands</option>', "")],
        "js": [(', { id: "splinterlands", name: "Splinterlands" }, { id: "splinterlands3d", name: "Splinterlands 3D" }', ""), (', { id: "splinterlands", name: "Splinterlands arena" }', "")]},
    "connect-four": {
        "css": off("c4") + "#c4-link{display:none!important}",
        "html": [("Connect Four", "Four in a Row")],
        "js": [("Connect Four", "Four in a Row"), ("function commit(m) {\n\t\tC.apply(st, m);", 'function commit(m) {\n\t\twindow.MGS("disc");\n\t\tC.apply(st, m);')] + wins("C")},
    "tic-tac-toe": {
        "css": off("tt") + "#tt-link{display:none!important}",
        "js": [("function commit(m) {\n\t\tT.apply(st, m);", 'function commit(m) {\n\t\twindow.MGS("move");\n\t\tT.apply(st, m);')] + wins("T")},
    "backgammon": {
        "js": [("\tfunction luck(", '\tfunction luck(q, a, b) { window.MGS("dice"); luck0(q, a, b); }\n\tfunction luck0('), ("var r = BG.applyStep(G.b, 0, st);", 'window.MGS("move"); var r = BG.applyStep(G.b, 0, st);'),
               ("view = BG.applyStep(view, 1, seq[i]).b; i++;", 'view = BG.applyStep(view, 1, seq[i]).b; i++; window.MGS("move");')]},
    "billiards": {"css": off("bl") + ".bl-fam,#bl-mus,#bl-muspanel,#bl-ong{display:none!important}",
                  # pool and snooker are two games here: each keeps its own unfinished game
                  "js": [('var KEY = "mes-billiards:v1";', 'var KEY = "mes-billiards:v1" + (/snooker/.test(location.pathname) ? ":s" : "");')]},
    "solitaire": {
        "css": off("sl") + "#sl-hivego,#sl-off{display:none!important}",
        "js": [("function apply(m, userStart) {\n\t\tif (!G.move(m[0], m[1], m[2])) return false;", 'function apply(m, userStart) {\n\t\tif (!G.move(m[0], m[1], m[2])) return false;\n\t\twindow.MGS("card");'),
               ("function win() {\n", 'function win() {\n\t\twindow.MGS("win");\n'), ('if (!("serviceWorker" in navigator) || MOCK)', "if (true)")]},
    "minesweeper": {
        "css": off("ms") + "[data-a=hive]{display:none!important}",
        "js": [("if (!changed) return;\n\t\tchanged.forEach(paint);", 'if (!changed) return;\n\t\tif (!G.over) window.MGS("open");\n\t\tchanged.forEach(paint);'), ("G.flag(i, ms()); paint(i); updateLeft();", 'G.flag(i, ms()); paint(i); updateLeft(); window.MGS("flag");'),
               ("\tfunction end() {\n\t\tstopTimer();", '\tfunction end() {\n\t\twindow.MGS(G.won ? "win" : "boom");\n\t\tstopTimer();')]},
    "hover-racer": {"css": "#hr-hlb,#hr-md [data-v=attack]{display:none!important}"},
    "droplet": {},
    "flight-simulator": {"css": "#cs-netbtn,#cs-nopen,#cs-link,label:has([data-show=chat]),.cs-gcard:has(#cs-nopen),.cs-row:has(#cs-nopen),.cs-row:has(#cs-nopen)+.tu-note,.cs-ch:has(#cs-nlabel){display:none!important}"},
}
# quick picks for real lotteries (other companies' names, real gambling) stay on the website
PATCH["dice-roller"] = {"css": "#main-content .tu-card:has(#rn-lotto),#rn-num-link{display:none!important}",
                        "js": [("\t\tvar res = R.rollDice(rng, p);\n", '\t\tvar res = R.rollDice(rng, p); window.MGS("dice");\n'), ("\t\tvar f = R.flips(rng, n),", '\t\twindow.MGS("chip");\n\t\tvar f = R.flips(rng, n),')]}
PATCH["spider-solitaire"] = {k: v for k, v in PATCH["solitaire"].items() if k == "css"}
PATCH["snooker"] = {k: v for k, v in PATCH["billiards"].items() if k != "js"}   # the same script, already changed for billiards
VENDOR = [dict(url="https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/", to="/vendor/rapier/", dir="rapier", files=["rapier.es.js"])]


def EXTRA(b):
    """the ground pictures of the flight simulator lie in the folder of its sister page"""
    for n in ("grass", "moon", "mars", "ceres"):
        b.add("/car-sandbox/img/tex-%s.jpg" % n)


# no gambling in the app, real or simulated (Apple takes that only from organizations): no links to /poker, and backgammon counts points, not "money"
NO_POKER = (' &middot; <a href="/poker">Poker</a>', "")
for _s in ("solitaire", "spider-solitaire", "tic-tac-toe", "billiards", "minesweeper", "connect-four"):
    PATCH[_s] = dict(PATCH[_s], html=PATCH[_s].get("html", []) + [NO_POKER])
PATCH["backgammon"] = dict(PATCH["backgammon"], html=[("Money game (keep", "Points game (keep"), ("(money games:", "(points games:"), ("money games or", "points games or")],
                           js=PATCH["backgammon"]["js"] + [('"Money game ', '"Points game '), ("(money game, no gammons)", "(points game, no gammons)")])
