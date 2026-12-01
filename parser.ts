// Formula parser for make.fun's tiny-spreadsheet subset (SPEC.md, version 1).
// Written fresh for this entry: a hand-rolled lexer plus a recursive-descent
// parser whose precedence ladder mirrors the spec table from loosest to
// tightest: comparison, concatenation, additive, multiplicative, power
// (left-associative), percent postfix, sign, primary. Sign binds tighter
// than power, so -2^2 parses as (-2)^2 and -50% as (-50)%.

const LEX = /\s*(?:(\d+(?:\.\d+)?)|("(?:[^"]|"")*")|(\$?[A-Z]\$?[1-9]\d{0,2}(?::\$?[A-Z]\$?[1-9]\d{0,2})?)(?![A-Za-z0-9_.(])|([A-Za-z_][A-Za-z0-9_.]*)|(<>|<=|>=|[-+*/^&=<>%(),]))/y;

function lex(src) {
  const toks = [];
  let pos = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break;
    LEX.lastIndex = pos;
    const m = LEX.exec(src);
    if (m === null) throw new SyntaxError('bad token at ' + pos + ' in ' + JSON.stringify(src));
    pos = LEX.lastIndex;
    if (m[1] !== undefined) toks.push({ kind: 'num', value: Number(m[1]) });
    else if (m[2] !== undefined) toks.push({ kind: 'str', value: m[2].slice(1, -1).replaceAll('""', '"') });
    else if (m[3] !== undefined) toks.push({ kind: 'ref', value: m[3].replaceAll('$', '') });
    else if (m[4] !== undefined) toks.push({ kind: 'word', value: m[4].toUpperCase() });
    else toks.push({ kind: 'op', value: m[5] });
  }
  return toks;
}

function splitRef(text) {
  return { col: text.charCodeAt(0) - 64, row: Number(text.slice(1)) };
}

export function parseFormula(src) {
  const toks = lex(src);
  let i = 0;
  const atOp = (v) => toks[i] !== undefined && toks[i].kind === 'op' && toks[i].value === v;
  const takeOp = (v) => {
    if (!atOp(v)) throw new SyntaxError('wanted ' + v + ' in ' + JSON.stringify(src));
    i++;
  };
  const chain = (next, ops) => () => {
    let node = next();
    while (toks[i] !== undefined && toks[i].kind === 'op' && ops.includes(toks[i].value)) {
      const op = toks[i++].value;
      node = { type: 'bin', op, left: node, right: next() };
    }
    return node;
  };

  function primary() {
    const t = toks[i++];
    if (t === undefined) throw new SyntaxError('formula ends early: ' + JSON.stringify(src));
    if (t.kind === 'num' || t.kind === 'str') return { type: 'lit', value: t.value };
    if (t.kind === 'ref') {
      const parts = t.value.split(':');
      if (parts.length === 1) {
        const c = splitRef(parts[0]);
        return { type: 'ref', col: c.col, row: c.row };
      }
      const a = splitRef(parts[0]);
      const b = splitRef(parts[1]);
      return {
        type: 'range',
        c1: Math.min(a.col, b.col), r1: Math.min(a.row, b.row),
        c2: Math.max(a.col, b.col), r2: Math.max(a.row, b.row),
      };
    }
    if (t.kind === 'word') {
      if (atOp('(')) {
        i++;
        const args = [];
        if (!atOp(')')) {
          args.push(comparison());
          while (atOp(',')) { i++; args.push(comparison()); }
        }
        takeOp(')');
        return { type: 'call', name: t.value, args };
      }
      if (t.value === 'TRUE') return { type: 'lit', value: true };
      if (t.value === 'FALSE') return { type: 'lit', value: false };
      return { type: 'name', value: t.value };
    }
    if (t.value === '(') {
      const inner = comparison();
      takeOp(')');
      return inner;
    }
    throw new SyntaxError('unexpected ' + t.value + ' in ' + JSON.stringify(src));
  }

  function signed() {
    if (atOp('-') || atOp('+')) {
      const op = toks[i++].value;
      return { type: 'sign', op, arg: signed() };
    }
    return primary();
  }

  function percented() {
    let node = signed();
    while (atOp('%')) { i++; node = { type: 'pct', arg: node }; }
    return node;
  }

  const power = chain(percented, ['^']);
  const product = chain(power, ['*', '/']);
  const additive = chain(product, ['+', '-']);
  const concat = chain(additive, ['&']);
  const comparison = chain(concat, ['=', '<>', '<', '>', '<=', '>=']);

  const tree = comparison();
  if (toks[i] !== undefined) throw new SyntaxError('trailing ' + toks[i].value + ' in ' + JSON.stringify(src));
  return tree;
}

// Collect every cell a formula names, directly or through a range, whether
// or not that branch would ever be evaluated (the spec's reference graph).
export function collectRefs(node, singles, rects) {
  switch (node.type) {
    case 'ref': singles.push(node); break;
    case 'range': rects.push(node); break;
    case 'bin': collectRefs(node.left, singles, rects); collectRefs(node.right, singles, rects); break;
    case 'sign': case 'pct': collectRefs(node.arg, singles, rects); break;
    case 'call': for (const a of node.args) collectRefs(a, singles, rects); break;
    default: break;
  }
}
