# shared-dna-calculator
- **MES Shared DNA Calculator** (2026-12-28, /edits d3ac4b913c56, `mes.fm/shared-dna-calculator`, teal `#0b6e8a`; short links `/dna`, `/cousin-dna`, `/centimorgans` ...). Source `tool_apps_src/shared-dna-calculator/`
  (`lib.js` = SD, pure; `data.js` = simulated ranges, **written by `gen.js`, never by hand**). Test: `node tool_apps_src/shared-dna-calculator-tests.js`. Build: `python3 build_tool_apps.py --only=shared-dna-calculator --apply`.
- A relationship is `{a steps up, b steps down, n shared ancestors 1|2}` or `{sp: twin|dc1|dc2|tq|tw1|none}`. Average share = n x (1/2)^(a+b).
- Ranges are our own simulation (20,000 families each, seeded: same file every time; about 6 minutes of processor time, run it in the background): 22 chromosomes = 3,525 cM, female 4,460 / male 2,590 cM (Kong 2002), pieces of 7 cM or more.
  Crossovers keep their distance (chi-square interference, shape 4). With independent crossovers the ranges came out wider than what people report. Changing `simulate` or `cross` means running `gen.js` again.
- cM totals count places that match on both strands once (like Ancestry / MyHeritage), so full siblings show about 2,600 cM and not 3,500.
- `SEEN` holds twelve average / low / high figures of the Shared cM Project 4.0 (Bettinger, March 2020), quoted with a link, for comparison only. Do not copy the whole table.
- Tests compare our averages (7%) and 99% ranges (15% + 5 cM) with those figures. Where some pairs do not match at all (2C1R and further) only the top is compared: people without a match do not report.
- Third cousins without a match: 6.9% here, about 10% at the companies; fourth cousins 49%.
- The page must keep saying that it is not a paternity test and not a medical test.
- Links `?r=2.2.2`, `?r=dc1`, `?cm=870`. Debug `__sd`. Icon: Gemini.
