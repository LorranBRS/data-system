// Executa consultas (fonte + etapas) e materializa as tabelas do modelo no DuckDB.
import type { ColumnInfo, Project, QueryDef } from '../types';
import { describe, dropTable, exec, normalizedSelect, query } from './duckdb';
import { loadSource } from './sources';
import { compileStep, type StepContext } from './steps';
import { qi } from './sql';

const sourceCache = new Map<string, { hash: string; base: string }>();

export function invalidateSource(queryId: string) {
  sourceCache.delete(queryId);
}

/** Força reler todas as fontes (arquivos no disco, URLs) na próxima execução. */
export function invalidateAllSources() {
  sourceCache.clear();
}

async function baseSql(q: QueryDef): Promise<string> {
  const hash = JSON.stringify(q.source);
  const cached = sourceCache.get(q.id);
  if (cached && cached.hash === hash && q.source.type !== 'url') return cached.base;
  const base = await loadSource(q);
  sourceCache.set(q.id, { hash, base });
  return base;
}

export class StepError extends Error {
  constructor(message: string, public stepIndex: number) { super(message); }
}

function stepContext(project: Project): StepContext {
  return {
    tableOf: (id) => project.queries.find((q) => q.id === id)?.name,
    distinct: async (sql, column) => {
      const r = await query(`SELECT DISTINCT CAST(${qi(column)} AS VARCHAR) AS v FROM (${sql}) ORDER BY 1 LIMIT 201`);
      return r.rows.map((x) => (x.v === null ? '' : String(x.v)));
    },
  };
}

export interface Compiled {
  sql: string;
  columns: ColumnInfo[];
}

/** Compila a consulta até a etapa `upto` (exclusivo). -1 = apenas a fonte. */
export async function compileQuery(q: QueryDef, project: Project, upto = q.steps.length): Promise<Compiled> {
  let sql: string;
  try {
    sql = await baseSql(q);
  } catch (e: any) {
    throw new StepError(e?.message ?? String(e), -1);
  }
  let columns: ColumnInfo[];
  try {
    columns = await describe(sql);
  } catch (e: any) {
    throw new StepError(cleanError(e), -1);
  }
  const ctx = stepContext(project);
  const n = Math.min(upto, q.steps.length);
  for (let i = 0; i < n; i++) {
    try {
      sql = await compileStep(q.steps[i], sql, columns, ctx);
      columns = await describe(sql);
    } catch (e: any) {
      throw new StepError(cleanError(e), i);
    }
  }
  return { sql, columns };
}

export function cleanError(e: any): string {
  const msg = String(e?.message ?? e);
  return msg.replace(/^.*?Error: /, '').replace(/\nLINE \d+:[\s\S]*$/, '').trim();
}

export interface RefreshResult {
  schemas: Record<string, ColumnInfo[]>;
  errors: Record<string, string>;
}

const materialized = new Set<string>();

export async function materialize(q: QueryDef, project: Project): Promise<ColumnInfo[]> {
  const { sql, columns } = await compileQuery(q, project);
  await dropTable(q.name);
  await exec(`CREATE TABLE ${qi(q.name)} AS SELECT ${normalizedSelect(columns)} FROM (${sql}) AS t`);
  materialized.add(q.name);
  return describe(`SELECT * FROM ${qi(q.name)}`);
}

export async function refreshAll(project: Project, only?: string[]): Promise<RefreshResult> {
  const schemas: Record<string, ColumnInfo[]> = {};
  const errors: Record<string, string> = {};
  // remove tabelas de consultas excluídas/renomeadas
  const names = new Set(project.queries.map((q) => q.name));
  for (const t of [...materialized]) {
    if (!names.has(t)) { await dropTable(t).catch(() => {}); materialized.delete(t); }
  }
  let pending = project.queries.filter((q) => !only || only.includes(q.id));
  // várias passadas resolvem dependências entre consultas (mesclar, acrescentar, SQL)
  for (let pass = 0; pass < project.queries.length + 1 && pending.length; pass++) {
    const failed: QueryDef[] = [];
    for (const q of pending) {
      try {
        schemas[q.name] = await materialize(q, project);
        delete errors[q.id];
      } catch (e: any) {
        errors[q.id] = e instanceof StepError ? e.message : cleanError(e);
        failed.push(q);
      }
    }
    if (failed.length === pending.length) break;
    pending = failed;
  }
  return { schemas, errors };
}

export async function tableSchema(name: string) {
  return describe(`SELECT * FROM ${qi(name)}`);
}
