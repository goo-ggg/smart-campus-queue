#!/usr/bin/env bash
# يستورد الفرق الأربع من data/year{1..4}.xlsx
set -e
for y in 1 2 3 4; do python -m scripts.import_students data/year$y.xlsx $y; done
