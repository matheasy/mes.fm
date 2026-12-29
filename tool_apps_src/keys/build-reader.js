/* node tool_apps_src/keys/build-reader.js : makes the MES Keys offline reader (one HTML file) and puts it into mes.fm/keys/js/reader-html.js as
   window.MES_KEYS_READER. Run after changing lib.js, import.js, bip39.js or reader.*, and raise READER_V in app.js + js_v. */
const fs = require("fs"), path = require("path"), crypto = require("crypto"), d = __dirname, out = path.join(d, "../../mes.fm/keys/js");
const rd = f => fs.readFileSync(path.join(d, f), "utf8"), vn = f => fs.readFileSync(path.join(out, "vendor", f), "utf8");
const js = [vn("argon2.js"), "var MESBip39=null;", rd("lib.js"), vn("jsqr.js"), rd("import.js"), rd("reader.js")].join("\n;\n").replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
if (/\r/.test(js)) throw new Error("carriage returns would change the script's hash");
const hash = "sha256-" + crypto.createHash("sha256").update(js).digest("base64");
const html = rd("reader.html").replace("@@HASH@@", () => hash).replace("@@SCRIPT@@", () => js);
fs.writeFileSync(path.join(out, "reader-html.js"), "/* built by tool_apps_src/keys/build-reader.js */\nwindow.MES_KEYS_READER = " + JSON.stringify(html).replace(/<\//g, "<\\/").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029") + ";\n");
if (process.argv[2]) fs.writeFileSync(process.argv[2], html);
console.log("reader: " + html.length + " characters, " + hash);
