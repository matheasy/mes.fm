#!/usr/bin/env python3.14
"""MES Simulators: www/ is made by app-bundles/phone.py (config: app-bundles/simulators/). Then npx cap sync."""
import subprocess
from pathlib import Path

subprocess.run(["python3.14", str(Path(__file__).resolve().parent.parent / "app-bundles" / "phone.py"), "simulators"], check=True)
