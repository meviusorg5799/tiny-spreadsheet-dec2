// The spec's function library. Each function receives the raw argument
// trees so reference arguments can be read as cells (row-major) while
// value arguments are evaluated. Checks run in the spec's stated order and
// the first error met wins, except where a rule says errors are skipped
// (COUNT, and the lookup's candidate scan).

import { isError, makeError, toNumber, toText, toBoolean, compareValues, sameKind } from './values.ts';
import { daysFromCivil, civilFromDays, EPOCH_DAY, SERIAL_MIN, SERIAL_MAX } from './dates.ts';

export function buildFunctions(ctx) {
  const { evaluate, cellValue, rectOf, cellsOf, finiteOrNum } = ctx;
  const arity = (args, lo, hi) => args.length >= lo && args.length <= hi;
  const whole = (v) => (isError(v) ? v : Math.trunc(v));

  // Numbers read by SUM/AVERAGE/MIN/MAX: a reference contributes its
  // numeric cells (first error inside stops everything), any other
  // argument is coerced to a number.
  function gatherNumbers(args) {
    const out = [];
    for (const a of args) {
      const q = rectOf(a);
      if (q !== null) {
        for (const v of cellsOf(q)) {
          if (isError(v)) return v;
          if (typeof v === 'number') out.push(v);
        }
      } else {
        const v = toNumber(evaluate(a));
        if (isError(v)) return v;
        out.push(v);
      }
    }
    return out;
  }

  // Position of value v in list by match type: 0 exact, 1 last at-or-below
  // (stopping at the first above), -1 last at-or-above (stopping at the
  // first below). Blank, error and other-type cells never match.
  function lookup(v, list, type) {
    let found = -1;
    for (let k = 0; k < list.length; k++) {
      const x = list[k];
      if (!sameKind(x, v)) continue;
      const o = compareValues(x, v);
      if (type === 0) {
        if (o === 0) return k;
      } else if (type === 1 ? o <= 0 : o >= 0) {
        found = k;
      } else {
        break;
      }
    }
    return found;
  }

  function side(args, fromLeft) {
    if (!arity(args, 1, 2)) return makeError('#VALUE!');
    const t = toText(evaluate(args[0]));
    if (isError(t)) return t;
    const n = args.length === 2 ? whole(toNumber(evaluate(args[1]))) : 1;
    if (isError(n)) return n;
    if (n < 0) return makeError('#VALUE!');
    if (fromLeft) return t.slice(0, n);
    return n === 0 ? '' : t.slice(-n);
  }

  function datePart(args, which) {
    if (!arity(args, 1, 1)) return makeError('#VALUE!');
    let n = toNumber(evaluate(args[0]));
    if (isError(n)) return n;
    n = Math.floor(n);
    if (n < SERIAL_MIN || n > SERIAL_MAX) return makeError('#NUM!');
    return civilFromDays(n + EPOCH_DAY)[which];
  }

  const fns = new Map();

  fns.set('SUM', (args) => {
    const xs = gatherNumbers(args);
    if (isError(xs)) return xs;
    let s = 0;
    for (const x of xs) s += x;
    return finiteOrNum(s);
  });

  fns.set('AVERAGE', (args) => {
    const xs = gatherNumbers(args);
    if (isError(xs)) return xs;
    if (xs.length === 0) return makeError('#DIV/0!');
    let s = 0;
    for (const x of xs) s += x;
    return finiteOrNum(s / xs.length);
  });

  fns.set('MIN', (args) => {
    const xs = gatherNumbers(args);
    if (isError(xs)) return xs;
    let m = xs.length === 0 ? 0 : xs[0];
    for (const x of xs) if (x < m) m = x;
    return m;
  });

  fns.set('MAX', (args) => {
    const xs = gatherNumbers(args);
    if (isError(xs)) return xs;
    let m = xs.length === 0 ? 0 : xs[0];
    for (const x of xs) if (x > m) m = x;
    return m;
  });

  fns.set('COUNT', (args) => {
    let n = 0;
    for (const a of args) {
      const q = rectOf(a);
      if (q !== null) {
        for (const v of cellsOf(q)) if (typeof v === 'number') n++;
        continue;
      }
      const v = evaluate(a);
      if (typeof v === 'number' || typeof v === 'boolean') n++;
      else if (typeof v === 'string' && !isError(toNumber(v))) n++;
    }
    return n;
  });

  fns.set('IF', (args) => {
    if (!arity(args, 2, 3)) return makeError('#VALUE!');
    const c = toBoolean(evaluate(args[0]));
    if (isError(c)) return c;
    if (c) return evaluate(args[1]);
    return args.length === 3 ? evaluate(args[2]) : false;
  });

  fns.set('VLOOKUP', (args) => {
    if (!arity(args, 3, 4)) return makeError('#VALUE!');
    const v = evaluate(args[0]);
    if (isError(v)) return v;
    if (v === null) return makeError('#N/A');
    const q = rectOf(args[1]);
    if (q === null) return makeError('#VALUE!');
    const col = whole(toNumber(evaluate(args[2])));
    if (isError(col)) return col;
    const approx = args.length === 4 ? toBoolean(evaluate(args[3])) : true;
    if (isError(approx)) return approx;
    if (col < 1) return makeError('#VALUE!');
    if (col > q.c2 - q.c1 + 1) return makeError('#REF!');
    const keys = cellsOf({ c1: q.c1, r1: q.r1, c2: q.c1, r2: q.r2 });
    const k = lookup(v, keys, approx ? 1 : 0);
    if (k < 0) return makeError('#N/A');
    return cellValue(q.c1 + col - 1, q.r1 + k);
  });

  fns.set('INDEX', (args) => {
    if (!arity(args, 2, 3)) return makeError('#VALUE!');
    const q = rectOf(args[0]);
    if (q === null) return makeError('#VALUE!');
    let row = whole(toNumber(evaluate(args[1])));
    if (isError(row)) return row;
    let col = 1;
    if (args.length === 3) {
      col = whole(toNumber(evaluate(args[2])));
      if (isError(col)) return col;
    } else if (q.r1 === q.r2 && q.c2 > q.c1) {
      col = row;
      row = 1;
    }
    if (row < 1 || col < 1) return makeError('#VALUE!');
    if (row > q.r2 - q.r1 + 1 || col > q.c2 - q.c1 + 1) return makeError('#REF!');
    return cellValue(q.c1 + col - 1, q.r1 + row - 1);
  });

  fns.set('MATCH', (args) => {
    if (!arity(args, 2, 3)) return makeError('#VALUE!');
    const v = evaluate(args[0]);
    if (isError(v)) return v;
    if (v === null) return makeError('#N/A');
    const q = rectOf(args[1]);
    if (q === null) return makeError('#VALUE!');
    let type = 1;
    if (args.length === 3) {
      type = whole(toNumber(evaluate(args[2])));
      if (isError(type)) return type;
      type = Math.sign(type);
    }
    if (q.r1 !== q.r2 && q.c1 !== q.c2) return makeError('#N/A');
    const k = lookup(v, cellsOf(q), type);
    return k < 0 ? makeError('#N/A') : k + 1;
  });

  fns.set('CONCAT', (args) => {
    let s = '';
    for (const a of args) {
      const q = rectOf(a);
      const values = q !== null ? cellsOf(q) : [evaluate(a)];
      for (const v of values) {
        const t = toText(v);
        if (isError(t)) return t;
        s += t;
      }
    }
    return s;
  });

  fns.set('LEFT', (args) => side(args, true));
  fns.set('RIGHT', (args) => side(args, false));

  fns.set('LEN', (args) => {
    if (!arity(args, 1, 1)) return makeError('#VALUE!');
    const t = toText(evaluate(args[0]));
    return isError(t) ? t : t.length;
  });

  fns.set('DATE', (args) => {
    if (!arity(args, 3, 3)) return makeError('#VALUE!');
    const parts = [];
    for (const a of args) {
      const x = whole(toNumber(evaluate(a)));
      if (isError(x)) return x;
      parts.push(x);
    }
    const [year, month, day] = parts;
    if (year < 1900 || year > 9999) return makeError('#NUM!');
    const totalMonths = year * 12 + (month - 1);
    const yy = Math.floor(totalMonths / 12);
    const serial = daysFromCivil(yy, totalMonths - yy * 12 + 1, 1) + (day - 1) - EPOCH_DAY;
    if (serial < SERIAL_MIN || serial > SERIAL_MAX) return makeError('#NUM!');
    return serial;
  });

  fns.set('YEAR', (args) => datePart(args, 0));
  fns.set('MONTH', (args) => datePart(args, 1));
  fns.set('DAY', (args) => datePart(args, 2));

  return fns;
}
