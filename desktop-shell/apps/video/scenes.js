/* the demo film of video-app/store/demo (make.sh <folder> writes its clips to store/demo first): all of it, a title being edited, a clip with its properties, the free music search is left out (needs the internet) */
const fs = require("fs"), path = require("path"), src = fs.readFileSync(path.join(__dirname, "../../../video-app/store/demo/project.js"), "utf8"), files = ["Lake sunrise.mp4", "Autumn road.mp4", "Beach at sunset.mp4", "Camping under the stars.mp4", "Acoustic morning.wav"];
const film = async (D, js) => { await D.until("window.MESVideoEditor && MESVideoEditor.bin.length>=1 && MESVideoEditor.bin.every(m=>m.state!=='working')", "the clips", 30000); await D.ev(src + ";await demoProject();" + js + ";return 1"); };
module.exports = [
	{ files, dark: true, run: D => film(D, "await demoAt(3)") },
	{ files, dark: true, run: D => film(D, "await demoAt(9,'Day 2');document.querySelector('#vd-rail [data-cat=titles]').click()") },
	{ files, dark: true, run: D => film(D, "await demoAt(19,'Camping');document.querySelector('#vd-rail [data-cat=vfx]').click()") }
];
