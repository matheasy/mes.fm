/* node apps/simulators/test.js : the real MES Simulators app in a hidden window */
require("../../test/bundle-test.js")("simulators", ["orbit-simulator", "metric-tensor", "standing-wave-simulator", "gyroscope-simulator"]);
