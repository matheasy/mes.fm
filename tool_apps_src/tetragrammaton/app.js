/* Tetragrammaton (mes.fm/tetragrammaton): the "try it" box swaps the name in a few KJV verses with MESBible.nameText (the same rules as the reader). */
(function () {
  "use strict";
  var B = window.MESBible, root = document.getElementById("tg"); if (!B || !root) return;
  var KEY = "mes-bible:v1", S = {};
  try { S = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
  var VERSES = [
    ["Psalm 23:1", "The LORD [is] my shepherd; I shall not want."],
    ["Exodus 3:15", "And God said moreover unto Moses, Thus shalt thou say unto the children of Israel, The LORD God of your fathers, the God of Abraham, the God of Isaac, and the God of Jacob, hath sent me unto you: this [is] my name for ever, and this [is] my memorial unto all generations."],
    ["Psalm 83:18", "That [men] may know that thou, whose name alone [is] JEHOVAH, [art] the most high over all the earth."],
    ["Psalm 110:1", "The LORD said unto my Lord, Sit thou at my right hand, until I make thine enemies thy footstool."],
    ["Matthew 1:21", "And she shall bring forth a son, and thou shalt call his name JESUS: for he shall save his people from their sins."],
    ["John 8:58", "Jesus said unto them, Verily, verily, I say unto you, Before Abraham was, I am."]
  ];
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var g = document.getElementById("tg-g"), j = document.getElementById("tg-j");
  g.innerHTML = B.GOD_OPTS.map(function (o) { return '<option value="' + o.id + '">' + esc(o.n) + "</option>"; }).join("");
  j.innerHTML = B.JESUS_OPTS.map(function (o) { return '<option value="' + o.id + '">' + esc(o.n) + "</option>"; }).join("");
  g.value = S.gname || "yhwh"; j.value = S.jname || "";
  function piece(p) {
    var on = p.k === "god" ? !!g.value : !!j.value, s = p.s, heb = /[\u0590-\u05ff]/.test(s);
    var t = p.k === "god" && (!g.value || g.value === "lord") && /^[A-Z]{3,}$/.test(s) ? esc(s[0]) + "<small>" + esc(s.slice(1)) + "</small>" : esc(s);
    return '<span class="tg-nm' + (on ? " is-on" : "") + (p.k === "jesus" ? " tg-nm--j" : "") + '"' + (heb ? ' lang="he" dir="rtl"' : "") + ' title="KJV prints: ' + esc(p.w) + '">' + t + "</span>";
  }
  function draw() {
    document.getElementById("tg-verses").innerHTML = VERSES.map(function (v) {
      var h = B.nameParts(v[1], "kjv", g.value, j.value).map(function (p) { return p.k ? piece(p) : esc(p.s).replace(/\[([^\]]*)\]/g, "<i>$1</i>"); }).join("");
      return '<p class="tg-v"><b>' + esc(v[0]) + "</b> " + h + "</p>";
    }).join("");
    var q = []; if (g.value) q.push("name=" + g.value); if (j.value) q.push("jname=" + j.value);
    document.getElementById("tg-open").href = "/bible" + (q.length ? "?" + q.join("&") : "");
  }
  function save() { try { var cur = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; cur.gname = g.value; cur.jname = j.value; localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) {} }
  g.addEventListener("change", function () { save(); draw(); });
  j.addEventListener("change", function () { save(); draw(); });
  draw();
})();
