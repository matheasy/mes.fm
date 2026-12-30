// node tool_apps_src/fav-bookmarks-tests.js
const B = require("./fav/lib.js"), assert = require("assert"); let n = 0; const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const FILE = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1700000000" LAST_MODIFIED="0" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
    <DL><p>
        <DT><A HREF="https://example.com/?a=1&amp;b=2" ADD_DATE="1700000001" ICON="data:image/png;base64,AA>A=">Tom &amp; &#39;Jerry&#39; &lt;b&gt;</A>
        <DD>A note
        <DT><H3>Maths / Physics</H3>
        <DL><p>
            <DT><A HREF="https://mes.fm/math" ADD_DATE="1700000002">Math</A>
            <DT><A HREF="javascript:alert(1)">Bookmarklet</A>
            <DT><A HREF="brave://settings">Settings</A>
        </DL><p>
        <DT><A HREF="https://mes.fm/math">Math again</A>
    </DL><p>
    <DT><A HREF="http://news.test/">News</A>
</DL><p>`;
let p = B.parse(FILE);
eq(p.items.map((x) => [x.u, x.t, x.g, x.c]), [["https://example.com/?a=1&b=2", "Tom & 'Jerry' <b>", "Bookmarks bar", 1700000001], ["https://mes.fm/math", "Math", "Bookmarks bar / Maths - Physics", 1700000002], ["http://news.test/", "News", "", 0]]);
eq([p.dup, p.left, p.items[0].n], [1, 2, "A note"]); assert(B.isFile(FILE) && !B.isFile("<html><p>hello")); n++;
// a round trip changes nothing
const s = B.clean({ items: [{ u: "https://a.test/", t: 'Q "x" <i>', g: "A / B", c: 5, m: 9, s: 1, n: "it's & fine" }, { u: "https://b.test/", g: "A", c: 6 }], del: { "https://gone.test/": 7 } }), r = B.parse(B.write(s));
eq({ items: r.items.slice().sort((a, b) => (a.u < b.u ? -1 : 1)), del: r.del }, s); assert(B.same(B.clean(r), r)); n++;
// addresses
eq(["mes.fm", "localhost:80/x", "javascript:alert(1)", "data:text/html,x", "https://x", "HTTP://A.com/b c", "", "two words", "file:///etc"].map(B.url), ["https://mes.fm/", "https://localhost:80/x", "", "", "", "http://a.com/b%20c", "", "", ""]);
// joining two devices
const base = B.clean({ items: [{ u: "https://a.test/", t: "A", c: 1 }, { u: "https://b.test/", t: "B", c: 1 }] }), one = B.clean(base), two = B.clean(base);
B.put(one, { u: "https://a.test/", t: "A one", c: 1 }, 20, "https://a.test/"); B.remove(two, ["https://b.test/", "https://a.test/"], 10); B.put(two, { u: "https://c.test/", t: "C" }, 11);
const j = B.merge(one, two), k = B.merge(two, one), names = (x) => x.items.map((y) => y.t).sort();
eq(names(j), ["A one", "C"]); eq(names(k), names(j)); eq(j.del, { "https://b.test/": 10 }); eq(B.merge(j, j), j);
B.put(j, { u: "https://b.test/", t: "B back" }, 10); eq(names(B.merge(two, j)), ["A one", "B back", "C"], "added again wins over the old deletion");
eq(B.merge({ items: [], del: { "https://x.test/": 5 } }, { items: [], del: {} }, 5 + 181 * 86400).del, {}, "old deletions are forgotten");
// changing an address, also to one that is there already
const e = B.clean({ items: [{ u: "https://a.test/", c: 1 }, { u: "https://b.test/", c: 1 }, { u: "https://c.test/", c: 1 }] }); B.put(e, { u: "https://a.test/", t: "moved" }, 50, "https://c.test/"); eq(e.items.map((x) => x.t), ["b.test", "moved"]); eq(e.del, { "https://c.test/": 50 });
// folders and what is shown
const v = [{ u: "https://z.test/", t: "Zoo", g: "X / Y", c: 1 }, { u: "https://a.test/", t: "Café", g: "X", c: 3, s: 1 }, { u: "https://m.test/", t: "M", g: "", c: 2 }], show = (o) => B.view(v, o).map((x) => x.t).join();
eq(B.folders(v), [["X", 2, 0], ["X / Y", 1, 1]]); eq([show({}), show({ g: "X" }), show({ g: "X / Y" }), show({ g: "*star" }), show({ g: "*none" }), show({ q: "cafe" }), show({ sort: "new" }), show({ sort: "name" })], ["Zoo,Café,M", "Zoo,Café", "Zoo", "Café", "M", "Café", "Café,M,Zoo", "Café,M,Zoo"]);
eq(B.clean({ items: [{ u: "javascript:1" }, null, { u: "https://a.test" }, { u: "https://a.test/" }], del: { "javascript:1": 5, "https://q.test/": "x" } }).items.length, 1); eq(B.clean(null), { items: [], del: {} });
console.log(n + " bookmark checks passed");
