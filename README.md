[![make.fun](https://make.fun/badge/tiny-spreadsheet-01-run-20261201.svg)](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201)
[![rank](https://make.fun/badge/tiny-spreadsheet-01-run-20261201/meviusorg5799/tiny-spreadsheet-dec2/rank.svg)](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201)
[![reward](https://make.fun/badge/tiny-spreadsheet-01-run-20261201/meviusorg5799/tiny-spreadsheet-dec2/reward.svg)](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201)

# Tiny Spreadsheet

Entry for the make.fun bounty [Build a tiny spreadsheet, 1 December 2026](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201).

A from-scratch evaluator for make.fun's published formula subset (SPEC.md
version 1): references and ranges (relative and absolute), arithmetic,
percent, comparison and concatenation, IF, SUM, AVERAGE, MIN, MAX, COUNT,
VLOOKUP, INDEX, MATCH, CONCAT, LEFT, RIGHT, LEN, and DATE/YEAR/MONTH/DAY
over Excel date serials — with the spec's coercions (text to number,
booleans, blanks, fifteen-digit number text, case-folded comparison,
number < text < boolean ordering), its errors (#DIV/0!, #VALUE!, #REF!,
#NAME?, #N/A, #NUM!, first error met spreads), and #CIRC! for every cell
on a circular reference, detected over the static reference graph.

Layout: `main.ts` (instance IO), `parser.ts` (lexer + recursive-descent
parser), `evaluator.ts` (workbook, cycle detection, operators),
`functions.ts` (the function library), `values.ts` (values and coercions),
`dates.ts` (serial conversion). Node 22, standard library only,
deterministic: two runs on the same set write byte-identical answers.

Run locally:

```
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Practice score (kit practice set, 10 instances, 801 formula cells):
this entry **801/801 cells exact, 10/10 instances, 10000/10000 points**;
house baseline plain-eval 1.0.0: 727/801 cells exact, 3/10 instances,
3000/10000 points.
