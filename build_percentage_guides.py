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
                fmt(a), fmt(b), fmt(a * b / 100), fmt(a), fmt(a * b / 100), fmt(r), fmt(a), fmt(1 - b / 100)), 10, a, b)


def ex_pofp(a, b):
    r = k_of(a, b)
    return ("What is %s%% of %s%%?" % (fmt(a), fmt(b)),
            "%s ÷ 100 × %s%% = %s × %s%% = <b>%s%%</b>." % (fmt(a), fmt(b), fmt(a / 100), fmt(b), fmt(r)), 2, a, b)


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
]

KIND_JS = {"of", "whatpct", "change", "diff", "reverse", "discount", "pofp"}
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
html body.dark-mode .pcg-more a[aria-current] {background:#1479c7;color:#fff;}
html body.dark-mode .pcg-ex {border-color:#3a3a3a;}
</style>"""


def e(s):
    return H.escape(s, quote=True)


def plain(s):
    return re.sub(r"<[^>]+>", "", s)


def more_links(cur):
    items = ['<a href="%s">Percentage Calculator (all 10 calculations)</a>' % MAIN]
    for g in GUIDES:
        cur_attr = ' aria-current="page"' if g["slug"] == cur else ""
        items.append('<a href="%s/%s"%s>%s</a>' % (MAIN, g["slug"], cur_attr, e(g["h1"])))
    items += ['<a href="%s">%s</a>' % (u, t) for u, t in RELATED_TOOLS]
    return '<div class="pcg-more">%s</div>' % "".join(items)


def body(g):
    url = "%s%s/%s" % (SITE, MAIN, g["slug"])
    a, b = g["default"]
    la, lb = g["labels"]
    out = []
    out.append('<p class="page-description"><span class="pcg-crumb" style="display:block"><a href="%s">Percentage Calculator</a> &rsaquo; %s</span>%s</p>'
               % (MAIN, e(g["h1"]), e(g["intro"])))
    out.append('<div id="main-content">')
    out.append('<p class="pcg-answer">%s</p>' % g["answer"])
    out.append('<div class="pcg-calc" data-kind="%s" data-eq="%d">' % (g["kind"], g["eq"]))
    out.append('<nav class="pcg-tabs" aria-label="Other percentage calculations">%s<a class="pcg-tab pcg-tab--all" href="%s">All 10 &rarr;</a></nav>' % ("".join(
        '<a class="pcg-tab" href="%s/%s"%s>%s</a>' % (MAIN, x["slug"], ' aria-current="page"' if x["slug"] == g["slug"] else "", e(x["tab"])) for x in GUIDES), MAIN))
    i = [x["slug"] for x in GUIDES].index(g["slug"]); pv, nx = GUIDES[i - 1], GUIDES[(i + 1) % len(GUIDES)]
    out.append('<div class="pcg-head"><h2 class="header2 header2--top">Calculator</h2><span class="pcg-arrows">'
               '<a class="pcg-arrow" href="%s/%s" title="Previous: %s" aria-label="Previous calculation: %s">&lsaquo;</a>'
               '<a class="pcg-arrow" href="%s/%s" title="Next: %s" aria-label="Next calculation: %s">&rsaquo;</a></span></div>'
               % (MAIN, pv["slug"], e(pv["tab"]), e(pv["tab"]), MAIN, nx["slug"], e(nx["tab"]), e(nx["tab"])))
    out.append('<div class="pcg-row"><label>%s<input class="pcg-a" type="text" inputmode="decimal" autocomplete="off" value="%s"></label>'
               '<label>%s<input class="pcg-b" type="text" inputmode="decimal" autocomplete="off" value="%s"></label></div>' % (e(la), fmt(a), e(lb), fmt(b)))
    out.append('<div class="pcg-out" aria-live="polite"></div><div class="pcg-steps"></div>')
    out.append('<a class="pcg-open" href="%s">Open in the Percentage Calculator &rarr;</a>' % deep(g["eq"], fmt(a).replace(",", ""), fmt(b).replace(",", "")))
    out.append('<p class="pcg-note">The <a class="link" href="%s">Percentage Calculator</a> does this and nine other percentage calculations at once, shows each formula, and keeps your numbers for next time.</p>' % MAIN)
    out.append('</div>')
    out.append('<div class="box-border"><h2 class="header2 header2--top">Formula</h2><p class="pcg-formula">%s</p><ol class="pcg-steps-list">%s</ol></div>'
               % (e(g["formula"]), "".join("<li>%s</li>" % e(s) for s in g["steps"])))
    exs = []
    for q, how, eq, xa, xb in g["examples"]:
        exs.append('<div class="pcg-ex"><b>%s</b> %s <a href="%s">Open in the calculator &rarr;</a></div>'
                   % (e(q), how, deep(eq, fmt(xa).replace(",", ""), fmt(xb).replace(",", ""))))
    out.append('<div class="box-border"><h2 class="header2 header2--top">Worked examples</h2>%s</div>' % "".join(exs))
    out.append('<div class="box-border pcg-faq"><h2 class="header2 header2--top">Questions</h2>%s</div>'
               % "".join("<h3>%s</h3><p class=\"sentence\">%s</p>" % (e(q), e(ans)) for q, ans in g["faq"]))
    out.append('<div class="box-border"><h2 class="header2 header2--top">More percentage calculations</h2>%s</div>' % more_links(g["slug"]))
    out.append('<div class="pcg-cta">All ten percentage calculations on one page, with formulas, saved numbers and share links:<br>'
               '<a class="pcg-open" href="%s">Go to the Percentage Calculator</a></div>' % MAIN)
    out.append('</div>')
    return "".join(out)


def jsonld(g):
    url = "%s%s/%s" % (SITE, MAIN, g["slug"])
    graph = [
        {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": ans}} for q, ans in g["faq"]]},
        {"@type": "HowTo", "name": g["h1"], "description": plain(g["answer"]),
         "step": [{"@type": "HowToStep", "position": i + 1, "text": s} for i, s in enumerate(g["steps"])]},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Percentage Calculator", "item": SITE + MAIN},
            {"@type": "ListItem", "position": 2, "name": g["h1"], "item": url}]},
        {"@type": "WebPage", "name": g["title"], "url": url, "isPartOf": {"@type": "WebApplication", "name": "Percentage Calculator", "url": SITE + MAIN}},
    ]
    return '<script type="application/ld+json">%s</script>' % json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/")


def build(shell, g):
    assert g["kind"] in KIND_JS
    h = shell
    old_url = "https://mes.fm/percentagecalculator/how-do-you-calculate-percentages"
    url = "%s%s/%s" % (SITE, MAIN, g["slug"])
    title_doc = "%s | Percentage Calculator" % g["title"]

    def rep(pat, new, n=1, flags=0):
        nonlocal h
        h, c = re.subn(pat, lambda m: new, h, flags=flags)
        assert c == n, (g["slug"], pat[:60], c)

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
    rep(r"</head>", CSS + jsonld(g) + "</head>")
    rep(r'<h1 class="page-title">.*?</div>(?=\s*<!-- PC \(Responsive/Rectangle\) Matched Content -->)',
        '<h1 class="page-title">%s</h1>%s' % (e(g["h1"]), body(g)), 1, re.S)
    h = h.replace("<!-- /MES-BOTTOM-AD-JS --></body>", '<!-- /MES-BOTTOM-AD-JS --><script src="/percentagecalculator/js/guides.js?v=1" defer></script></body>', 1)
    assert "guides.js" in h
    h = h.replace("<!DOCTYPE html>", "<!DOCTYPE html><!-- GENERATED by build_percentage_guides.py: do not edit by hand -->", 1)
    return h


def main():
    apply = "--apply" in sys.argv
    shell = SHELL.read_text(encoding="utf-8")
    for g in GUIDES:
        out = PC / (g["slug"] + ".html")
        new = build(shell, g)
        old = out.read_text(encoding="utf-8") if out.exists() else None
        state = "unchanged" if old == new else ("new" if old is None else "changed")
        print("%-40s %s (%d bytes)" % (g["slug"], state, len(new)))
        if apply and old != new:
            out.write_text(new, encoding="utf-8")
    if not apply:
        print("dry run: pass --apply to write")


if __name__ == "__main__":
    main()
