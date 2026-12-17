# Makes the password-protected test files for tool_apps_src/excel-tests.js (MESXLCrypt).
# Needs a venv with msoffcrypto-tool + openpyxl:  ~/.cache/mes-office-venv/bin/python make_encrypted.py
# agile.xlsx    = Agile encryption (what Excel 2010+ writes), password "Secret-123"
# standard.docx = Standard encryption (Excel / Word 2007), password "Password1234_", from msoffcrypto-tool's own test inputs
import io, os, urllib.request, msoffcrypto, msoffcrypto.format.ooxml, openpyxl
here = os.path.dirname(os.path.abspath(__file__))
wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Secret"
ws["A1"] = "Name"; ws["B1"] = "Amount"; ws["A2"] = "Kiwi"; ws["B2"] = 42; ws["A3"] = "Mango"; ws["B3"] = 7.5; ws["B4"] = "=SUM(B2:B3)"
plain = io.BytesIO(); wb.save(plain); plain.seek(0)
with open(os.path.join(here, "agile.xlsx"), "wb") as out:
    msoffcrypto.format.ooxml.OOXMLFile(plain).encrypt("Secret-123", out)
url = "https://raw.githubusercontent.com/nolze/msoffcrypto-tool/master/tests/inputs/ecma376standard_password.docx"
with urllib.request.urlopen(url) as r, open(os.path.join(here, "standard.docx"), "wb") as out:
    out.write(r.read())
# the decrypted copies, to compare with
for name, pw in (("agile.xlsx", "Secret-123"), ("standard.docx", "Password1234_")):
    f = msoffcrypto.OfficeFile(open(os.path.join(here, name), "rb")); f.load_key(password=pw)
    dec = io.BytesIO(); f.decrypt(dec)
    open(os.path.join(here, name + ".plain"), "wb").write(dec.getvalue())
