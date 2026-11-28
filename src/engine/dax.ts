// "DAX-lite": um subconjunto da linguagem DAX compilado para expressões SQL agregadas do DuckDB.
//
// Suportado: SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, COUNTBLANK, DISTINCTCOUNT, MEDIAN, COUNTROWS,
// SUMX, AVERAGEX, MINX, MAXX, COUNTX, CALCULATE (com filtros booleanos e FILTER), DIVIDE, IF, SWITCH,
// AND, OR, NOT, ABS, ROUND, INT, SQRT, POWER, BLANK, ISBLANK, COALESCE, SELECTEDVALUE, HASONEVALUE,
// UPPER, LOWER, LEN, LEFT, RIGHT, CONCATENATE, TRUE, FALSE, referências a outras medidas ([Medida])
// e colunas (Tabela[Coluna] ou 'Tabela com espaço'[Coluna]). Operadores: + - * / & = <> < > <= >= && || IN.
import type { Measure } from '../types';
import { qi, ql } from './sql';

type Tok =
  | { t: 'num'; v: string }
  | { t: 'str'; v: string }
  | { t: 'id'; v: string }
  | { t: 'qid'; v: string } // 'Nome com espaço'
  | { t: 'br'; v: string } // [algo]
  | { t: 'op'; v: string }
  | { t: 'eof'; v: '' };

export class DaxError extends Error {}

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '-' && src[i + 1] === '-') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      let j = i; while (j < src.length && /[0-9.]/.test(src[j])) j++;
      toks.push({ t: 'num', v: src.slice(i, j) }); i = j; continue;
    }
    if (ch === '"') {
      let j = i + 1, s = '';
      while (j < src.length) {
        if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; }
        s += src[j++];
      }
      if (j >= src.length) throw new DaxError('Texto sem aspas de fechamento');
      toks.push({ t: 'str', v: s }); i = j + 1; continue;
    }
    if (ch === "'") {
      const j = src.indexOf("'", i + 1);
      if (j < 0) throw new DaxError("Nome de tabela sem ' de fechamento");
      toks.push({ t: 'qid', v: src.slice(i + 1, j) }); i = j + 1; continue;
    }
    if (ch === '[') {
      const j = src.indexOf(']', i + 1);
      if (j < 0) throw new DaxError('Colchete sem fechamento');
      toks.push({ t: 'br', v: src.slice(i + 1, j) }); i = j + 1; continue;
    }
    if (/[A-Za-z_À-ÿ]/.test(ch)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_.À-ÿ]/.test(src[j])) j++;
      toks.push({ t: 'id', v: src.slice(i, j) }); i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '<>', '&&', '||', '=='].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/(),=<>&{}'.includes(ch)) { toks.push({ t: 'op', v: ch }); i++; continue; }
    throw new DaxError(`Caractere inesperado: "${ch}"`);
  }
  toks.push({ t: 'eof', v: '' });
  return toks;
}

export type Node =
  | { k: 'num'; v: string }
  | { k: 'str'; v: string }
  | { k: 'col'; table: string; column: string }
  | { k: 'tbl'; table: string }
  | { k: 'measure'; name: string }
  | { k: 'call'; name: string; args: Node[] }
  | { k: 'bin'; op: string; l: Node; r: Node }
  | { k: 'un'; op: string; e: Node }
  | { k: 'list'; items: Node[] };

export function parse(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const isOp = (v: string) => peek().t === 'op' && peek().v === v;
  const expectOp = (v: string) => { if (!isOp(v)) throw new DaxError(`Esperado "${v}"`); next(); };

  const parseOr = (): Node => {
    let l = parseAnd();
    while (isOp('||')) { next(); l = { k: 'bin', op: '||', l, r: parseAnd() }; }
    return l;
  };
  const parseAnd = (): Node => {
    let l = parseCmp();
    while (isOp('&&')) { next(); l = { k: 'bin', op: '&&', l, r: parseCmp() }; }
    return l;
  };
  const parseCmp = (): Node => {
    let l = parseConcat();
    for (;;) {
      const tk = peek();
      if (tk.t === 'op' && ['=', '==', '<>', '<', '>', '<=', '>='].includes(tk.v)) { next(); l = { k: 'bin', op: tk.v === '==' ? '=' : tk.v, l, r: parseConcat() }; continue; }
      if (tk.t === 'id' && tk.v.toUpperCase() === 'IN') {
        next(); expectOp('{');
        const items: Node[] = [];
        if (!isOp('}')) { items.push(parseOr()); while (isOp(',')) { next(); items.push(parseOr()); } }
        expectOp('}');
        l = { k: 'bin', op: 'IN', l, r: { k: 'list', items } };
        continue;
      }
      return l;
    }
  };
  const parseConcat = (): Node => {
    let l = parseAdd();
    while (isOp('&')) { next(); l = { k: 'bin', op: '&', l, r: parseAdd() }; }
    return l;
  };
  const parseAdd = (): Node => {
    let l = parseMul();
    while (isOp('+') || isOp('-')) { const op = next().v; l = { k: 'bin', op, l, r: parseMul() }; }
    return l;
  };
  const parseMul = (): Node => {
    let l = parseUnary();
    while (isOp('*') || isOp('/')) { const op = next().v; l = { k: 'bin', op, l, r: parseUnary() }; }
    return l;
  };
  const parseUnary = (): Node => {
    if (isOp('-')) { next(); return { k: 'un', op: '-', e: parseUnary() }; }
    if (isOp('+')) { next(); return parseUnary(); }
    const tk = peek();
    if (tk.t === 'id' && tk.v.toUpperCase() === 'NOT' && toks[p + 1]?.v !== '(') { next(); return { k: 'un', op: 'NOT', e: parseUnary() }; }
    return parsePrimary();
  };
  const parsePrimary = (): Node => {
    const tk = next();
    switch (tk.t) {
      case 'num': return { k: 'num', v: tk.v };
      case 'str': return { k: 'str', v: tk.v };
      case 'br': return { k: 'measure', name: tk.v.trim() };
      case 'qid': {
        if (peek().t === 'br') return { k: 'col', table: tk.v, column: (next().v as string).trim() };
        return { k: 'tbl', table: tk.v };
      }
      case 'id': {
        if (isOp('(')) {
          next();
          const args: Node[] = [];
          if (!isOp(')')) { args.push(parseOr()); while (isOp(',')) { next(); args.push(parseOr()); } }
          expectOp(')');
          return { k: 'call', name: tk.v.toUpperCase(), args };
        }
        if (peek().t === 'br') return { k: 'col', table: tk.v, column: (next().v as string).trim() };
        const up = tk.v.toUpperCase();
        if (up === 'TRUE' || up === 'FALSE') return { k: 'call', name: up, args: [] };
        return { k: 'tbl', table: tk.v };
      }
      case 'op':
        if (tk.v === '(') { const e = parseOr(); expectOp(')'); return e; }
        throw new DaxError(`Operador inesperado: "${tk.v}"`);
      default:
        throw new DaxError('Fim inesperado da expressão');
    }
  };

  const ast = parseOr();
  if (peek().t !== 'eof') throw new DaxError(`Símbolo inesperado: "${peek().v}"`);
  return ast;
}

export interface DaxContext {
  measures: Measure[];
  /** resolve um nome de tabela (sem diferenciar maiúsculas) para o nome real */
  resolveTable: (name: string) => string | undefined;
  /** colunas de uma tabela (para validação) */
  columnsOf: (table: string) => string[] | undefined;
}

export interface CompiledMeasure {
  sql: string;
  tables: Set<string>;
}

interface Gen {
  ctx: DaxContext;
  tables: Set<string>;
  filters: string[];
  stack: string[];
  inAgg: boolean;
}

const AGG_SIMPLE: Record<string, string> = {
  SUM: 'sum', AVERAGE: 'avg', MEDIAN: 'median', COUNT: 'count', COUNTA: 'count', DISTINCTCOUNT: 'count',
};
const AGG_X: Record<string, string> = { SUMX: 'sum', AVERAGEX: 'avg', MINX: 'min', MAXX: 'max', COUNTX: 'count' };

function filterClause(g: Gen) {
  return g.filters.length ? ` FILTER (WHERE ${g.filters.map((f) => `(${f})`).join(' AND ')})` : '';
}

function gen(n: Node, g: Gen): string {
  switch (n.k) {
    case 'num': return n.v;
    case 'str': return ql(n.v);
    case 'list': return '(' + n.items.map((i) => gen(i, g)).join(', ') + ')';
    case 'tbl': throw new DaxError(`Tabela "${n.table}" usada onde se esperava um valor`);
    case 'col': {
      const t = g.ctx.resolveTable(n.table);
      if (!t) throw new DaxError(`Tabela não encontrada: ${n.table}`);
      const cols = g.ctx.columnsOf(t);
      const c = cols?.find((x) => x.toLowerCase() === n.column.toLowerCase());
      if (cols && !c) throw new DaxError(`Coluna não encontrada: ${t}[${n.column}]`);
      g.tables.add(t);
      return `${qi(t)}.${qi(c ?? n.column)}`;
    }
    case 'measure': {
      const m = g.ctx.measures.find((x) => x.name.toLowerCase() === n.name.toLowerCase());
      if (!m) throw new DaxError(`Medida não encontrada: [${n.name}]`);
      if (g.stack.includes(m.id)) throw new DaxError(`Referência circular na medida [${m.name}]`);
      g.stack.push(m.id);
      const sql = gen(parse(m.expression), g);
      g.stack.pop();
      return `(${sql})`;
    }
    case 'un':
      return n.op === 'NOT' ? `(NOT ${gen(n.e, g)})` : `(-${gen(n.e, g)})`;
    case 'bin': {
      if (n.op === 'IN') return `(${gen(n.l, g)} IN ${gen(n.r, g)})`;
      const l = gen(n.l, g), r = gen(n.r, g);
      switch (n.op) {
        case '&&': return `(${l} AND ${r})`;
        case '||': return `(${l} OR ${r})`;
        case '&': return `(coalesce(CAST(${l} AS VARCHAR), '') || coalesce(CAST(${r} AS VARCHAR), ''))`;
        case '/': return `(CAST(${l} AS DOUBLE) / nullif(${r}, 0))`;
        default: return `(${l} ${n.op} ${r})`;
      }
    }
    case 'call': return genCall(n, g);
  }
}

function argCount(n: { name: string; args: Node[] }, min: number, max = min) {
  if (n.args.length < min || n.args.length > max) {
    throw new DaxError(`${n.name} espera ${min === max ? min : `${min} a ${max}`} argumento(s)`);
  }
}

function tableArg(n: Node, g: Gen): string {
  if (n.k === 'tbl') {
    const t = g.ctx.resolveTable(n.table);
    if (!t) throw new DaxError(`Tabela não encontrada: ${n.table}`);
    g.tables.add(t);
    return t;
  }
  if (n.k === 'call' && n.name === 'FILTER') {
    const t = tableArg(n.args[0], g);
    g.filters.push(gen(n.args[1], g));
    return t;
  }
  throw new DaxError('Esperado o nome de uma tabela');
}

function genCall(n: Extract<Node, { k: 'call' }>, g: Gen): string {
  const a = n.args;
  const agg = (fn: string, inner: string, distinct = false) => `${fn}(${distinct ? 'DISTINCT ' : ''}${inner})${filterClause(g)}`;
  switch (n.name) {
    case 'TRUE': return 'TRUE';
    case 'FALSE': return 'FALSE';
    case 'BLANK': return 'NULL';
    case 'SUM': case 'AVERAGE': case 'MEDIAN': case 'COUNT': case 'COUNTA': case 'DISTINCTCOUNT': {
      argCount(n, 1);
      if (a[0].k !== 'col') throw new DaxError(`${n.name} espera uma coluna, ex.: ${n.name}(Tabela[Coluna])`);
      return agg(AGG_SIMPLE[n.name], gen(a[0], g), n.name === 'DISTINCTCOUNT');
    }
    case 'COUNTBLANK': {
      argCount(n, 1);
      const c = gen(a[0], g);
      return `count(*) FILTER (WHERE ${[`${c} IS NULL`, ...g.filters].map((f) => `(${f})`).join(' AND ')})`;
    }
    case 'MIN': case 'MAX': {
      if (a.length === 2) return `${n.name === 'MIN' ? 'least' : 'greatest'}(${gen(a[0], g)}, ${gen(a[1], g)})`;
      argCount(n, 1);
      return agg(n.name.toLowerCase(), gen(a[0], g));
    }
    case 'COUNTROWS': {
      argCount(n, 1);
      const saved = g.filters.length;
      tableArg(a[0], g);
      const r = `count(*)${filterClause(g)}`;
      g.filters.length = saved;
      return r;
    }
    case 'SUMX': case 'AVERAGEX': case 'MINX': case 'MAXX': case 'COUNTX': {
      argCount(n, 2);
      const saved = g.filters.length;
      tableArg(a[0], g);
      const r = agg(AGG_X[n.name], gen(a[1], g));
      g.filters.length = saved;
      return r;
    }
    case 'CALCULATE': {
      if (a.length < 1) throw new DaxError('CALCULATE espera ao menos uma expressão');
      const saved = g.filters.length;
      for (const f of a.slice(1)) {
        if (f.k === 'call' && f.name === 'FILTER') { tableArg(f, g); continue; }
        if (f.k === 'call' && ['ALL', 'REMOVEFILTERS', 'ALLEXCEPT', 'ALLSELECTED'].includes(f.name)) {
          throw new DaxError(`${f.name} ainda não é suportado no Data System`);
        }
        g.filters.push(gen(f, g));
      }
      const r = gen(a[0], g);
      g.filters.length = saved;
      return r;
    }
    case 'DIVIDE': {
      argCount(n, 2, 3);
      const base = `(CAST(${gen(a[0], g)} AS DOUBLE) / nullif(${gen(a[1], g)}, 0))`;
      return a[2] ? `coalesce(${base}, ${gen(a[2], g)})` : base;
    }
    case 'IF': {
      argCount(n, 2, 3);
      return `(CASE WHEN ${gen(a[0], g)} THEN ${gen(a[1], g)} ELSE ${a[2] ? gen(a[2], g) : 'NULL'} END)`;
    }
    case 'SWITCH': {
      if (a.length < 3) throw new DaxError('SWITCH espera expressão, pares valor/resultado e opcionalmente um padrão');
      const subject = a[0];
      const isTrue = subject.k === 'call' && subject.name === 'TRUE';
      const subj = isTrue ? '' : gen(subject, g);
      let s = '(CASE';
      let i = 1;
      for (; i + 1 < a.length; i += 2) {
        s += isTrue ? ` WHEN ${gen(a[i], g)} THEN ${gen(a[i + 1], g)}` : ` WHEN ${subj} = ${gen(a[i], g)} THEN ${gen(a[i + 1], g)}`;
      }
      if (i < a.length) s += ` ELSE ${gen(a[i], g)}`;
      return s + ' END)';
    }
    case 'AND': argCount(n, 2); return `(${gen(a[0], g)} AND ${gen(a[1], g)})`;
    case 'OR': argCount(n, 2); return `(${gen(a[0], g)} OR ${gen(a[1], g)})`;
    case 'NOT': argCount(n, 1); return `(NOT ${gen(a[0], g)})`;
    case 'ABS': argCount(n, 1); return `abs(${gen(a[0], g)})`;
    case 'INT': argCount(n, 1); return `floor(${gen(a[0], g)})`;
    case 'SQRT': argCount(n, 1); return `sqrt(${gen(a[0], g)})`;
    case 'POWER': argCount(n, 2); return `power(${gen(a[0], g)}, ${gen(a[1], g)})`;
    case 'ROUND': argCount(n, 1, 2); return `round(${gen(a[0], g)}, ${a[1] ? gen(a[1], g) : '0'})`;
    case 'ISBLANK': argCount(n, 1); return `(${gen(a[0], g)} IS NULL)`;
    case 'COALESCE': return `coalesce(${a.map((x) => gen(x, g)).join(', ')})`;
    case 'SELECTEDVALUE': {
      argCount(n, 1, 2);
      const c = gen(a[0], g);
      return `(CASE WHEN count(DISTINCT ${c}) = 1 THEN min(${c}) ELSE ${a[1] ? gen(a[1], g) : 'NULL'} END)`;
    }
    case 'HASONEVALUE': argCount(n, 1); return `(count(DISTINCT ${gen(a[0], g)}) = 1)`;
    case 'UPPER': argCount(n, 1); return `upper(${gen(a[0], g)})`;
    case 'LOWER': argCount(n, 1); return `lower(${gen(a[0], g)})`;
    case 'LEN': argCount(n, 1); return `length(CAST(${gen(a[0], g)} AS VARCHAR))`;
    case 'LEFT': argCount(n, 2); return `left(CAST(${gen(a[0], g)} AS VARCHAR), ${gen(a[1], g)})`;
    case 'RIGHT': argCount(n, 2); return `right(CAST(${gen(a[0], g)} AS VARCHAR), ${gen(a[1], g)})`;
    case 'CONCATENATE': argCount(n, 2); return `(coalesce(CAST(${gen(a[0], g)} AS VARCHAR), '') || coalesce(CAST(${gen(a[1], g)} AS VARCHAR), ''))`;
    default:
      throw new DaxError(`Função não suportada: ${n.name}`);
  }
}

export function compileMeasure(measure: Pick<Measure, 'id' | 'expression' | 'name'>, ctx: DaxContext): CompiledMeasure {
  const g: Gen = { ctx, tables: new Set(), filters: [], stack: [measure.id], inAgg: false };
  const ast = parse(measure.expression);
  const sql = gen(ast, g);
  return { sql, tables: g.tables };
}

export const DAX_FUNCTIONS = [
  'SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'COUNTA', 'COUNTBLANK', 'DISTINCTCOUNT', 'MEDIAN', 'COUNTROWS',
  'SUMX', 'AVERAGEX', 'MINX', 'MAXX', 'COUNTX', 'CALCULATE', 'FILTER', 'DIVIDE', 'IF', 'SWITCH',
  'AND', 'OR', 'NOT', 'ABS', 'ROUND', 'INT', 'SQRT', 'POWER', 'BLANK', 'ISBLANK', 'COALESCE',
  'SELECTEDVALUE', 'HASONEVALUE', 'UPPER', 'LOWER', 'LEN', 'LEFT', 'RIGHT', 'CONCATENATE', 'TRUE', 'FALSE',
];
