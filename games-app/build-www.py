#!/usr/bin/env python3.14
"""MES Games: www/ is made by app-bundles/phone.py (config: app-bundles/games/). Then npx cap sync."""
import subprocess
from pathlib import Path

subprocess.run(["python3.14", str(Path(__file__).resolve().parent.parent / "app-bundles" / "phone.py"), "games"], check=True)
