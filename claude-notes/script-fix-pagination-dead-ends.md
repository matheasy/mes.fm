# script-fix-pagination-dead-ends

- `fix_pagination_dead_ends.py` -- Previous / Next Page buttons (and `<link rel=next|prev>`) pointing at pages that don't exist: the paginated bmicalculator/sports "Top 10 ... Player BMI" articles' last page offered "Next Page" -> `/3` or `/4`, and page 2's "Previous Page" -> `<article>/1` (page 1 is the article page itself). `/1` Previous becomes the parent page when it exists, any other dead button is removed (5 pages, 10 links). Cleanurls aware; idempotent; **dry-runs by default (`-v`), `--apply` writes.**
