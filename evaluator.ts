// Workbook evaluation: cell storage, circular-reference detection over the
// static reference graph, and the recursive evaluator with the spec's
// operators. Function implementations live in functions.ts and receive
// their helpers through a context object built here.

import { parseFormula, collectRefs } from './parser.ts';
import { isError, makeError, toNumber, toText, compareValues, formatValue } from './values.ts';
import { buildFunctions } from './functions.ts';

const cellKey = (col, row) => row * 32 + col;

export function constantOf(content) {
  if (content.startsWith("'")) return content.slice(1);
  if (content === 'TRUE') return true;
  if (content === 'FALSE') return false;
  if (/^-?\d+(\.\d+)?$/.test(content)) return Number(content);
  return content;
}

export function parseWorkbook(text) {
  const cells = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    const tab = line.indexOf('\t');
    const m = /^([A-Z])([1-9]\d{0,2})$/.exec(tab < 0 ? '' : line.slice(0, tab));
    if (m === null) throw new Error('workbook line is not <ref>\\t<content>: ' + JSON.stringify(line.slice(0, 40)));
    cells.push({ ref: m[0], col: m[1].charCodeAt(0) - 64, row: Number(m[2]), content: line.slice(tab + 1) });
  }
  return cells;
}

// A formula cell is circular when it can reach itself along reference
// edges. Sheets hold at most a few hundred cells, so a plain reachability
// walk per formula cell is exact and deterministic.
function findCircular(formulaCells, deps) {
  const circular = new Set();
  for (const start of formulaCells) {
    const seen = new Set();
    const stack = [...deps.get(start)];
    let reachesSelf = false;
    while (stack.length > 0) {
      const node = stack.pop();
      if (node === start) { reachesSelf = true; break; }
      if (seen.has(node)) continue;
      seen.add(node);
      for (const nxt of deps.get(node)) stack.push(nxt);
    }
    if (reachesSelf) circular.add(start);
  }
  return circular;
}

export function evaluateWorkbook(text) {
  const cells = parseWorkbook(text);
  const grid = new Map();
  const astCache = new Map();
  for (const cell of cells) {
    const isFormula = cell.content.startsWith('=');
    let ast = null;
    if (isFormula) {
      const src = cell.content.slice(1);
      if (!astCache.has(src)) astCache.set(src, parseFormula(src));
      ast = astCache.get(src);
    }
    grid.set(cellKey(cell.col, cell.row), {
      ...cell, isFormula, ast,
      value: isFormula ? undefined : constantOf(cell.content),
    });
  }

  const formulaCells = [...grid.values()].filter((c) => c.isFormula);
  const deps = new Map();
  for (const f of formulaCells) {
    const singles = [];
    const rects = [];
    collectRefs(f.ast, singles, rects);
    const out = new Set();
    for (const s of singles) {
      const g = grid.get(cellKey(s.col, s.row));
      if (g !== undefined && g.isFormula) out.add(g);
    }
    for (const q of rects) {
      for (const g of formulaCells) {
        if (g.col >= q.c1 && g.col <= q.c2 && g.row >= q.r1 && g.row <= q.r2) out.add(g);
      }
    }
    deps.set(f, [...out]);
  }
  const circular = findCircular(formulaCells, deps);

  const finiteOrNum = (x) => (Number.isFinite(x) ? x : makeError('#NUM!'));

  function cellValue(col, row) {
    const cell = grid.get(cellKey(col, row));
    if (cell === undefined) return null;
    if (!cell.isFormula) return cell.value;
    if (circular.has(cell)) return makeError('#CIRC!');
    if (cell.value === undefined) {
      const v = evaluate(cell.ast);
      cell.value = v === null ? 0 : v === undefined ? makeError('#VALUE!') : v;
    }
    return cell.value;
  }

  function rectOf(node) {
    if (node.type === 'range') return node;
    if (node.type === 'ref') return { c1: node.col, r1: node.row, c2: node.col, r2: node.row };
    return null;
  }

  function cellsOf(q) {
    const out = [];
    for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) out.push(cellValue(c, r));
    return out;
  }

  const FUNCTIONS = buildFunctions({ evaluate, cellValue, rectOf, cellsOf, finiteOrNum });

  function evaluate(node) {
    switch (node.type) {
      case 'lit': return node.value;
      case 'ref': return cellValue(node.col, node.row);
      case 'range': return makeError('#VALUE!');
      case 'name': return makeError('#NAME?');
      case 'sign': {
        const v = evaluate(node.arg);
        if (node.op === '+') return v;
        const x = toNumber(v);
        return isError(x) ? x : x === 0 ? 0 : -x;
      }
      case 'pct': {
        const x = toNumber(evaluate(node.arg));
        return isError(x) ? x : x / 100;
      }
      case 'call': {
        const fn = FUNCTIONS.get(node.name);
        return fn === undefined ? makeError('#NAME?') : fn(node.args);
      }
      case 'bin': return applyBinary(node.op, evaluate(node.left), evaluate(node.right));
      default: throw new Error('unknown node ' + node.type);
    }
  }

  function applyBinary(op, a, b) {
    if (op === '&') {
      const s = toText(a);
      if (isError(s)) return s;
      const t = toText(b);
      return isError(t) ? t : s + t;
    }
    if (op === '=' || op === '<>' || op === '<' || op === '>' || op === '<=' || op === '>=') {
      if (isError(a)) return a;
      if (isError(b)) return b;
      return compareOp(op, a, b);
    }
    const x = toNumber(a);
    if (isError(x)) return x;
    const y = toNumber(b);
    if (isError(y)) return y;
    switch (op) {
      case '+': return finiteOrNum(x + y);
      case '-': return finiteOrNum(x - y);
      case '*': return finiteOrNum(x * y);
      case '/': return y === 0 ? makeError('#DIV/0!') : finiteOrNum(x / y);
      case '^': {
        if (x === 0 && y === 0) return makeError('#NUM!');
        if (x === 0 && y < 0) return makeError('#DIV/0!');
        const p = Math.pow(x, y);
        return Number.isNaN(p) ? makeError('#NUM!') : finiteOrNum(p);
      }
      default: throw new Error('unknown operator ' + op);
    }
  }

  return cells
    .filter((c) => c.content.startsWith('='))
    .map((c) => [c.ref, formatValue(cellValue(c.col, c.row))]);
}

function compareOp(op, a, b) {
  const o = compareValues(a, b);
  switch (op) {
    case '=': return o === 0;
    case '<>': return o !== 0;
    case '<': return o < 0;
    case '>': return o > 0;
    case '<=': return o <= 0;
    default: return o >= 0;
  }
}
