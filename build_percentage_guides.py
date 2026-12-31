#!/usr/bin/env python3
"""Percentage Calculator guide pages (2026-12-02, /edits 9a32f04cd8a9: long-tail SEO that always points back to /percentagecalculator).

Writes mes.fm/percentagecalculator/<slug>.html (served as /percentagecalculator/<slug>) for the common percentage questions people
search for: "what is 20% of 50", "x is what percent of y", percent increase / change, percent difference, reverse percentage, discount,
percent of a percent. Each page = an answer-first snippet with the formula, a small calculator (main_js-free: js/guides.js), worked examples
whose numbers are computed here, an FAQ with FAQPage + HowTo + BreadcrumbList JSON-LD, and strong links back to the main calculator: every
example has an "Open in the Percentage Calculator" deep link (/percentagecalculator?eq=N&a=..&b=.., handled by js/percentagecalculator.js,
which fills that one calculation and leaves the visitor's own saved numbers alone).

Shell = percentagecalculator/how-do-you-calculate-percentages.html (same header, info bar "Percentages How-To" tab, sidebar, bottom ad,
comments, footer). Never hand-edit the output: change GUIDES / the shell and re-run. Dry run by default, --apply writes.
Afterwards: build_sitemap.py, build_search_index.py, build_site_index.py --apply.
"""
import html as H
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PC = ROOT / "mes.fm" / "percentagecalculator"
SHELL = PC / "how-do-you-calculate-percentages.html"
SITE = "https://mes.fm"
MAIN = "/percentagecalculator"


def fmt(x):
    """Like the guide's JS: up to 4 decimals, thousands commas, no trailing zeros."""
    if abs(x - round(x)) < 1e-9:
        return "{:,}".format(int(round(x)))
    s = "{:,.4f}".format(x).rstrip("0").rstrip(".")
    return s


def money(x):
    """Amounts of money: whole numbers as is, else exactly two decimals (7.4985 -> 7.50)."""
    x = round(x + 1e-9, 2)
    return fmt(x) if abs(x - round(x)) < 1e-9 else "{:,.2f}".format(x)


def deep(eq, a, b):
    return "%s?eq=%d&amp;a=%s&amp;b=%s" % (MAIN, eq, a, b)


# ---- the maths of each kind (same as js/guides.js and the main calculator's formulas) ----
def k_of(a, b): return a * b / 100
def k_whatpct(a, b): return a / b * 100
def k_change(a, b): return (b - a) / a * 100
def k_diff(a, b): return abs(a - b) / ((a + b) / 2) * 100
def k_reverse(a, b): return a / (b / 100)
def k_discount(a, b): return a * (1 - b / 100)


def ex_of(a, b):
    r = k_of(a, b)
    return ("What is %s%% of %s?" % (fmt(a), fmt(b)),
            "%s ÷ 100 = %s, then %s × %s = <b>%s</b>." % (fmt(a), fmt(a / 100), fmt(a / 100), fmt(b), fmt(r)), 2, a, b)


def ex_whatpct(a, b):
    r = k_whatpct(a, b)
    return ("%s is what percent of %s?" % (fmt(a), fmt(b)),
            "%s ÷ %s = %s, then × 100 = <b>%s%%</b>." % (fmt(a), fmt(b), fmt(a / b), fmt(r)), 1, a, b)


def ex_change(a, b):
    r = k_change(a, b)
    word = "increase" if r > 0 else "decrease"
    return ("Percent change from %s to %s?" % (fmt(a), fmt(b)),
            "(%s − %s) ÷ %s = %s, then × 100 = <b>%s%%</b> (a %s%% %s)." % (fmt(b), fmt(a), fmt(a), fmt((b - a) / a), fmt(r), fmt(abs(r)), word),
            4, a, b)


def ex_diff(a, b):
    r = k_diff(a, b)
    return ("Percent difference between %s and %s?" % (fmt(a), fmt(b)),
            "|%s − %s| = %s; average = (%s + %s) ÷ 2 = %s; %s ÷ %s × 100 = <b>%s%%</b>." % (
                fmt(a), fmt(b), fmt(abs(a - b)), fmt(a), fmt(b), fmt((a + b) / 2), fmt(abs(a - b)), fmt((a + b) / 2), fmt(r)), 5, a, b)


def ex_reverse(a, b, story=None):
    r = k_reverse(a, b)
    q = story or "%s is %s%% of what number?" % (fmt(a), fmt(b))
    return (q, "%s ÷ (%s ÷ 100) = %s ÷ %s = <b>%s</b>." % (fmt(a), fmt(b), fmt(a), fmt(b / 100), fmt(r)), 3, a, b)


def ex_discount(a, b):
    r = k_discount(a, b)
    return ("$%s with %s%% off?" % (fmt(a), fmt(b)),
            "You save %s × %s ÷ 100 = $%s, so you pay %s − %s = <b>$%s</b> (or %s × %s)." % (
                fmt(a), fmt(b), money(a * b / 100), fmt(a), money(a * b / 100), money(r), fmt(a), fmt(1 - b / 100)), 10, a, b)


def ex_pofp(a, b):
    r = k_of(a, b)
    return ("What is %s%% of %s%%?" % (fmt(a), fmt(b)),
            "%s ÷ 100 × %s%% = %s × %s%% = <b>%s%%</b>." % (fmt(a), fmt(b), fmt(a / 100), fmt(b), fmt(r)), 2, a, b)


# ---- the six English-only guides added 2026-12-03 (/edits 489f76e77455): their own small calculators in js/guides.js ----
from fractions import Fraction


def frac_of(p):
    """37.5 -> Fraction(3, 8): the percent over 100 in lowest terms (decimals scaled to whole numbers first)."""
    return Fraction(str(p)) / 100


def ex_frac(p):
    q = frac_of(p)
    mixed = " (%d %d/%d)" % (q.numerator // q.denominator, q.numerator % q.denominator, q.denominator) if q.numerator > q.denominator and q.denominator > 1 else ""
    return ("What is %s%% as a decimal and a fraction?" % fmt(p),
            "%s ÷ 100 = <b>%s</b>; %s/100 = <b>%d/%d</b>%s." % (fmt(p), fmt(p / 100), fmt(p), q.numerator, q.denominator, mixed), 1, q.numerator, q.denominator)


def p2(x):
    """A percent rounded to two decimals (33.3333 -> 33.33), as the page's calculators show it."""
    return fmt(round(x + 1e-12, 2))


def ex_markup(c, p):
    prof = p - c
    return ("Cost $%s, price $%s?" % (money(c), money(p)),
            "Profit = %s − %s = $%s; markup = %s ÷ %s × 100 = <b>%s%%</b>; margin = %s ÷ %s × 100 = <b>%s%%</b>." % (
                fmt(p), fmt(c), money(prof), money(prof), fmt(c), p2(prof / c * 100), money(prof), fmt(p), p2(prof / p * 100)), 4, c, p)


def ex_points(o, n):
    d = n - o
    sign = "+" if d > 0 else "−"
    pts = "point" if abs(d) == 1 else "points"
    return ("From %s%% to %s%%?" % (fmt(o), fmt(n)),
            "%s − %s = <b>%s%s percentage %s</b>; %s%s ÷ %s × 100 = <b>%s%s%%</b> (the percent change)." % (
                fmt(n), fmt(o), sign, fmt(abs(d)), pts, "" if d > 0 else "−", fmt(abs(d)), fmt(o), sign, p2(abs(d / o * 100))), 4, o, n)


def ex_tip(b, t):
    tip = b * t / 100
    return ("%s%% tip on $%s?" % (fmt(t), money(b)),
            "Tip = %s × %s ÷ 100 = <b>$%s</b>; total = %s + %s = <b>$%s</b>." % (fmt(b), fmt(t), money2(tip), fmt(b), money2(tip), money2(b + tip)), 9, b, t)


def money2(x):
    """Always two decimals (a tip of $15.3 is written $15.30)."""
    return "{:,.2f}".format(round(x + 1e-9, 2))


def ex_avg(ps, ns):
    counts = [p * n / 100 for p, n in zip(ps, ns)]
    w = sum(counts) / sum(ns) * 100
    s = sum(ps) / len(ps)
    q = " and ".join("%s%% of %s" % (fmt(p), fmt(n)) for p, n in zip(ps, ns))
    how = "(%s) ÷ (%s) × 100 = <b>%s%%</b> weighted; the simple average is %s%%." % (
        " + ".join(fmt(c) for c in counts), " + ".join(fmt(n) for n in ns), fmt(w), fmt(s))
    return (q[0].upper() + q[1:] + "?", how, 1, sum(counts), sum(ns))


def letter(p):
    return "A" if p >= 90 else "B" if p >= 80 else "C" if p >= 70 else "D" if p >= 60 else "F"


def ex_grade(e, p):
    r = e / p * 100
    return ("%s out of %s?" % (fmt(e), fmt(p)), "%s ÷ %s × 100 = <b>%s%%</b> (%s)." % (fmt(e), fmt(p), p2(r), letter(r)), 1, e, p)


BETWEEN = [(13, 24, 20.35), (0, 50, 30), (60, 100, 85), (150, 120, 135), (32, 212, 98.6), (10, 20, 25)]   # also the translated pages' examples


def ex_between(a, b, x):
    r = (x - a) / (b - a) * 100
    where = " (before the start)" if r < 0 else " (past the end)" if r > 100 else ""
    return ("If %s is 0%% and %s is 100%%, what percent is %s?" % (fmt(a), fmt(b), fmt(x)),
            "(%s − %s) ÷ (%s − %s) × 100 = %s ÷ %s × 100 = <b>%s%%</b>%s." % (fmt(x), fmt(a), fmt(b), fmt(a), fmt(x - a), fmt(b - a), p2(r), where),
            1, round(x - a, 10), round(b - a, 10))


def grid_table(h, corner, rows, cols, cell, eq):
    """amounts down, percents across; each cell = (big, small), linked to the main calculator"""
    return ('<div class="box-border"><h2 class="header2 header2--top">%s</h2><div class="pcg-scroll"><table class="pcg-t"><thead><tr><th>%s</th>%s</tr></thead><tbody>%s</tbody></table></div></div>'
            % (h, corner + " ($)", "".join("<th>%s%%</th>" % fmt(p) for p in cols), "".join("<tr><td>%s</td>%s</tr>" % (money2(a), "".join('<td><a href="%s">%s</a><br><small>%s</small></td>' % ((deep2(MAIN, eq, a, p),) + cell(a, p)) for p in cols)) for a in rows)))


GUIDES = [
    dict(
        slug="what-is-x-percent-of-y", kind="of", eq=2, tab="X% of Y",
        title="What Is X% of Y? Percent of a Number Calculator",
        h1="What Is X% of Y? (Percent of a Number)",
        desc="Find X% of any number in one step: divide the percent by 100 and multiply. Free calculator with worked examples, e.g. 20% of 50 = 10, 15% of 80 = 12.",
        labels=("Percent (X %)", "of the number (Y)"), default=(20, 50),
        intro="Need 20% of 50, 15% of a bill or 7.5% sales tax? This page shows the one-step formula with worked examples. The same calculation is calculation 2 of our free Percentage Calculator, next to nine others.",
        answer="To calculate <b>X% of Y</b>, divide X by 100 and multiply by Y: <b>X% of Y = X ÷ 100 × Y</b>. Example: 20% of 50 = 0.20 × 50 = <b>10</b>.",
        formula="X% of Y = (X ÷ 100) × Y = X × Y ÷ 100",
        steps=["Turn the percent into a decimal: divide it by 100 (move the decimal point two places to the left). 20% becomes 0.20.",
               "Multiply that decimal by the number. 0.20 × 50 = 10.",
               "Shortcut: X% of Y is the same as Y% of X, so 8% of 50 = 50% of 8 = 4."],
        examples=[ex_of(20, 50), ex_of(15, 80), ex_of(7.5, 240), ex_of(125, 60), ex_of(0.5, 3000)],
        faq=[("What is 20% of 50?", "20% of 50 is 10, because 20 ÷ 100 × 50 = 0.2 × 50 = 10."),
             ("How do I find a percentage of a number in my head?", "Find 10% first by moving the decimal point one place left (10% of 240 = 24), then scale it: 5% is half of that (12), 20% is double (48), 15% is 10% + 5% (36)."),
             ("Is X% of Y the same as Y% of X?", "Yes. Both are X × Y ÷ 100, so 4% of 75 = 75% of 4 = 3. Swap them when one way is easier."),
             ("How do I calculate this on a phone calculator?", "Type the number, then × , then the percent, then ÷ 100. For 15% of 80: 80 × 15 ÷ 100 = 12. Or open our Percentage Calculator, which does it as you type.")],
    ),
    dict(
        slug="x-is-what-percent-of-y", tab="X is ?% of Y", kind="whatpct", eq=1,
        title="X Is What Percent of Y? Calculator, Formula & Examples",
        h1="X Is What Percent of Y?",
        desc="Work out what percent one number is of another: divide X by Y and multiply by 100. Free calculator with examples, e.g. 30 is 60% of 50, 18 out of 24 = 75%.",
        labels=("Number (X)", "is what % of (Y)"), default=(30, 50),
        intro="Scored 18 out of 24 on a test, or want to know what share of a budget one item takes? Divide and multiply by 100. It is calculation 1 on our free Percentage Calculator.",
        answer="To find <b>what percent X is of Y</b>, divide X by Y and multiply by 100: <b>X ÷ Y × 100</b>. Example: 30 is 30 ÷ 50 × 100 = <b>60%</b> of 50.",
        formula="Percent = X ÷ Y × 100",
        steps=["Divide the part (X) by the whole (Y). 18 ÷ 24 = 0.75.",
               "Multiply by 100 to turn the decimal into a percent. 0.75 × 100 = 75%.",
               "If X is bigger than Y the answer is over 100%: 60 is 120% of 50."],
        examples=[ex_whatpct(30, 50), ex_whatpct(18, 24), ex_whatpct(45, 180), ex_whatpct(60, 50), ex_whatpct(7, 9)],
        faq=[("How do I work out a test score as a percentage?", "Divide the points you got by the points possible and multiply by 100. 42 out of 50 = 42 ÷ 50 × 100 = 84%."),
             ("What percent is 30 of 50?", "30 is 60% of 50, because 30 ÷ 50 = 0.6 and 0.6 × 100 = 60%."),
             ("Can a percentage be more than 100%?", "Yes, when the part is bigger than the whole you compare it with: 75 is 150% of 50."),
             ("Which number goes on the bottom?", "The number after \"of\" (the whole) goes on the bottom. In \"18 is what percent of 24\", divide by 24.")],
    ),
    dict(
        slug="percent-increase-calculator", tab="% change", kind="change", eq=4,
        title="Percent Increase Calculator: Percent Change Formula",
        h1="Percent Increase & Percent Change Calculator",
        desc="Percent increase or decrease from one number to another: (new − old) ÷ old × 100. Free percent change calculator with worked examples and common mistakes.",
        labels=("From (old value)", "to (new value)"), default=(50, 65),
        intro="Price went from $50 to $65? Salary, rent or a stock moved? The percent change tells you by how much, relative to where it started. It is calculation 4 (Increase/Decrease from A to B) on our free Percentage Calculator.",
        answer="<b>Percent change = (new − old) ÷ old × 100</b>. A positive answer is an increase, a negative one a decrease. Example: from 50 to 65 = (65 − 50) ÷ 50 × 100 = <b>30% increase</b>.",
        formula="Percent change = (New − Old) ÷ Old × 100",
        steps=["Subtract the old value from the new value. 65 − 50 = 15.",
               "Divide by the old value (always the starting point). 15 ÷ 50 = 0.3.",
               "Multiply by 100. 0.3 × 100 = 30%. A minus sign means a decrease."],
        examples=[ex_change(50, 65), ex_change(80, 60), ex_change(1200, 1500), ex_change(25, 75), ex_change(3.5, 2.8)],
        faq=[("How do I calculate a percentage increase?", "Subtract the original number from the new number, divide by the original number and multiply by 100. From 40 to 50: 10 ÷ 40 × 100 = 25%."),
             ("Why is a 50% increase not undone by a 50% decrease?", "Because each percent is taken of a different starting value. 100 up 50% is 150; 150 down 50% is 75, not 100. To get back to 100 you need a 33.33% decrease."),
             ("What is the difference between percent change and percent difference?", "Percent change has a direction (old to new) and divides by the old value. Percent difference compares two values with no order and divides by their average. See our percent difference calculator."),
             ("How do I add a percentage to a number instead?", "Multiply by (1 + percent ÷ 100): 80 increased by 15% = 80 × 1.15 = 92. That is calculation 9 on the Percentage Calculator.")],
    ),
    dict(
        slug="percent-difference-calculator", tab="% difference", kind="diff", eq=5,
        title="Percent Difference Calculator: Formula & Examples",
        h1="Percent Difference Calculator",
        desc="Percent difference between two numbers: |A − B| ÷ ((A + B) ÷ 2) × 100. Free calculator, worked examples, and when to use percent change instead.",
        labels=("First value (A)", "Second value (B)"), default=(40, 60),
        intro="Comparing two prices, two lab measurements or two stores, where neither is the \"original\"? Use the percent difference. It is calculation 5 on our free Percentage Calculator.",
        answer="<b>Percent difference = |A − B| ÷ ((A + B) ÷ 2) × 100</b>: the gap divided by the average. Example: 40 and 60 differ by 20 ÷ 50 × 100 = <b>40%</b>.",
        formula="Percent difference = |A − B| ÷ ((A + B) ÷ 2) × 100",
        steps=["Take the gap between the two values, ignoring the sign. |40 − 60| = 20.",
               "Find their average. (40 + 60) ÷ 2 = 50.",
               "Divide the gap by the average and multiply by 100. 20 ÷ 50 × 100 = 40%."],
        examples=[ex_diff(40, 60), ex_diff(9.8, 10.2), ex_diff(150, 100), ex_diff(2.5, 3.1), ex_diff(1000, 1250)],
        faq=[("When should I use percent difference instead of percent change?", "Use percent difference when the two values are on an equal footing (two shops, two measurements). Use percent change when one value came first (old price, new price)."),
             ("Does the order of the numbers matter?", "No. The percent difference between 40 and 60 is the same as between 60 and 40: 40%."),
             ("Why is the percent difference between 100 and 150 not 50%?", "50% is the percent change from 100 up to 150. The percent difference divides by the average (125): 50 ÷ 125 × 100 = 40%."),
             ("Can the percent difference be more than 100%?", "Yes, up to 200%, when one value is much bigger than the other: 10 and 90 differ by 80 ÷ 50 × 100 = 160%.")],
    ),
    dict(
        slug="reverse-percentage-calculator", tab="Reverse %", kind="reverse", eq=3,
        title="Reverse Percentage Calculator: Find the Original Number",
        h1="Reverse Percentage Calculator",
        desc="Find the original number from a percentage: X is P% of what? Divide X by P ÷ 100. Free reverse percentage calculator with price-before-tax and sale examples.",
        labels=("Number (X)", "is this % (P)"), default=(30, 20),
        intro="You know the part and the percent but not the whole: 30 is 20% of what? A sale price is 80% of what? A price with 5% tax added was what before tax? It is calculation 3 on our free Percentage Calculator.",
        answer="To <b>reverse a percentage</b>, divide the number by the percent as a decimal: <b>original = X ÷ (P ÷ 100)</b>. Example: 30 is 20% of 30 ÷ 0.20 = <b>150</b>.",
        formula="Original = X ÷ (P ÷ 100) = X × 100 ÷ P",
        steps=["Write the percent as a decimal. 20% = 0.20.",
               "Divide the known number by it. 30 ÷ 0.20 = 150.",
               "After a percent increase, use 100 + the increase: $105 after 5% tax is 105% of the price, so 105 ÷ 1.05 = $100. After a percent off, use 100 − the discount: $60 after 25% off is 75% of the price, so 60 ÷ 0.75 = $80."],
        examples=[ex_reverse(30, 20), ex_reverse(105, 105, "$105 includes 5% tax. What was the price before tax?"),
                  ex_reverse(60, 75, "$60 after 25% off. What was the original price?"),
                  ex_reverse(45, 90, "45 marks is 90%. How many marks was the test out of?"), ex_reverse(12, 0.5)],
        faq=[("How do I find the original price before a discount?", "Divide the sale price by (100 − discount) ÷ 100. $60 after 25% off: 60 ÷ 0.75 = $80."),
             ("How do I remove tax or VAT from a price?", "Divide by 1 + the tax rate. $112 with 12% tax: 112 ÷ 1.12 = $100. Our VAT calculator does this for every country's rate too."),
             ("Why can't I just subtract the percentage?", "Because the percent was taken of the original, not of the final number. $105 minus 5% is $99.75, not the $100 it started as."),
             ("What is 30 20% of?", "30 is 20% of 150, because 30 ÷ 0.20 = 150.")],
    ),
    dict(
        slug="discount-calculator", tab="Discount", kind="discount", eq=10,
        title="Discount Calculator: Sale Price & Percent Off",
        h1="Discount Calculator (Percent Off)",
        desc="Work out a sale price: price × (1 − discount ÷ 100). Free percent off calculator showing how much you save, with examples like 30% off $80 = $56.",
        labels=("Original price", "% off"), default=(80, 30),
        intro="What is 30% off $80? How much do I save with 15% off? This page works out the sale price and the saving. It is calculation 10 (Decrease A by B%) on our free Percentage Calculator, so you can compare several deals at once there.",
        answer="<b>Sale price = price × (1 − discount ÷ 100)</b> and <b>you save price × discount ÷ 100</b>. Example: 30% off $80 = 80 × 0.70 = <b>$56</b>, a saving of $24.",
        formula="Sale price = Price × (1 − Discount ÷ 100)",
        steps=["Work out the saving: price × discount ÷ 100. 80 × 30 ÷ 100 = $24.",
               "Subtract it from the price. 80 − 24 = $56.",
               "Or in one step: multiply by what you still pay. 30% off means you pay 70%: 80 × 0.70 = $56."],
        examples=[ex_discount(80, 30), ex_discount(49.99, 15), ex_discount(250, 40), ex_discount(1200, 12.5), ex_discount(19.5, 50)],
        tables=lambda: grid_table("Sale prices: what you pay and what you save", "Price", [10, 20, 25, 30, 40, 50, 60, 75, 80, 100, 120, 150, 200, 250, 300, 400, 500, 1000], [10, 20, 25, 30, 50], lambda a, p: (money2(a * (1 - p / 100)), "save " + money2(a * p / 100)), 10),
        faq=[("How do I calculate 20% off?", "Multiply the price by 0.80. 20% off $45 = 45 × 0.8 = $36 (you save $9)."),
             ("Is 20% off and then another 10% off the same as 30% off?", "No. Discounts in a row multiply: 0.80 × 0.90 = 0.72, so you pay 72%, a 28% total discount, not 30%."),
             ("How do I find the original price from the sale price?", "Divide the sale price by (1 − discount ÷ 100). $56 after 30% off: 56 ÷ 0.7 = $80. See our reverse percentage calculator."),
             ("What about sales tax on a discounted price?", "Take the discount first, then add the tax to the sale price: $56 plus 7% tax = 56 × 1.07 = $59.92.")],
    ),
    dict(
        slug="percent-of-a-percent", tab="% of a %", kind="pofp", eq=2,
        title="Percent of a Percent Calculator: X% of Y%",
        h1="Percent of a Percent (X% of Y%)",
        desc="What is 20% of 50%? Multiply the two percents and divide by 100: 10%. Free percent of a percent calculator with examples for interest, survey shares and discounts.",
        labels=("Percent (X %)", "of this percent (Y %)"), default=(20, 50),
        intro="Half the class (50%) chose soccer, and 20% of them are girls: what share of the whole class is that? Taking a percent of a percent comes up in surveys, interest and stacked discounts. On our free Percentage Calculator it is calculation 2, with the second number read as a percent.",
        answer="<b>X% of Y% = X × Y ÷ 100 percent</b>. Example: 20% of 50% = 20 × 50 ÷ 100 = <b>10%</b> (0.20 × 0.50 = 0.10).",
        formula="X% of Y% = (X × Y ÷ 100) %",
        steps=["Turn both percents into decimals. 20% = 0.20, 50% = 0.50.",
               "Multiply them. 0.20 × 0.50 = 0.10.",
               "Turn the answer back into a percent: 0.10 = 10%. Or in one step: 20 × 50 ÷ 100 = 10%."],
        examples=[ex_pofp(20, 50), ex_pofp(30, 40), ex_pofp(5, 60), ex_pofp(50, 7), ex_pofp(150, 20)],
        faq=[("What is 50% of 50%?", "50% of 50% is 25%, because 0.5 × 0.5 = 0.25."),
             ("Is a percent of a percent the same as subtracting them?", "No. 20% of 50% is 10%, while 50% − 20% is 30 percentage points. \"Of\" means multiply."),
             ("What is the difference between percent and percentage points?", "If a rate goes from 4% to 5% it rose by 1 percentage point, but by 25 percent (1 ÷ 4 × 100). Our percent increase calculator gives the second number."),
             ("How do stacked discounts relate to this?", "A second 10% off applies to the 80% you still pay after 20% off: 10% of 80% = 8%, so the total discount is 28%.")],
    ),
    # ---- six English-only guides (2026-12-03): shown in a "More guides" row under the seven calculation tabs ----
    dict(
        slug="percent-to-fraction", tab="% to fraction", kind="frac", eq=1, extra=True, one=True,
        title="Percent to Fraction & Decimal Converter",
        h1="Percent to Fraction and Decimal",
        desc="Turn a percent into a decimal (divide by 100) and a fraction in lowest terms: 37.5% = 0.375 = 3/8. Free converter with steps and worked examples.",
        labels=("Percent (%)", None), default=(37.5, ""), deep=(1, 3, 8),
        intro="Need 37.5% as a fraction, or 0.08 as a percent? Percents, decimals and fractions are three ways to write the same number. This page converts a percent with the steps shown. To go from a fraction back to a percent, use calculation 1 of our free Percentage Calculator.",
        answer="<b>Percent to decimal:</b> divide by 100, so 37.5% = 0.375. <b>Percent to fraction:</b> write it over 100 and simplify, so 37.5% = 37.5/100 = 375/1000 = <b>3/8</b>.",
        formula="X% = X ÷ 100 = X/100 (then simplify)",
        steps=["Divide the percent by 100 to get the decimal: 37.5% becomes 0.375.",
               "Write the percent over 100. If it has decimals, multiply the top and the bottom by 10 until both are whole numbers: 37.5/100 = 375/1000.",
               "Divide the top and the bottom by their greatest common factor (125 here): 375/1000 = 3/8."],
        examples=[ex_frac(25), ex_frac(37.5), ex_frac(8), ex_frac(150), ex_frac(0.5)],
        faq=[("How do I convert a decimal to a percent?", "Multiply it by 100: 0.08 = 8% and 1.25 = 125%."),
             ("How do I convert a fraction to a percent?", "Divide the top by the bottom and multiply by 100: 3/8 = 0.375 = 37.5%. That is calculation 1 on the Percentage Calculator: 3 is what percent of 8?"),
             ("What is 1/3 as a percent?", "33.333...%, a repeating decimal (1 ÷ 3 = 0.3333...), usually rounded to 33.33%."),
             ("Why is 0.5% not the same as 0.5?", "0.5% is half of one percent: 0.5 ÷ 100 = 0.005, or 1/200. The number 0.5 on its own is 50%.")],
        see=[("/percentagecalculator/x-is-what-percent-of-y", "Fraction to percent: X is what % of Y")],
    ),
    dict(
        slug="markup-vs-margin", tab="Markup vs margin", kind="markup", eq=4, extra=True,
        title="Markup vs Margin Calculator & Formulas",
        h1="Markup vs Margin Calculator",
        desc="Markup is profit ÷ cost, margin is profit ÷ price. Enter cost and price to get both: a $60 cost sold for $90 is a 50% markup but a 33.33% margin.",
        labels=("Cost", "Selling price"), default=(60, 90),
        intro="Bought for $60, sold for $90: is that 50% or 33%? Both, depending on what you divide by. Markup compares the profit with the cost; margin compares it with the selling price. Mixing the two up is one of the most common pricing mistakes.",
        answer="<b>Markup = (price − cost) ÷ cost × 100</b> and <b>margin = (price − cost) ÷ price × 100</b>. Example: cost $60, price $90, profit $30: markup = 30 ÷ 60 = <b>50%</b>, margin = 30 ÷ 90 = <b>33.33%</b>.",
        formula="Markup % = (P − C) ÷ C × 100;   Margin % = (P − C) ÷ P × 100",
        steps=["Find the profit: price − cost. 90 − 60 = 30.",
               "Markup: divide the profit by the cost. 30 ÷ 60 × 100 = 50%.",
               "Margin: divide the profit by the price. 30 ÷ 90 × 100 = 33.33%. The margin is always smaller than the markup, and always under 100%."],
        examples=[ex_markup(60, 90), ex_markup(40, 50), ex_markup(12.5, 20), ex_markup(200, 260), ex_markup(80, 100)],
        faq=[("How do I convert markup to margin?", "Margin = markup ÷ (1 + markup). A 50% markup is 0.5 ÷ 1.5 = 33.33% margin."),
             ("How do I convert margin to markup?", "Markup = margin ÷ (1 − margin). A 25% margin is 0.25 ÷ 0.75 = 33.33% markup."),
             ("What price gives a 40% margin?", "Divide the cost by (1 − margin): a $60 cost at a 40% margin needs a price of 60 ÷ 0.6 = $100."),
             ("Is markup the same as percent increase?", "Yes. Markup is the percent increase from cost to price, which is calculation 4 on the Percentage Calculator.")],
        see=[("/percentagecalculator/percent-increase-calculator", "Percent increase calculator")],
    ),
    dict(
        slug="percentage-points", tab="% points", kind="points", eq=4, extra=True,
        title="Percentage Points vs Percent Change Calculator",
        h1="Percentage Points vs Percent Change",
        desc="A rate going from 4% to 5% rose by 1 percentage point but by 25 percent. Enter two rates to see both, with examples from interest rates, polls and taxes.",
        labels=("Old rate (%)", "New rate (%)"), default=(4, 5),
        intro="Interest rates, unemployment, tax rates and poll results are percents already, so a change in them can be told two ways. The change in percentage points is a plain subtraction; the percent change divides by the old rate. News reports mix them up all the time.",
        answer="<b>Change in percentage points = new rate − old rate</b>. <b>Percent change = (new − old) ÷ old × 100</b>. Example: 4% to 5% is <b>+1 percentage point</b>, which is a <b>25% increase</b> in the rate.",
        formula="Points = New − Old;   Percent change = (New − Old) ÷ Old × 100",
        steps=["Subtract the old rate from the new one: 5 − 4 = 1 percentage point.",
               "Divide that by the old rate: 1 ÷ 4 = 0.25.",
               "Multiply by 100 for the percent change: 0.25 × 100 = 25%."],
        examples=[ex_points(4, 5), ex_points(2.5, 3), ex_points(10, 7.5), ex_points(40, 44), ex_points(0.25, 0.5)],
        faq=[("What is a percentage point?", "The difference between two percentages, found by subtraction. If a pass rate goes from 70% to 75%, it rose by 5 percentage points."),
             ("Why are the two numbers so different?", "Because the percent change is measured against the old rate. A rise from 1% to 2% is only 1 point, but a 100% increase: the rate doubled."),
             ("What is a basis point?", "One hundredth of a percentage point. A rate cut of 0.25 points is a cut of 25 basis points."),
             ("How do I say it correctly?", "Say \"rose by 1 percentage point\" for the subtraction and \"rose by 25%\" for the relative change. \"Rose by 1%\" is ambiguous.")],
        see=[("/percentagecalculator/percent-of-a-percent", "Percent of a percent")],
    ),
    dict(
        slug="tip-percentage", tab="Tip %", kind="tip", eq=9, extra=True,
        title="Tip Percentage Calculator: Tip and Total",
        h1="Tip Percentage Calculator",
        desc="Tip = bill × tip % ÷ 100 and total = bill × (1 + tip % ÷ 100): an 18% tip on $85 is $15.30, total $100.30. Plus how to find the percent you tipped.",
        labels=("Bill", "Tip %"), default=(85, 18),
        intro="How much is an 18% tip on $85? Or what percent did you tip when you left $12 on $60? This page works out the tip and the total. To split the bill between several people as well, use our Tip Calculator.",
        answer="<b>Tip = bill × tip % ÷ 100</b> and <b>total = bill × (1 + tip % ÷ 100)</b>. Example: an 18% tip on $85 = 85 × 0.18 = <b>$15.30</b>, so the total is <b>$100.30</b>.",
        formula="Tip = Bill × Tip% ÷ 100;   Total = Bill × (1 + Tip% ÷ 100)",
        steps=["Turn the tip percent into a decimal: 18% = 0.18.",
               "Multiply it by the bill: 85 × 0.18 = $15.30.",
               "Add it to the bill for the total: 85 + 15.30 = $100.30 (or in one step, 85 × 1.18)."],
        examples=[ex_tip(85, 18), ex_tip(60, 20), ex_tip(42.5, 15), ex_tip(120, 22), ex_tip(23.8, 10)],
        faq=[("How do I work out a tip in my head?", "Find 10% by moving the decimal point one place left ($85 becomes $8.50), then double it for 20% ($17) or add half of it for 15% ($12.75)."),
             ("What percent did I tip?", "Divide the tip by the bill and multiply by 100: $12 on $60 = 12 ÷ 60 × 100 = 20%. That is calculation 1 on the Percentage Calculator."),
             ("Do I tip on the amount before or after tax?", "Customs differ, and many people tip on the amount before tax. The maths is the same either way; only the bill you start from changes."),
             ("How do I split the bill and the tip?", "Work out the total with the tip, then divide it by the number of people. Our Tip Calculator does both steps.")],
        tables=lambda: grid_table("Tip table: tip and total", "Bill", [10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 85, 90, 100, 120, 150, 200, 250, 300], [10, 15, 18, 20, 25], lambda a, p: (money2(a * p / 100), money2(a * (1 + p / 100))), 9),
        see=[("/tip-calculator", "Tip Calculator (split the bill)")],
    ),
    dict(
        slug="average-percentage", tab="Average %", kind="avgpct", eq=1, extra=True,
        title="Average Percentage: Weighted vs Simple Average",
        h1="Average Percentage Calculator",
        desc="Averaging percentages? Weight each one by its group size: 80% of 20 and 60% of 30 average to 68%, not the simple 70%. Free weighted and simple average calculator.",
        labels=("Percents, e.g. 80, 60", "Group sizes, e.g. 20, 30"), default=("80, 60", "20, 30"), deep=(1, 34, 50),
        intro="Class A averaged 80%, class B 60%: is the overall average 70%? Only if both classes are the same size. When the groups differ, a simple average of the percents gives the wrong answer; weight each percent by the size of its group. Leave the sizes empty for a simple average.",
        answer="<b>Weighted average = (p₁ × n₁ + p₂ × n₂ + …) ÷ (n₁ + n₂ + …)</b>. Example: 80% of 20 students and 60% of 30 students give (16 + 18) ÷ 50 = <b>68%</b>. The simple average, (80 + 60) ÷ 2 = 70%, is only right when the groups are the same size.",
        formula="Weighted average % = (p₁ × n₁ + p₂ × n₂ + …) ÷ (n₁ + n₂ + …)",
        steps=["Turn each percent into a count: 80% of 20 = 16 and 60% of 30 = 18.",
               "Add up the counts and add up the group sizes: 16 + 18 = 34 and 20 + 30 = 50.",
               "Divide and multiply by 100: 34 ÷ 50 × 100 = 68%."],
        examples=[ex_avg([80, 60], [20, 30]), ex_avg([90, 70, 50], [10, 10, 10]), ex_avg([25, 75], [300, 100]), ex_avg([95, 85], [1, 3]), ex_avg([12.5, 40], [400, 100])],
        faq=[("When is the simple average right?", "When every percent comes from a group of the same size, such as tests with the same number of points. Then the weights cancel out."),
             ("How do I average test scores worth different points?", "Add the points you got and divide by the points possible: 45/50 and 80/100 give 125 ÷ 150 = 83.33%, not the simple (90 + 80) ÷ 2 = 85%. Our Weighted Average Calculator does this with any weights."),
             ("Can I average percentage changes?", "Not with a simple average either. A year of +10% followed by a year of −10% gives 1.1 × 0.9 = 0.99: a 1% loss overall, not 0%."),
             ("What if I only know the percents, not the sizes?", "Then the exact overall percent can't be found; the simple average is only a rough guess.")],
        see=[("/weighted-average-calculator", "Weighted Average Calculator")],
    ),
    dict(
        slug="grade-percentage", tab="Grade %", kind="grade", eq=1, extra=True,
        title="Grade Percentage Calculator: Score to Percent",
        h1="Grade Percentage Calculator",
        desc="Turn a score into a percentage: points earned ÷ points possible × 100. 42 out of 50 = 84%, a B. Free calculator with letter grades and worked examples.",
        labels=("Points earned", "Points possible"), default=(42, 50),
        intro="Got 42 out of 50, or 17 out of 20? Divide and multiply by 100 to get the percentage, then read off the letter grade. For a course grade with weighted assignments, or what you need on the final, use our Grade Calculator.",
        answer="<b>Grade % = points earned ÷ points possible × 100</b>. Example: 42 out of 50 = 42 ÷ 50 × 100 = <b>84%</b>, a B on the common US scale.",
        formula="Grade % = Earned ÷ Possible × 100",
        steps=["Divide the points you earned by the points possible: 42 ÷ 50 = 0.84.",
               "Multiply by 100: 0.84 × 100 = 84%.",
               "Read off the letter: on the common US scale 90% and up is an A, 80-89% a B, 70-79% a C, 60-69% a D and below 60% an F. Schools differ, so check yours."],
        examples=[ex_grade(42, 50), ex_grade(17, 20), ex_grade(73, 90), ex_grade(28, 40), ex_grade(95, 100)],
        faq=[("What is 42 out of 50 as a percentage?", "84%, because 42 ÷ 50 = 0.84 and 0.84 × 100 = 84."),
             ("How many can I miss and still get 90%?", "Multiply the points possible by 0.9: on a 40-point test you need 36, so you can miss 4."),
             ("How do I combine tests worth different points?", "Add all the points earned and all the points possible, then divide. See our average percentage guide, or the Weighted Average Calculator."),
             ("What do I need on the final exam?", "That depends on how much the final counts. Our Grade Calculator works it out from your current grade and the final's weight.")],
        see=[("/gradecalculator", "Grade Calculator (what you need on the final)"), ("/percentagecalculator/average-percentage", "Average percentage guide")],
    ),
]

GUIDES.append(dict(   # 2026-12-12, /edits 4e8c57bbc321: a reader asked "if 13 is 0% and 24 is 100%, what % is 20.35?"
    slug="percent-between-two-numbers", tab="% between A and B", kind="between", eq=1, extra=True,
    title="Percent Between Two Numbers: Where Does X Sit From A to B?",
    h1="Percent Between Two Numbers (A = 0%, B = 100%)",
    desc="If 13 is 0% and 24 is 100%, what percent is 20.35? (20.35 − 13) ÷ (24 − 13) × 100 = 66.82%. Free calculator for where a value sits between two numbers.",
    labels=("Start: the number that is 0% (A)", "End: the number that is 100% (B)", "Your value (X)"), default=(13, 24, 20.35), deep=(1, 7.35, 11),
    intro="Progress between a start and a goal, a score on a scale that doesn't start at zero, a temperature between two set points: when one number counts as 0% and another as 100%, this finds the percent for any value in between (or beyond). It is also called linear interpolation, or min-max scaling.",
    answer="<b>Percent = (X − A) ÷ (B − A) × 100</b>, where A is the 0% number and B the 100% number. Example: if 13 is 0% and 24 is 100%, then 20.35 is (20.35 − 13) ÷ (24 − 13) × 100 = 7.35 ÷ 11 × 100 = <b>66.82%</b>.",
    formula="Percent = (X − A) ÷ (B − A) × 100",
    steps=["Subtract the start from your value: 20.35 − 13 = 7.35. That is how far along you are.",
           "Subtract the start from the end: 24 − 13 = 11. That is the whole way.",
           "Divide and multiply by 100: 7.35 ÷ 11 × 100 = 66.82%.",
           "A result below 0% means the value is before the start; above 100% means it is past the end."],
    triples=BETWEEN,
    examples=[ex_between(*t) for t in BETWEEN],
    faq=[("If 13 is 0% and 24 is 100%, what percent is 20.35?", "66.82%. The way from 13 to 24 is 11; 20.35 is 7.35 along it, and 7.35 ÷ 11 × 100 = 66.82."),
         ("How do I find the value at a given percent?", "Turn it around: X = A + percent ÷ 100 × (B − A). 40% of the way from 13 to 24 is 13 + 0.4 × 11 = 17.4."),
         ("Does it work when the numbers go down?", "Yes. If the start is bigger than the end (weight from 150 to a goal of 120), the same formula works: 135 is (135 − 150) ÷ (120 − 150) × 100 = 50% of the way."),
         ("Why do I get more than 100% or a negative percent?", "Your value is outside the range: past the end gives more than 100%, before the start gives less than 0%."),
         ("Is this the same as X is what percent of Y?", "Only when the start is 0. Otherwise subtract the start first; the Percentage Calculator's first calculation then does the rest with (X − A) and (B − A).")],
    see=[("/percentagecalculator/x-is-what-percent-of-y", "X is what percent of Y"), ("/percentagecalculator/percent-increase-calculator", "Percent change")],
))

HST_AMOUNTS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 110, 120, 125, 130, 140, 150, 160, 175, 180, 200, 225, 250, 300, 350, 400, 450, 500, 600, 700, 750, 800, 900, 1000, 1200, 1500, 2000]


def ex_tax(p, t):
    tax = p * t / 100
    return ("%s × %s?" % (fmt(p), fmt(1 + t / 100)),
            "%s × %s = <b>%s</b>, which is %s plus %s%% (%s)." % (fmt(p), fmt(1 + t / 100), money2(p + tax), fmt(p), fmt(t), money2(tax)), 9, p, t)


def ex_untax(total, t):
    net = total / (1 + t / 100)
    return ("%s with %s%% tax inside: what was the price?" % (money2(total), fmt(t)),
            "%s ÷ %s = <b>%s</b> before tax, so the tax was %s − %s = <b>%s</b>." % (fmt(total), fmt(1 + t / 100), money2(net), money2(total), money2(net), money2(total - round(net, 2))), 3, total, 100 + t)


def tax_tables():
    rows = "".join('<tr><td><a href="%s">%s</a></td><td>%s</td><td><b>%s</b></td></tr>' % (deep2(MAIN, 9, n, 13), money2(n), money2(n * .13), money2(n * 1.13)) for n in HST_AMOUNTS)
    back = "".join('<tr><td><a href="%s">%s</a></td><td><b>%s</b></td><td>%s</td></tr>' % (deep2(MAIN, 3, n, 113), money2(n), money2(n / 1.13), money2(n - round(n / 1.13, 2))) for n in UNTAX_AMOUNTS)
    # rates: canada.ca GST/HST calculator page (date modified 2025-04-01), read 2026-12-30
    prov = [("Ontario", "13% HST", 13), ("Nova Scotia", "14% HST", 14), ("New Brunswick, Newfoundland and Labrador, Prince Edward Island", "15% HST", 15), ("Quebec", "5% GST + 9.975% QST", 14.975),
            ("British Columbia, Manitoba", "5% GST + 7% PST", 12), ("Saskatchewan", "5% GST + 6% PST", 11), ("Alberta, Northwest Territories, Nunavut, Yukon", "5% GST", 5)]
    pr = "".join("<tr><td>%s</td><td>%s</td><td>× %s</td><td><b>%s</b></td></tr>" % (a, b, fmt(1 + c / 100) if c != 14.975 else "1.14975", money2(100 + c)) for a, b, c in prov)
    T = lambda h, head, body, note="": '<div class="box-border"><h2 class="header2 header2--top">%s</h2>%s<div class="pcg-scroll"><table class="pcg-t"><thead><tr>%s</tr></thead><tbody>%s</tbody></table></div></div>' % (h, note, "".join("<th>%s</th>" % x for x in head), body)
    return (T("Add 13%: price, tax and total", ["Price ($)", "13% tax", "Total"], rows, '<p class="pcg-note">Tap a price to open it in the Percentage Calculator.</p>') +
            T("Take 13% out: total back to the price", ["Total with tax ($)", "Price before tax", "Tax inside"], back, '<p class="pcg-note">For a receipt or an ad that shows one price with the tax already in it.</p>') +
            T("Sales tax in every province and territory", ["Where", "Tax", "Multiply by", "$100 is"], pr,
              '<p class="pcg-note">Rates from the <a class="link" href="https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate/calculator.html" rel="noopener">Canada Revenue Agency</a>, checked December 30, 2026. Nova Scotia went from 15% to 14% on April 1, 2025. Where there is a separate provincial tax, the total assumes both apply to the item.</p>'))


UNTAX_AMOUNTS = [10, 20, 25, 30, 40, 50, 60, 75, 80, 100, 113, 120, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 5000]

GUIDES.append(dict(   # 2026-12-23, /edits 76c459b7550b: Search Console shows many "120*1.13", "65*1.13" searches = adding 13% tax. ONE page with tables, not one thin page per number.
    slug="add-13-percent-tax", tab="Add 13% tax (× 1.13)", kind="tax", eq=9, extra=True,   # 2026-12-30, /edits b5f550a1854e: both directions, three tables, more examples
    title="Add 13% Tax or Take It Out (× 1.13 HST Calculator)",
    h1="Add 13% Tax (HST), or Take It Out",
    desc="Add 13%: multiply by 1.13, so $120 becomes $135.60. Take 13% out of a total: divide by 1.13, so $113 was $100. Calculator, tables and the tax rate of every province.",
    labels=("Amount", "Tax %"), default=(120, 13),
    intro="Type an amount and see both answers: what it comes to with 13% added, and what it was before tax if the 13% is already inside. 13% is the harmonized sales tax (HST) in Ontario, Canada; change the rate if yours is different.",
    answer="<b>Add 13%:</b> multiply by 1.13. $120 × 1.13 = <b>$135.60</b> ($15.60 tax).<br><b>Take 13% out:</b> divide by 1.13. $113 ÷ 1.13 = <b>$100</b> ($13 tax).",
    chips=[(5, "5% GST"), (12, "12%"), (13, "13% Ontario"), (14, "14% Nova Scotia"), (15, "15%")],
    formula="Total = Price × 1.13;   Price = Total ÷ 1.13;   Tax = Price × 0.13",
    steps=["Turn the tax rate into a decimal: 13% = 0.13.",
           "Add 1 for the price itself: 1 + 0.13 = 1.13.",
           "To add the tax, multiply the price by it: 120 × 1.13 = 135.60. The tax is the difference, 15.60.",
           "To take the tax out of a total, divide by it: 135.60 ÷ 1.13 = 120."],
    tables=tax_tables,
    examples=[ex_tax(120, 13), ex_tax(65, 13), ex_tax(29.99, 13), ex_tax(1299, 13), ex_tax(25000, 13), ex_untax(50, 13), ex_untax(226, 13), ex_tax(100, 15)],
    faq=[("How do I add 13% to a price?", "Multiply it by 1.13. $80 × 1.13 = $90.40, which is $80 plus $10.40 tax. The 1 keeps the whole price and the 0.13 adds 13% of it."),
         ("How do I take 13% HST off a total?", "Divide by 1.13; do not subtract 13%. A total of $113 was 113 ÷ 1.13 = $100 before tax, while 113 minus 13% would wrongly give $98.31."),
         ("Why is subtracting 13% wrong?", "The tax was 13% of the smaller price, not of the total. Inside a total with tax, the tax is 13 ÷ 113 = about 11.5% of it."),
         ("How much HST is in a total?", "Multiply the total by 13 ÷ 113. For $200: 200 × 13 ÷ 113 = $23.01 tax, and $176.99 before tax."),
         ("How do I add 13% in my head?", "Take 10%, then 3% (three times 1%). For $60: 6 + 1.80 = 7.80, so the total is $67.80. For a quick guess, an eighth of the price (12.5%) is close."),
         ("I have several items. Do I add the tax to each one?", "Add up the prices first, then multiply once by 1.13. Taxing and rounding each item separately can end up a cent or two different."),
         ("A discount and 13% tax: which comes first?", "For the total it makes no difference: 20% off $100 and then tax is 100 × 0.80 × 1.13 = $90.40, and tax first is 100 × 1.13 × 0.80 = $90.40. Shops normally take the discount off first and tax the lower price."),
         ("Is everything in Ontario taxed at 13%?", "No. Basic groceries are taxed at 0% everywhere in Canada. For some things, such as printed books and children's clothing, Ontario gives its 8% part back at the till, so you pay 5%: type 5 as the rate for those.")],
    see=[("/vatcalculator", "VAT, GST and HST calculator (add or remove tax)"), ("/percentagecalculator/reverse-percentage-calculator", "Find the price before the percent"), ("/percentagecalculator/discount-calculator", "Discount"), ("/tip-calculator", "Tip calculator")],
))

KIND_JS = {"tax", "of", "whatpct", "change", "diff", "reverse", "discount", "pofp", "frac", "markup", "points", "tip", "avgpct", "grade", "between"}
RELATED_TOOLS = [("/tip-calculator", "Tip calculator"), ("/vatcalculator", "VAT calculator"),
                 ("/gradecalculator", "Grade calculator"), ("/compound-interest-calculator", "Compound interest calculator")]

CSS = """<style id="pcg-css">
.pcg-crumb {font-size:0.9em;margin:0.2em 0 0.8em;color:#555;}
.pcg-crumb a {color:#1479c7;font-weight:700;}
.pcg-answer {border-left:0.3em solid #1479c7;background:#eef6fd;padding:0.8em 1em;margin:0 0 1.2em;line-height:1.5;font-size:1.05em;}
.pcg-calc {border:0.1em solid #1479c7;border-radius:0.5em;padding:1em;margin:0 0 1.2em;}
.pcg-calc h2 {margin-top:0 !important;}
.pcg-tabs {display:flex;flex-wrap:wrap;gap:0.4em;margin:0 0 0.9em;}
.pcg-tab {flex:0 0 auto;padding:0.4em 0.8em;border:1px solid #b9cbe0;border-radius:999px;color:#1d5a91 !important;font-weight:700;font-size:0.9em;text-decoration:none !important;white-space:nowrap;}
.pcg-tab:hover {background:#eef6fd;}
.pcg-tab[aria-current] {background:#1479c7;border-color:#1479c7;color:#fff !important;}
.pcg-tab--all {border-style:dashed;}
.pcg-head {display:flex;align-items:center;justify-content:space-between;gap:0.5em;}
.pcg-arrows {display:flex;gap:0.4em;}
.pcg-arrow {display:flex;align-items:center;justify-content:center;width:2.2em;height:2.2em;border:1px solid #b9cbe0;border-radius:50%;color:#1d5a91 !important;font-size:1.3em;font-weight:700;text-decoration:none !important;line-height:1;}
.pcg-arrow:hover {background:#eef6fd;}
.pcg-arrow {cursor:pointer;background:transparent;font-family:inherit;padding:0;}
.pcg-arrow:disabled {opacity:0.35;cursor:default;}
.pcg-arrows {align-items:center;flex-wrap:wrap;justify-content:flex-end;}
.pcg-pos {font-size:0.85em;color:#555;min-width:6.5em;text-align:center;}
.pcg-btn {padding:0.4em 0.8em;border:1px solid #b9cbe0;border-radius:999px;background:transparent;color:#1d5a91;font-weight:700;font-size:0.9em;cursor:pointer;font-family:inherit;}
.pcg-btn:hover {background:#eef6fd;}
.pcg-list {margin:0.9em 0 0.2em;display:flex;flex-direction:column;gap:0.3em;}
.pcg-list-h {font-weight:700;font-size:0.95em;margin:0 0 0.2em;}
.pcg-li {text-align:left;padding:0.45em 0.7em;border:1px solid #dde6ef;border-radius:0.35em;background:transparent;cursor:pointer;font-family:inherit;font-size:0.95em;color:#333;white-space:pre-wrap;}
.pcg-li:hover {background:#eef6fd;}
.pcg-li[aria-current] {border-color:#1479c7;box-shadow:inset 0.25em 0 0 #1479c7;font-weight:700;}
.pcg-langs {font-size:0.88em;margin:0.2em 0 0.9em;line-height:1.6;color:#555;}
.pcg-langs a {color:#1479c7;}
html body.dark-mode .pcg-btn {color:#9fcbf2;border-color:#4a5868;}
html body.dark-mode .pcg-btn:hover, html body.dark-mode .pcg-li:hover {background:#2f3b48;}
html body.dark-mode .pcg-li {color:#e6e6e6;border-color:#3a3a3a;}
html body.dark-mode .pcg-pos, html body.dark-mode .pcg-langs {color:#c8c8c8;}
html body.dark-mode .pcg-arrow {color:#9fcbf2 !important;border-color:#4a5868;}
html body.dark-mode .pcg-arrow:hover {background:#2f3b48;}
html body.dark-mode .pcg-tab {color:#9fcbf2 !important;border-color:#4a5868;}
html body.dark-mode .pcg-tab:hover {background:#2f3b48;}
html body.dark-mode .pcg-tab[aria-current] {background:#1479c7;color:#fff !important;}
.pcg-row {display:flex;flex-wrap:wrap;gap:0.8em;align-items:flex-end;margin:0.6em 0;}
.pcg-row label {display:flex;flex-direction:column;gap:0.3em;font-size:0.95em;font-weight:700;flex:1 1 9em;}
.pcg-row input {font-size:1.15em;padding:0.45em 0.6em;border:1px solid #8aa9c7;border-radius:0.35em;width:100%;box-sizing:border-box;}
.pcg-out {font-size:1.35em;font-weight:700;margin:0.6em 0 0.2em;color:#0b4f88;min-height:1.4em;}
.pcg-steps {line-height:1.5;color:#444;min-height:1.5em;}
.pcg-open {display:inline-block;margin-top:0.8em;padding:0.65em 1.1em;background:#1479c7;color:#fff !important;font-weight:700;border-radius:0.4em;text-decoration:none !important;}
.pcg-open:hover {background:#0f5f9f;}
.pcg-note {font-size:0.9em;color:#555;margin-top:0.5em;line-height:1.4;}
.pcg-formula {font-family:Georgia,'Times New Roman',serif;font-size:1.2em;background:#f5f5f5;padding:0.6em 0.9em;border-radius:0.35em;display:inline-block;margin:0.3em 0 0.6em;}
.pcg-steps-list {list-style:decimal;margin:0.4em 0 0.4em 1.6em;line-height:1.5;}
.pcg-steps-list li {margin:0.25em 0;}
.pcg-ex {border-top:1px solid #dde6ef;padding:0.7em 0;line-height:1.5;}
.pcg-ex:first-of-type {border-top:0;}
.pcg-ex a {color:#1479c7;font-weight:700;font-size:0.92em;white-space:nowrap;}
.pcg-faq h3 {font-size:1.02em;margin:1em 0 0.3em;}
.pcg-faq p {line-height:1.5;}
.pcg-more {display:grid;grid-template-columns:repeat(auto-fill,minmax(14em,1fr));gap:0.5em;margin:0.6em 0;}
.pcg-more a {display:block;padding:0.55em 0.8em;border:1px solid #b9cbe0;border-radius:0.4em;color:#1d5a91;font-weight:700;text-decoration:none;}
.pcg-more a:hover {background:#eef6fd;}
.pcg-more a[aria-current] {background:#1479c7;color:#fff;border-color:#1479c7;}
.pcg-cta {text-align:center;margin:1.4em 0 0.6em;padding:1.1em;background:#eef6fd;border-radius:0.5em;line-height:1.5;}
.pcg-cta .pcg-open {font-size:1.1em;}
html body.dark-mode .pcg-answer, html body.dark-mode .pcg-cta {background:#1d2a36;}
html body.dark-mode .pcg-formula {background:#2a2a2a;}
html body.dark-mode .pcg-out {color:#9fcbf2;}
html body.dark-mode .pcg-steps, html body.dark-mode .pcg-note, html body.dark-mode .pcg-crumb {color:#c8c8c8;}
html body.dark-mode .pcg-row input {background:#1f1f1f;color:#eee;border-color:#4a5868;}
html body.dark-mode .pcg-more a {color:#9fcbf2;border-color:#4a5868;}
html body.dark-mode .pcg-more a:hover {background:#2f3b48;}
html body.dark-mode .pcg-more a[aria-current] {background:#1479c7;color:#fff !important;}
html body.dark-mode .pcg-ex {border-color:#3a3a3a;color:#e0e0e0;}
html body.dark-mode .pcg-cta, html body.dark-mode .pcg-row label {color:#e0e0e0;}
.pcg-tabs--more {align-items:center;margin-top:-0.4em;}
.pcg-more-l {font-size:0.85em;color:#555;font-weight:700;}
html body.dark-mode .pcg-more-l {color:#c8c8c8;}
.page-title[dir=rtl] {display:block;}
[dir=rtl] .pcg-answer {border-left:0;border-right:0.3em solid #1479c7;}
[dir=rtl] .pcg-steps-list {margin:0.4em 1.6em 0.4em 0;}
[dir=rtl] .pcg-li {text-align:right;}
[dir=rtl] .pcg-row input {direction:ltr;text-align:right;}
.pcg-scroll {max-height:27em;overflow:auto;border:1px solid #dde6ef;border-radius:0.35em;margin:0.6em 0;}
.pcg-t {width:100%;border-collapse:collapse;font-size:0.98em;color:#333;font-variant-numeric:tabular-nums;}
.pcg-t th {position:sticky;top:0;background:#eef6fd;color:#0b4f88;text-align:left;padding:0.5em 0.7em;font-weight:700;}
.pcg-t td {padding:0.42em 0.7em;border-top:1px solid #dde6ef;color:inherit;}
.pcg-t tr:hover td {background:#f5f9fd;}
.pcg-t a {color:#1479c7;}
.pcg-t b {color:#0b4f88;}
@media (max-width:480px) {.pcg-t {font-size:0.86em;} .pcg-t th, .pcg-t td {padding:0.42em 0.4em;}}
.pcg-chips {display:flex;flex-wrap:wrap;gap:0.4em;margin:0.2em 0 0.4em;}
.pcg-chips .pcg-btn[aria-pressed=true] {background:#1479c7;border-color:#1479c7;color:#fff;}
.pcg-two {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15em),1fr));gap:0.7em;margin:0.7em 0 0.4em;}
.pcg-two > div {border:1px solid #b9cbe0;border-radius:0.5em;padding:0.7em 0.9em;line-height:1.45;color:#444;}
.pcg-two h3 {font-size:0.95em;margin:0 0 0.2em;font-weight:700;color:#444;}
.pcg-two b {display:block;font-size:1.5em;color:#0b4f88;}
html body.dark-mode .pcg-scroll {border-color:#3a3a3a;}
html body.dark-mode .pcg-t {color:#e6e6e6;}
html body.dark-mode .pcg-t th {background:#26384a;color:#cfe5fa;}
html body.dark-mode .pcg-t td, html body.dark-mode .pcg-t td small {border-color:#3a3a3a;color:#e6e6e6 !important;}
html body.dark-mode .pcg-t tr:hover td {background:#2a333d;}
html body.dark-mode .pcg-t a, html body.dark-mode .pcg-t b, html body.dark-mode .pcg-two b {color:#9fcbf2;}
html body.dark-mode .pcg-two > div {border-color:#4a5868;color:#d8d8d8;}
html body.dark-mode .pcg-two h3 {color:#e6e6e6;}
/* 2026-12-04: chart (js/pc-kit.js), chart toggle + Fill window row, and Fill window itself */
.pcg-row .pck-w {display:block;width:100%;}
.pcg-chart {margin:0.7em 0 0.2em;}
.pcg-chart .pc-chart {background:#f3f7fb;}
.pcg-tools {display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:0.4em;margin:0 0 0.6em;}
.pcg-fill {font:inherit;font-size:0.9em;font-weight:700;padding:0.4em 0.9em;border:0;border-radius:999px;background:#1479c7;color:#fff;cursor:pointer;white-space:nowrap;}
.pcg-fill:hover {background:#0d5ea3;}
html body.dark-mode .pcg-fill {background:#6cb6f5;color:#111;}
.pcg-calc.pcg-filled {position:fixed;inset:0;z-index:2147483000;margin:0;border-radius:0;border:0;overflow:auto;box-sizing:border-box;padding:12px max(16px,3vw) 48px;background:#fff;font-size:1.15em;}
html body.dark-mode .pcg-calc.pcg-filled {background:#1a1a1a;}
.pcg-calc.pcg-filled .pcg-chart .pcc-bar {height:84px;}
html.pc-fill-on, html.pc-fill-on body {overflow:hidden;}
html.pc-fill-on ins.adsbygoogle[data-anchor-status], html.pc-fill-on .google-auto-placed {display:none !important;}
.pcg-faq p {line-height:1.5 !important;}
</style>"""


def e(s):
    return H.escape(s, quote=True)


def plain(s):
    return re.sub(r"<[^>]+>", "", s)


import percentage_guides_i18n as I18N
import build_percentage_translations as PT

EN_UI = dict(crumb_home="Percentage Calculator", calc="Calculator", formula="Formula", examples="Worked examples", questions="Questions",
             more="More percentage calculations", all_tab="All 10 &rarr;", open="Open in the Percentage Calculator &rarr;", open_short="Open in the calculator &rarr;",
             note="The {link} does this and nine other percentage calculations at once, shows each formula, and keeps your numbers for next time.",
             note_link="Percentage Calculator", all_link="Percentage Calculator (all 10 calculations)",
             cta="All ten percentage calculations on one page, with formulas, saved numbers and share links:", cta_btn="Go to the Percentage Calculator",
             tabs_label="Other percentage calculations", prev="Previous calculation", next="Next calculation", add="+ New", add_t="Add another calculation of this type",
             dele="Delete", dele_t="Delete this calculation", langs="Language", title_suffix="Percentage Calculator")
LANG_NAMES = {"en": "English", "es": "Español", "pt": "Português", "id": "Bahasa Indonesia", "fr": "Français", "de": "Deutsch",
              "hi": "हिन्दी", "vi": "Tiếng Việt", "tr": "Türkçe", "ja": "日本語", "ar": "العربية"}
LANG_ATTR = {"en": "en"}
for _c, _L in PT.LANGS.items():
    LANG_ATTR[_c] = _L["lang"]


iso, noiso = I18N.iso, I18N.noiso


def ctx(code):
    """Everything that differs per language."""
    if code == "en":
        return dict(code="en", main=MAIN, ui=EN_UI, fmt=fmt, cur=lambda x: "$" + fmt(x), js=None, rtl=False)
    L, T = PT.LANGS[code], I18N.LANGS[code]
    if L["dec"] == ",":
        th = " " if code == "fr" else "."
        sw = lambda t: t.replace(",", "\x00").replace(".", ",").replace("\x00", th)
    else:
        sw = lambda t: t                      # Hindi, Japanese, Arabic: 1,234.5 like English
    lf = lambda x: sw(fmt(x))
    return dict(code=code, main="/" + L["slug"], ui=T["ui"], fmt=lf, cur=lambda x: T["cur"].replace("{n}", sw(money(x))), js=T["js"], L=L, T=T,
                money=lambda x: sw(money(x)), rtl=bool(T.get("rtl")))


def guides_for(code):
    """The guides in this language: same kinds, numbers and order as GUIDES (translated pages: the first seven + "between")."""
    if code == "en":
        return GUIDES
    C = ctx(code); T = C["T"]; f = C["fmt"]; out = []
    for g in GUIDES:
        k = g["kind"]
        if k not in T["g"]:
            continue
        t = dict(T["g"][k]); t.update(kind=k, eq=g["eq"], default=g["default"], extra=g.get("extra", False))
        if g.get("deep"):
            t["deep"] = g["deep"]
        if k == "between":                             # three numbers per example: start (0%), end (100%), value
            qt, ht = T["ex"][k]; exs = []
            for a, b, x in g["triples"]:
                r = (x - a) / (b - a) * 100
                v = dict(a=f(a), b=f(b), x=f(x), xa=f(round(x - a, 10)), ba=f(b - a), r=f(round(r + 1e-12, 2)),
                         where=(" (%s)" % T["bw"][0]) if r < 0 else (" (%s)" % T["bw"][1]) if r > 100 else "")
                fill = lambda s_: re.sub(r"\{(\w+)\}", lambda m: v[m.group(1)], s_)
                exs.append((fill(qt), fill(ht), g["eq"], round(x - a, 10), round(b - a, 10)))
            t["examples"] = exs
            if C["rtl"]:
                for key in ("intro", "answer", "formula", "h1", "tab"):
                    t[key] = iso(t[key])
                t["labels"] = tuple(iso(x) for x in t["labels"])
                t["steps"] = [iso(s_) for s_ in t["steps"]]
                t["faq"] = [(iso(q), iso(a_)) for q, a_ in t["faq"]]
                t["examples"] = [(iso(q), iso(h_), eq, a, b) for q, h_, eq, a, b in exs]
            out.append(t)
            continue
        pairs = T.get("pairs", {}).get(k) or [(x[3], x[4]) for x in g["examples"]]
        if T.get("pairs", {}).get(k):
            t["default"] = pairs[0]                    # the calculator starts with this language's own first example (₹800, 800.000 ₫ ...)
        qt, ht = T["ex"][k]; exs = []
        for a, b in pairs:
            r = {"of": k_of, "pofp": k_of, "whatpct": k_whatpct, "change": k_change, "diff": k_diff, "reverse": k_reverse, "discount": k_discount}[k](a, b)
            v = dict(a=f(a), b=f(b), r=f(r), a100=f(a / 100), b100=f(b / 100), ab=f(a / b) if b else "", ratio=f((b - a) / a) if a else "",
                     gap=f(abs(a - b)), avg=f((a + b) / 2), pct=f(abs(r)), word=T["word"][0 if r > 0 else 1],
                     A=C["cur"](a), S=C["cur"](a * b / 100), R=C["cur"](r), sn=C["money"](a * b / 100), rn=C["money"](r))
            fill = lambda s: re.sub(r"\{(\w+)\}", lambda m: v[m.group(1)], s)
            exs.append((fill(qt), fill(ht), g["eq"], a, b))
        t["examples"] = exs
        if C["rtl"]:
            for key in ("intro", "answer", "formula", "h1", "tab"):
                t[key] = iso(t[key])
            t["labels"] = tuple(iso(x) for x in t["labels"])
            t["steps"] = [iso(s) for s in t["steps"]]
            t["faq"] = [(iso(q), iso(a_)) for q, a_ in t["faq"]]
            t["examples"] = [(iso(q), iso(h_), eq, a, b) for q, h_, eq, a, b in exs]
        out.append(t)
    return out


def raw(x):
    return fmt(x).replace(",", "")


def page_url(code, g):
    return "%s%s/%s" % (SITE, ctx(code)["main"], g["slug"])


def all_codes():
    return ["en"] + list(I18N.LANGS)


def alternates(kind):
    """hreflang links + the language menu of one guide (same kind in every language)."""
    urls = {c: page_url(c, x) for c in all_codes() for x in guides_for(c) if x["kind"] == kind}
    head = "".join('<link rel="alternate" hreflang="%s" href="%s" />' % (LANG_ATTR[c], u) for c, u in urls.items())
    head += '<link rel="alternate" hreflang="x-default" href="%s" />' % urls["en"]
    return head, urls


def more_links(C, G, cur):
    items = ['<a href="%s">%s</a>' % (C["main"], C["ui"]["all_link"])]
    for g in G:
        cur_attr = ' aria-current="page"' if g["slug"] == cur else ""
        items.append('<a href="%s/%s"%s>%s</a>' % (C["main"], g["slug"], cur_attr, e(g["h1"])))
    if C["code"] == "en":
        items += ['<a href="%s">%s</a>' % (u, t) for u, t in RELATED_TOOLS]
    return '<div class="pcg-more">%s</div>' % "".join(items)


def body(C, G, g, urls):
    U, M, f = C["ui"], C["main"], C["fmt"]
    a, b = g["default"][:2]
    la, lb = g["labels"][:2]
    lc = g["labels"][2] if len(g["labels"]) > 2 else None
    dv = lambda v: v if isinstance(v, str) else f(v)
    rtl = ' dir="rtl"' if C.get("rtl") else ""
    auto = ' dir="auto"' if C.get("rtl") else ""
    langs = " &middot; ".join(('<b>%s</b>' % LANG_NAMES[c]) if c == C["code"] else '<a href="%s" hreflang="%s" lang="%s">%s</a>' % (u.replace(SITE, ""), LANG_ATTR[c], LANG_ATTR[c], LANG_NAMES[c])
                              for c, u in urls.items())
    main_g = [x for x in G if not x.get("extra")]
    extra_g = [x for x in G if x.get("extra")]
    tab = lambda x: '<a class="pcg-tab" href="%s/%s"%s>%s</a>' % (M, x["slug"], ' aria-current="page"' if x["slug"] == g["slug"] else "", e(x["tab"]))
    prev_glyph, next_glyph = ("&rsaquo;", "&lsaquo;") if C.get("rtl") else ("&lsaquo;", "&rsaquo;")
    out = []
    out.append('<p class="page-description"%s><span class="pcg-crumb" style="display:block"><a href="%s">%s</a> &rsaquo; %s</span>%s</p>'
               % (rtl, M, U["crumb_home"], e(g["h1"]), e(g["intro"])))
    if len(urls) > 1:
        out.append('<p class="pcg-langs" aria-label="%s">&#127760; %s</p>' % (U["langs"], langs))
    out.append('<div id="main-content"%s>' % rtl)
    out.append('<p class="pcg-answer">%s</p>' % g["answer"])
    out.append('<div class="pcg-calc" data-kind="%s" data-eq="%d" data-main="%s">' % (g["kind"], g["eq"], M))
    out.append('<nav class="pcg-tabs" aria-label="%s">%s<a class="pcg-tab pcg-tab--all" href="%s">%s</a></nav>' % (U["tabs_label"], "".join(tab(x) for x in main_g), M, U["all_tab"]))
    if extra_g:
        out.append('<nav class="pcg-tabs pcg-tabs--more" aria-label="%s"><span class="pcg-more-l">%s</span>%s</nav>' % (U.get("more_guides", "More guides:").rstrip(": ：").strip(), U.get("more_guides", "More guides:"), "".join(tab(x) for x in extra_g)))
    out.append('<div class="pcg-head"><h2 class="header2 header2--top">%s</h2><span class="pcg-arrows">'
               '<button type="button" class="pcg-arrow pcg-prev" title="%s" aria-label="%s">%s</button><span class="pcg-pos"></span>'
               '<button type="button" class="pcg-arrow pcg-next" title="%s" aria-label="%s">%s</button>'
               '<button type="button" class="pcg-btn pcg-add" title="%s">%s</button><button type="button" class="pcg-btn pcg-del" title="%s" hidden>%s</button></span></div>'
               % (U["calc"], U["prev"], U["prev"], prev_glyph, U["next"], U["next"], next_glyph, U["add_t"], U["add"], U["dele_t"], U["dele"]))
    mode = "text" if g["kind"] == "avgpct" else "decimal"
    row = '<label>%s<input class="pcg-a" type="text" inputmode="%s" autocomplete="off" value="%s"></label>' % (e(la), mode, dv(a))
    if lb is not None:
        row += '<label>%s<input class="pcg-b" type="text" inputmode="%s" autocomplete="off" value="%s"></label>' % (e(lb), mode, dv(b))
    if lc is not None:
        row += '<label>%s<input class="pcg-c" type="text" inputmode="%s" autocomplete="off" value="%s"></label>' % (e(lc), mode, dv(g["default"][2]))
    out.append('<div class="pcg-row">%s</div>' % row)
    if g.get("chips"):
        out.append('<div class="pcg-chips" role="group" aria-label="%s">%s</div>' % (e(lb), "".join('<button type="button" class="pcg-btn" data-b="%s">%s</button>' % (raw(v), e(x)) for v, x in g["chips"])))
    out.append('<div class="pcg-out" aria-live="polite"%s></div><div class="pcg-steps"%s></div>' % (auto, auto))
    d_eq, d_a, d_b = g.get("deep") or (g["eq"], a, b)
    out.append('<a class="pcg-open" href="%s">%s</a>' % (deep2(M, d_eq, d_a, d_b), U["open"]))
    out.append('<div class="pcg-list" hidden></div>')
    out.append('<p class="pcg-note">%s</p>' % U["note"].replace("{link}", '<a class="link" href="%s">%s</a>' % (M, U["note_link"])))
    out.append('</div>')
    out.append('<div class="box-border"><h2 class="header2 header2--top">%s</h2><p class="pcg-formula">%s</p><ol class="pcg-steps-list">%s</ol>%s</div>'
               % (U["formula"], e(g["formula"]), "".join("<li>%s</li>" % e(s) for s in g["steps"]),
                  ('<p class="pcg-note">See also: %s</p>' % " &middot; ".join('<a class="link" href="%s">%s</a>' % (u, e(x)) for u, x in g["see"])) if g.get("see") else ""))
    if g.get("tables"):
        out.append(g["tables"]())
    exs = ['<div class="pcg-ex"><b>%s</b> %s <a href="%s">%s</a></div>' % (e(q), how, deep2(M, eq, xa, xb), U["open_short"]) for q, how, eq, xa, xb in g["examples"]]
    out.append('<div class="box-border"><h2 class="header2 header2--top">%s</h2>%s</div>' % (U["examples"], "".join(exs)))
    out.append('<div class="box-border pcg-faq"><h2 class="header2 header2--top">%s</h2>%s</div>'
               % (U["questions"], "".join("<h3>%s</h3><p class=\"sentence\">%s</p>" % (e(q), e(ans)) for q, ans in g["faq"])))
    out.append('<div class="box-border"><h2 class="header2 header2--top">%s</h2>%s</div>' % (U["more"], more_links(C, G, g["slug"])))
    out.append('<div class="pcg-cta">%s<br><a class="pcg-open" href="%s">%s</a></div>' % (U["cta"], M, U["cta_btn"]))
    out.append('</div>')
    return "".join(out)


def deep2(main, eq, a, b):
    return "%s?eq=%d&amp;a=%s&amp;b=%s" % (main, eq, raw(a), raw(b))


def jsonld(C, g, url):
    U = C["ui"]
    graph = [
        {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": ans}} for q, ans in g["faq"]]},
        {"@type": "HowTo", "name": g["h1"], "description": plain(g["answer"]),
         "step": [{"@type": "HowToStep", "position": i + 1, "text": s} for i, s in enumerate(g["steps"])]},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": U["crumb_home"], "item": SITE + C["main"]},
            {"@type": "ListItem", "position": 2, "name": g["h1"], "item": url}]},
        {"@type": "WebPage", "name": g["title"], "url": url, "inLanguage": LANG_ATTR[C["code"]],
         "isPartOf": {"@type": "WebApplication", "name": U["crumb_home"], "url": SITE + C["main"]}},
    ]
    return '<script type="application/ld+json">%s</script>' % noiso(json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False)).replace("</", "<\\/")


def build(shell, code, g):
    assert g["kind"] in KIND_JS
    C = ctx(code); G = guides_for(code)
    h = shell
    old_url = "https://mes.fm/percentagecalculator/how-do-you-calculate-percentages"
    url = page_url(code, g)
    title_doc = "%s | %s" % (g["title"], C["ui"]["title_suffix"])
    alt_head, urls = alternates(g["kind"])

    def rep(pat, new, n=1, flags=0):
        nonlocal h
        h, c = re.subn(pat, lambda m: new, h, flags=flags)
        assert c == n, (code, g["slug"], pat[:60], c)

    rep(re.escape(old_url), url, 2)
    rep(r"<title>[^<]*</title>", "<title>%s</title>" % e(title_doc))
    rep(r'<meta property="og:title" content="[^"]*" />', '<meta property="og:title" content="%s" />' % e(g["title"]))
    rep(r'<meta name="twitter:title" content="[^"]*">', '<meta name="twitter:title" content="%s">' % e(g["title"]))
    rep(r'<meta name="twitter:image:alt" content="[^"]*">', '<meta name="twitter:image:alt" content="%s">' % e(g["title"]))
    rep(r'<meta property="og:description" content="[^"]*" />', '<meta property="og:description" content="%s" />' % e(g["desc"]))
    rep(r'<meta name="description" content="[^"]*">', '<meta name="description" content="%s">' % e(g["desc"]))
    rep(r'<meta name="twitter:description" content="[^"]*">', '<meta name="twitter:description" content="%s">' % e(g["desc"]))
    rep(r"<!-- Mirrored from [^>]*-->\s*", "", 2)
    rep(r"<!-- Added by HTTrack -->.*?<!-- /Added by HTTrack -->", '<meta charset="utf-8">')
    rep(r'<html lang="en">', '<html lang="%s">' % LANG_ATTR[code])
    if code != "en":
        L = C["L"]
        rep(r'<p class="calculator-title">MES Percentage Calculator</p>', '<p class="calculator-title">%s</p>' % L["brand"])
        rep(r'<p class="tag-line">[^<]*</p>', '<p class="tag-line">%s</p>' % L["tag"])
        h = h.replace('<meta property="og:url" content="%s" />' % url, '<meta property="og:url" content="%s" /><meta property="og:locale" content="%s" />' % (url, L["locale"]), 1)
    js_d = dict(C["js"], **PT.KIT_JS[code]) if C["js"] else None
    js = '<script>window.PCG_I18N = %s;</script>' % json.dumps(js_d, ensure_ascii=False) if js_d else ""
    rep(r"</head>", CSS + alt_head + jsonld(C, g, url) + "</head>")
    rep(r'<h1 class="page-title">.*?</div>(?=\s*<!-- PC \(Responsive/Rectangle\) Matched Content -->)',
        '<h1 class="page-title"%s>%s</h1>%s' % (' dir="rtl"' if C.get("rtl") else "", e(g["h1"]), body(C, G, g, urls)), 1, re.S)
    h = h.replace("<!-- /MES-BOTTOM-AD-JS --></body>", '<!-- /MES-BOTTOM-AD-JS -->%s<script src="/percentagecalculator/js/pc-kit.js?v=8" defer></script><script src="/percentagecalculator/js/guides.js?v=8" defer></script></body>' % js, 1)
    assert "guides.js" in h
    h = h.replace("<!DOCTYPE html>", "<!DOCTYPE html><!-- GENERATED by build_percentage_guides.py: do not edit by hand -->", 1)
    return h


def out_path(code, g):
    folder = PC if code == "en" else ROOT / "mes.fm" / PT.LANGS[code]["slug"]
    return folder / (g["slug"] + ".html")


def main():
    apply = "--apply" in sys.argv
    shell = SHELL.read_text(encoding="utf-8")
    for code in all_codes():
        for g in guides_for(code):
            out = out_path(code, g)
            new = build(shell, code, g)
            old = out.read_text(encoding="utf-8") if out.exists() else None
            state = "unchanged" if old == new else ("new" if old is None else "changed")
            print("%-3s %-40s %s (%d bytes)" % (code, g["slug"], state, len(new)))
            if apply and old != new:
                out.write_text(new, encoding="utf-8")
    if not apply:
        print("dry run: pass --apply to write")


if __name__ == "__main__":
    main()
