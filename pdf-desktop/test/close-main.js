/* the app with its question boxes answered by the test (close-test.js): MES_PDF_ANSWER = button number */
"use strict";
const { dialog } = require("electron"), fs = require("fs");
dialog.showMessageBox = async (w, o) => { fs.appendFileSync(process.env.MES_PDF_LOG, (o || w).message + "\n"); return { response: +process.env.MES_PDF_ANSWER }; };
require("../src/main.js");
