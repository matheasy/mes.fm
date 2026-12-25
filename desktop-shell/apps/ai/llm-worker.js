/* the model runs here, away from the window, so typing and scrolling stay smooth */
import { WebWorkerMLCEngineHandler } from "/vendor/web-llm.js";
const h = new WebWorkerMLCEngineHandler();
self.onmessage = e => h.onmessage(e);
