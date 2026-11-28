// Monta o SQL de um visual a partir dos campos, medidas, filtros e relacionamentos do modelo.
import type { ColumnInfo, ColumnSetting, FieldRef, FilterDef, Measure, Relationship, ValueRef } from '../types';
import { compileMeasure } from './dax';
import { aggSql, conditionOnExpr, needsValue } from './steps';
import { col, qi, ql, qlAuto } from './sql';

export interface ModelInfo {
  tables: Record<string, ColumnInfo[]>;
  relationships: Relationship[];
  measures: Measure[];
  columnSettings: Record<string, ColumnSetting>;
}

export interface CrossCondition {
  field: FieldRef;
  value: string | number | boolean | null;
}

export interface BuildInput {
  dims: FieldRef[];
  values: ValueRef[];
  filters: FilterDef[];
  cross?: CrossCondition[];
  sort?: { by: 'dim' | 'value'; index: number; dir: 'asc' | 'desc' }[];
  limit?: number;
}

export interface BuiltQuery {
  sql: string;
  dimAliases: string[];
  valueAliases: string[];
}

export function resolveTableName(model: ModelInfo, name: string) {
  if (model.tables[name]) return name;
  const lower = name.toLowerCase();
  return Object.keys(model.tables).find((t) => t.toLowerCase() === lower);
}

export function daxContext(model: ModelInfo) {
  return {
    measures: model.measures,
    resolveTable: (n: string) => resolveTableName(model, n),
    columnsOf: (t: string) => model.tables[t]?.map((c) => c.name),
  };
}

export function valueSql(model: ModelInfo, v: ValueRef): { sql: string; tables: Set<string> } {
  if (v.kind === 'measure') {
    const m = model.measures.find((x) => x.id === v.id);
    if (!m) throw new Error('Medida removida do modelo');
    return compileMeasure(m, daxContext(model));
  }
  return { sql: aggSql(v.agg, col(v.table, v.column)), tables: new Set([v.table]) };
}

function filterSql(model: ModelInfo, f: FilterDef, base: Omit<BuildInput, 'dims' | 'values'>): { sql: string | null; tables: string[] } {
  const c = col(f.field.table, f.field.column);
  const tables = [f.field.table];
  switch (f.kind) {
    case 'basic': {
      if (!f.values.length) return { sql: null, tables: [] };
      const nonNull = f.values.filter((v) => v !== null);
      const hasNull = nonNull.length !== f.values.length;
      const parts: string[] = [];
      if (nonNull.length) parts.push(`${c} IN (${nonNull.map((v) => ql(v)).join(', ')})`);
      if (hasNull) parts.push(`${c} IS NULL`);
      const cond = `(${parts.join(' OR ')})`;
      return { sql: f.exclude ? `NOT coalesce(${cond}, false)` : cond, tables };
    }
    case 'advanced':
      if (needsValue(f.op) && f.value === '') return { sql: null, tables: [] };
      return { sql: conditionOnExpr(c, f.op, f.value), tables };
    case 'range': {
      const parts: string[] = [];
      if (f.min !== undefined && f.min !== '') parts.push(`${c} >= ${qlAuto(f.min)}`);
      if (f.max !== undefined && f.max !== '') parts.push(`${c} <= ${qlAuto(f.max)}`);
      return { sql: parts.length ? parts.join(' AND ') : null, tables };
    }
    case 'topN': {
      const inner = buildQuery(model, {
        dims: [f.field],
        values: [f.by],
        filters: base.filters.filter((x) => x.id !== f.id && x.kind !== 'topN'),
        cross: base.cross,
        sort: [{ by: 'value', index: 0, dir: f.dir === 'top' ? 'desc' : 'asc' }],
        limit: Math.max(1, f.n),
      });
      return { sql: `${c} IN (SELECT "d0" FROM (${inner.sql}))`, tables };
    }
  }
}

/** Plano de junções a partir de uma tabela raiz usando os relacionamentos ativos. */
function joinPlan(root: string, needed: Set<string>, rels: Relationship[]): { table: string; on: string }[] {
  const active = rels.filter((r) => r.active);
  const visited = new Map<string, { via: Relationship; from: string } | null>([[root, null]]);
  const queue = [root];
  // BFS preferindo a direção muitos -> um (não duplica linhas da tabela fato)
  while (queue.length) {
    const t = queue.shift()!;
    const edges = [
      ...active.filter((r) => r.fromTable === t).map((r) => ({ r, other: r.toTable })),
      ...active.filter((r) => r.toTable === t).map((r) => ({ r, other: r.fromTable })),
    ];
    for (const { r, other } of edges) {
      if (visited.has(other)) continue;
      visited.set(other, { via: r, from: t });
      queue.push(other);
    }
  }
  const joins: { table: string; on: string }[] = [];
  const added = new Set([root]);
  const addPath = (t: string) => {
    if (added.has(t)) return;
    const info = visited.get(t);
    if (!info) throw new Error(`Não existe relacionamento que ligue "${root}" a "${t}". Crie um relacionamento na exibição de Modelo.`);
    addPath(info.from);
    const r = info.via;
    joins.push({ table: t, on: `${col(r.fromTable, r.fromColumn)} = ${col(r.toTable, r.toColumn)}` });
    added.add(t);
  };
  for (const t of needed) addPath(t);
  return joins;
}

function reachableManyToOne(start: string, rels: Relationship[]) {
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const t = stack.pop()!;
    for (const r of rels) {
      if (r.active && r.fromTable === t && !seen.has(r.toTable)) { seen.add(r.toTable); stack.push(r.toTable); }
    }
  }
  return seen;
}

function chooseRoot(needed: string[], valueTables: string[], rels: Relationship[]) {
  const candidates = [...valueTables, ...needed.filter((t) => !valueTables.includes(t))];
  for (const c of candidates) {
    const reach = reachableManyToOne(c, rels);
    if (needed.every((t) => reach.has(t))) return c;
  }
  // nenhuma tabela alcança todas pela direção segura: tenta qualquer tabela do modelo que seja "fato" comum
  const all = new Set<string>();
  rels.forEach((r) => { all.add(r.fromTable); all.add(r.toTable); });
  for (const c of all) {
    const reach = reachableManyToOne(c, rels);
    if (needed.every((t) => reach.has(t))) return c;
  }
  return candidates[0];
}

export function buildQuery(model: ModelInfo, input: BuildInput): BuiltQuery {
  const needed = new Set<string>();
  const valueTables: string[] = [];
  const dimExprs = input.dims.map((d) => { needed.add(d.table); return col(d.table, d.column); });
  const valueExprs = input.values.map((v) => {
    const r = valueSql(model, v);
    r.tables.forEach((t) => { needed.add(t); valueTables.push(t); });
    return r.sql;
  });

  const where: string[] = [];
  for (const f of input.filters) {
    const r = filterSql(model, f, input);
    if (r.sql) { where.push(r.sql); r.tables.forEach((t) => needed.add(t)); }
  }
  for (const c of input.cross ?? []) {
    const e = col(c.field.table, c.field.column);
    where.push(c.value === null ? `${e} IS NULL` : `${e} = ${ql(c.value)}`);
    needed.add(c.field.table);
  }

  for (const t of needed) if (!model.tables[t]) throw new Error(`Tabela "${t}" não existe no modelo`);
  if (!needed.size) throw new Error('Adicione campos ao visual');

  const neededList = [...needed];
  const root = chooseRoot(neededList, valueTables, model.relationships);
  const joins = joinPlan(root, needed, model.relationships);

  const dimAliases = dimExprs.map((_, i) => `d${i}`);
  const valueAliases = valueExprs.map((_, i) => `v${i}`);
  const select = [
    ...dimExprs.map((e, i) => `${e} AS ${qi(dimAliases[i])}`),
    ...valueExprs.map((e, i) => `${e} AS ${qi(valueAliases[i])}`),
  ];

  let sql = `SELECT ${valueExprs.length ? '' : 'DISTINCT '}${select.join(', ')}\nFROM ${qi(root)}`;
  for (const j of joins) sql += `\nLEFT JOIN ${qi(j.table)} ON ${j.on}`;
  if (where.length) sql += `\nWHERE ${where.map((w) => `(${w})`).join(' AND ')}`;
  if (valueExprs.length && dimExprs.length) sql += `\nGROUP BY ${dimExprs.join(', ')}`;

  // ordenação
  const order: string[] = [];
  const sorts = input.sort ?? (dimExprs.length ? input.dims.map((_, i) => ({ by: 'dim' as const, index: i, dir: 'asc' as const })) : []);
  for (const s of sorts) {
    if (s.by === 'value' && valueAliases[s.index]) order.push(`${qi(valueAliases[s.index])} ${s.dir.toUpperCase()} NULLS LAST`);
    if (s.by === 'dim' && dimAliases[s.index]) {
      const d = input.dims[s.index];
      const setting = model.columnSettings[`${d.table}.${d.column}`];
      if (setting?.sortBy && model.tables[d.table]?.some((c) => c.name === setting.sortBy)) {
        const sb = col(d.table, setting.sortBy);
        order.push(`${valueExprs.length ? `min(${sb})` : `min(${sb}) OVER (PARTITION BY ${dimExprs[s.index]})`} ${s.dir.toUpperCase()}`);
      }
      order.push(`${qi(dimAliases[s.index])} ${s.dir.toUpperCase()} NULLS LAST`);
    }
  }
  if (order.length) {
    // DISTINCT + ORDER BY por expressão fora do SELECT não é permitido; nesse caso ordena só pelos aliases
    const safe = valueExprs.length ? order : order.filter((o) => !o.includes(' OVER '));
    if (safe.length) sql += `\nORDER BY ${safe.join(', ')}`;
  }
  if (input.limit) sql += `\nLIMIT ${Math.floor(input.limit)}`;
  return { sql, dimAliases, valueAliases };
}

export function fieldKey(f: FieldRef | ValueRef): string {
  if ('kind' in f) return f.kind === 'measure' ? `m:${f.id}` : `c:${f.table}.${f.column}:${f.agg}`;
  return `f:${f.table}.${f.column}`;
}
