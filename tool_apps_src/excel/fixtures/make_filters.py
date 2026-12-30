"""Makes filters.xlsx: a table with dates, texts and numbers, a sheet without a table, a long sheet (no saved filter, all at the top).
~/.cache/mes-office-venv/bin/python make_filters.py"""
import datetime, os
from openpyxl import Workbook
from openpyxl.worksheet.table import Table, TableStyleInfo
wb = Workbook(); w = wb.active; w.title = "Orders"
w["A1"] = "Orders of a shop that does not exist"
w.append([]); w.append(["Day", "Fruit", "Shop", "Boxes"])
fruit, shop = ["Apple", "Pear", "Red apple", "Plum", None], ["North", "South", "East"]
for i in range(300): w.append([datetime.date(2026, 1, 1) + datetime.timedelta(days=i), fruit[i % 5], shop[i % 3], i * 7 % 100])
for r in range(4, 304): w.cell(r, 1).number_format = "yyyy-mm-dd"
t = Table(displayName="Orders1", ref="A3:D303"); t.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showRowStripes=True); w.add_table(t); w.freeze_panes = "B4"
p = wb.create_sheet("Plain"); p.append(["Name", "Town", "Points"])
for i in range(200): p.append(["Person %d" % (i + 1), ["Oslo", "Lima", "Cairo", "Quito"][i % 4], i % 50])
q = wb.create_sheet("Wide & long")
for r in range(1, 301): q.append([r * c for c in range(1, 26)])
wb.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), "filters.xlsx"))

# charts.xlsx: a chart beside its numbers, one chart on another sheet, and a sheet that is only a chart
from openpyxl.chart import BarChart, LineChart, Reference
wb = Workbook(); w = wb.active; w.title = "Numbers"; w.append(["Month", "Sold", "Back"])
for i in range(12): w.append(["M%d" % (i + 1), 10 + i * 3, i % 4])
def fill(c): c.add_data(Reference(w, min_col=2, max_col=3, min_row=1, max_row=13), titles_from_data=True); c.set_categories(Reference(w, min_col=1, min_row=2, max_row=13)); c.title = "Sales"; return c
w.add_chart(fill(BarChart()), "E2"); wb.create_sheet("Charts").add_chart(fill(LineChart()), "B2")
wb.create_chartsheet("Big chart").add_chart(fill(LineChart())); wb.create_sheet("Last")["A1"] = "end"
wb.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), "charts.xlsx"))
