# scripts-general

Run any of them with `python3 <script>.py` from anywhere (they resolve the repo root themselves). They print a
per-file report; read the output rather than assuming success — `fix_broken_internal_links.py` additionally needs
`--apply` to write anything, and reading its dry run first is the point.

Note that other agent sessions sometimes have a repo-wide pass of their own sitting uncommitted in this same working
tree. Before committing one of these, compare `git status --porcelain | wc -l` against the file count your script
reported; if there is a large gap, stage only your own paths rather than `git add -A`.
