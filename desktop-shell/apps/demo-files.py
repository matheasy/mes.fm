"""Made-up documents for the store pictures (needs python-docx and openpyxl): python demo-files.py, writes apps/<app>/store/demo/"""
from pathlib import Path
from docx import Document
from docx.shared import Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from openpyxl import Workbook
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.table import Table, TableStyleInfo
H = Path(__file__).resolve().parent
def head(d, title, sub, col):
    p = d.add_heading(title, 0); p.runs[0].font.color.rgb = RGBColor.from_string(col)
    q = d.add_paragraph(sub); q.runs[0].italic = True; q.runs[0].font.color.rgb = RGBColor(0x66, 0x6F, 0x7C)
def table(d, rows, style="Light Grid Accent 1"):
    t = d.add_table(len(rows), len(rows[0])); t.style = style
    for i, r in enumerate(rows):
        for j, v in enumerate(r): t.cell(i, j).text = v
D = H / "docx" / "store" / "demo"
d = Document(); d.styles["Normal"].font.name = "Calibri"; d.styles["Normal"].font.size = Pt(11.5)
head(d, "A Weekend in the Mountains", "Trip plan for six people, 12 to 14 June", "1F4E9E")
d.add_heading("Before we leave", 1)
for x in ["Book the cabin and the two canoes", "Check the weather on Thursday evening", "Pack layers: nights are cold even in June"]: d.add_paragraph(x, style="List Bullet")
d.add_heading("Day by day", 1)
table(d, [["Day", "Plan", "Who cooks"], ["Friday", "Drive up, walk to the lake", "Nora and Sam"], ["Saturday", "Ridge trail, 11 km, then a swim", "Leo"], ["Sunday", "Canoes in the morning, home by six", "Everyone"]])
d.add_heading("The ridge trail", 1)
p = d.add_paragraph("The path climbs gently for the first hour, then follows the ridge with the lake on the left. "); r = p.add_run("Turn back at the red marker if clouds come in from the west."); r.bold = True
d.add_paragraph("There is one spring on the way, at kilometre four. Fill every bottle there. The last stretch goes through old pine forest and ends at the parking place behind the cabin.")
d.add_heading("What it costs", 1); d.add_paragraph("Cabin 420, canoes 90, food about 180. That makes 115 for each of us.")
d.save(D / "Trip plan.docx")
d = Document(); head(d, "Lesson 4: Forces", "Physics, grade 10", "0B7A75")
for h, t in [("What a force is", "A force is a push or a pull. It has a size and a direction, so we draw it as an arrow."), ("Newton's second law", "The acceleration of an object grows with the force on it and shrinks with its mass."), ("Try it", "Push an empty cart and a full cart with the same strength. Which one speeds up more?")]:
    d.add_heading(h, 1); d.add_paragraph(t)
table(d, [["Force", "Mass", "Acceleration"], ["10 N", "2 kg", "5 m/s²"], ["10 N", "5 kg", "2 m/s²"], ["30 N", "5 kg", "6 m/s²"]], "Light List Accent 5")
d.add_paragraph(); q = d.add_paragraph("For next time: read pages 41 to 46 and solve problems 3, 5 and 8."); q.runs[0].bold = True
d.save(D / "Lesson 4.docx")
X = H / "sheets" / "store" / "demo"
w = Workbook(); s = w.active; s.title = "Budget"
rows = [["Month", "Income", "Rent", "Food", "Travel", "Saved"]]
for m, i, f, t in zip("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), [3200, 3200, 3350, 3350, 3350, 3500, 3500, 3500, 3600, 3600, 3600, 4100], [520, 480, 510, 495, 530, 560, 610, 590, 540, 500, 515, 690], [120, 90, 140, 210, 160, 480, 720, 350, 130, 150, 110, 260]): rows.append([m, i, 1150, f, t, None])
for r in rows: s.append(r)
for r in range(2, 14): s.cell(r, 6).value = "=B%d-C%d-D%d-E%d" % (r, r, r, r)
s.append(["Year"] + ["=SUM(%s2:%s13)" % (c, c) for c in "BCDEF"])
for c in s[1]: c.font = Font(bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor="1E7B4A"); c.alignment = Alignment(horizontal="center")
for c in s[14]: c.font = Font(bold=True); c.fill = PatternFill("solid", fgColor="DDF1E4")
for row in s["B2:F14"]:
    for c in row: c.number_format = "#,##0"
s.freeze_panes = "B2"
for c, n in zip("ABCDEF", [11, 12, 12, 12, 12, 12]): s.column_dimensions[c].width = n
ch = BarChart(); ch.title = "Saved each month"; ch.add_data(Reference(s, min_col=6, min_row=1, max_row=13), titles_from_data=True); ch.set_categories(Reference(s, min_col=1, min_row=2, max_row=13)); ch.height, ch.width = 8, 15; s.add_chart(ch, "H2")
l = LineChart(); l.title = "Food and travel"; l.add_data(Reference(s, min_col=4, max_col=5, min_row=1, max_row=13), titles_from_data=True); l.set_categories(Reference(s, min_col=1, min_row=2, max_row=13)); l.height, l.width = 8, 15; s.add_chart(l, "H19")
w.save(X / "Budget 2027.xlsx")
w = Workbook(); s = w.active; s.title = "Orders"; s.append(["Order", "Product", "City", "Pieces", "Price", "Total", "Status"])
P = [("Oak shelf", 84), ("Desk lamp", 39), ("Wool rug", 129), ("Clay mug", 12), ("Wall clock", 45)]; C = ["Calgary", "Toronto", "Halifax", "Victoria", "Montreal"]
for i in range(40): a = P[(i * 7) % 5]; s.append([1001 + i, a[0], C[(i * 3) % 5], 1 + (i * 5) % 9, a[1], "=D%d*E%d" % (i + 2, i + 2), ["Sent", "Packed", "New"][(i * 2) % 3]])
t = Table(displayName="Orders", ref="A1:G41"); t.tableStyleInfo = TableStyleInfo(name="TableStyleMedium7", showRowStripes=True); s.add_table(t)
for c, n in zip("ABCDEFG", [10, 18, 14, 10, 10, 12, 12]): s.column_dimensions[c].width = n
s.freeze_panes = "A2"; w.save(X / "Orders.xlsx")
T = H / "text" / "store" / "demo"
(T / "Garden plan.md").write_text("""# Garden plan

A small bed by the south wall, about **2 by 4 metres**.

## What goes where

| Row | Plant | Sow | Pick |
|---|---|---|---|
| 1 | Peas | March | June |
| 2 | Carrots | April | August |
| 3 | Tomatoes | May (indoors) | September |

## To do

- [x] Turn the soil
- [x] Order the seeds
- [ ] Build the frame for the peas
- [ ] Mulch the path

> Water in the morning, not in the evening: fewer snails.

## Notes

The *north corner* stays in the shade until noon, so lettuce does best there. Leave one square empty for herbs:

1. Basil next to the tomatoes
2. Dill between the carrots
3. Mint in a pot, or it takes over
""", encoding="utf-8")
(T / "planets.py").write_text('''"""Prints how long a year lasts on each planet."""
from dataclasses import dataclass
from math import pi, sqrt

G = 6.674e-11          # gravitational constant
SUN = 1.989e30         # mass of the sun in kg
AU = 1.496e11          # metres


@dataclass
class Planet:
    name: str
    distance: float    # from the sun, in AU

    @property
    def year(self) -> float:
        """Kepler's third law, in days"""
        a = self.distance * AU
        return 2 * pi * sqrt(a ** 3 / (G * SUN)) / 86400


PLANETS = [
    Planet("Mercury", 0.387),
    Planet("Venus", 0.723),
    Planet("Earth", 1.0),
    Planet("Mars", 1.524),
    Planet("Jupiter", 5.203),
    Planet("Saturn", 9.537),
]

if __name__ == "__main__":
    for p in PLANETS:
        print(f"{p.name:<10}{p.year:>10.1f} days")
''', encoding="utf-8")
(T / "birds.csv").write_text("Bird,Seen on,Place,Count,Note\n" + "\n".join("%s,2027-0%d-%02d,%s,%d,%s" % (b, 3 + i % 4, 2 + (i * 5) % 26, ["Lake", "Forest edge", "Garden", "Marsh"][i % 4], 1 + (i * 7) % 12, n) for i, (b, n) in enumerate([("Osprey", "carrying a fish"), ("Robin", "on the fence"), ("Heron", "standing still"), ("Kingfisher", "two dives"), ("Goldfinch", "at the feeder"), ("Loon", "calling at night"), ("Barn owl", "at dusk"), ("Chickadee", "very curious"), ("Eagle", "high up"), ("Swallow", "building a nest"), ("Crane", "a pair"), ("Wren", "singing"), ("Magpie", "with a ring"), ("Teal", "with chicks"), ("Raven", "on the roof")])) + "\n", encoding="utf-8")
