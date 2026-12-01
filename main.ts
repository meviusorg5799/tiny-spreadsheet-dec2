// Tiny spreadsheet entry for make.fun bounty tiny-spreadsheet-01-run-20261201.
// Reads every /input/<id>/workbook.txt, evaluates its formula cells under
// the published subset (SPEC.md version 1), and writes
// /output/<id>/values.txt. Outside the grader the roots come from
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR, matching the kit starter's
// convention. Deterministic: no randomness, no wall-clock reads.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluateWorkbook } from './evaluator.ts';

const inputRoot = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

for (const id of readdirSync(inputRoot).sort()) {
  const workbook = readFileSync(join(inputRoot, id, 'workbook.txt'), 'utf8');
  const answers = evaluateWorkbook(workbook);
  mkdirSync(join(outputRoot, id), { recursive: true });
  const text = answers.map(([ref, value]) => ref + '\t' + value + '\n').join('');
  writeFileSync(join(outputRoot, id, 'values.txt'), text, 'utf8');
}
