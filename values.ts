// Cell values and the spec's coercions.
// A value is a number, a string, a boolean, an error object {err: code},
// or null for blank. Errors are frozen singletons so identity checks hold.

const CODES = ['#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#N/A', '#NUM!', '#CIRC!'];
const ERRORS = {};
for (const code of CODES) ERRORS[code] = Object.freeze({ err: code });

export const makeError = (code) => ERRORS[code];
export const isError = (v) => v !== null && typeof v === 'object' && typeof v.err === 'string';

const NUMERIC_TEXT = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(%?)\s*$/;

// To number: numbers stand, TRUE is 1, FALSE 0, blank 0, numeric text
// (optionally signed, fractional, exponential, %-suffixed) converts,
// anything else is #VALUE!. Errors pass through untouched.
export function toNumber(v) {
  if (typeof v === 'number') return v;
  if (v === null) return 0;
  if (isError(v)) return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const m = NUMERIC_TEXT.exec(v);
  if (m === null) return makeError('#VALUE!');
  const n = Number(m[1]);
  return m[2] === '%' ? n / 100 : n;
}

// To text: text stands, blank is empty, booleans spell out, numbers use
// fifteen significant digits with trailing zeros dropped.
export function toText(v) {
  if (typeof v === 'string') return v;
  if (v === null) return '';
  if (isError(v)) return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (v === 0) return '0';
  return String(Number(v.toPrecision(15)));
}

// To boolean (IF's condition): booleans stand, nonzero numbers are TRUE,
// blank is FALSE, the words TRUE/FALSE in any case convert, rest #VALUE!.
export function toBoolean(v) {
  if (typeof v === 'boolean') return v;
  if (isError(v)) return v;
  if (v === null) return false;
  if (typeof v === 'number') return v !== 0;
  const up = v.toUpperCase();
  if (up === 'TRUE') return true;
  if (up === 'FALSE') return false;
  return makeError('#VALUE!');
}

const typeRank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);

// Comparison order: a blank takes the other side's type (0, "", FALSE);
// across types number < text < boolean; text folds case then compares by
// UTF-16 code units; FALSE < TRUE. Returns -1, 0 or 1.
export function compareValues(a, b) {
  if (a === null || b === null) {
    if (a === null && b === null) return 0;
    if (a === null) a = typeof b === 'number' ? 0 : typeof b === 'string' ? '' : false;
    else b = typeof a === 'number' ? 0 : typeof a === 'string' ? '' : false;
  }
  const ra = typeRank(a);
  const rb = typeRank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 1) {
    const la = a.toLowerCase();
    const lb = b.toLowerCase();
    return la < lb ? -1 : la > lb ? 1 : 0;
  }
  const x = Number(a);
  const y = Number(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function sameKind(a, b) {
  return a !== null && b !== null && !isError(a) && !isError(b) && typeRank(a) === typeRank(b);
}

// values.txt spelling of a finished value.
export function formatValue(v) {
  if (isError(v)) return v.err;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === null) return '0';
  return String(v === 0 ? 0 : v);
}
