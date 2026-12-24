/* node apps/calculators/test.js : the real MES Calculators app in a hidden window */
require("../../test/bundle-test.js")("calculators", ["mortgagecalculator", "cas-calculator", "percentagecalculator", "2d-graphing-calculator"]);
