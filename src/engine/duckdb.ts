// Motor analítico: DuckDB compilado para WebAssembly, rodando 100% no navegador.
import * as duckdb from '@duckdb/duckdb-wasm';
import mvpWasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import mvpWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import ehWasm from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import ehWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import type { ColumnInfo, QueryResult, Row } from '../types';
import { qi } from './sql';

let dbPromise: Promise<{ db: duckdb.AsyncDuckDB; conn: duckdb.AsyncDuckDBConnection }> | null = null;

export function getDB() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const bundles: duckdb.DuckDBBundles = {
        mvp: { mainModule: mvpWasm, mainWorker: mvpWorker },
        eh: { mainModule: ehWasm, mainWorker: ehWorker },
      };
      const bundle = await duckdb.selectBundle(bundles);
      const worker = new Worker(bundle.mainWorker!);
      const logger = new duckdb.VoidLogger();
      const db = new duckdb.AsyncDuckDB(logger, worker);
      await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
      const conn = await db.connect();
      return { db, conn };
    })();
  }
  return dbPromise;
}

// ---------- Conversão Arrow -> JS ----------

const TYPE_INT = 2, TYPE_DECIMAL = 7, TYPE_DATE = 8, TYPE_TIMESTAMP = 10;

function pad(n: number) { return n < 10 ? '0' + n : String(n); }

function formatDate(ms: number, withTime: boolean) {
  const d = new Date(ms);
  if (isNaN(d.getTime())) return null;
  const s = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  if (!withTime) return s;
  return `${s} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function decimalToNumber(words: Uint32Array, scale: number): number {
  let v = 0n;
  for (let i = words.length - 1; i >= 0; i--) v = (v << 32n) | BigInt(words[i]);
  const bits = BigInt(words.length * 32);
  if (words[words.length - 1] & 0x80000000) v = v - (1n << bits);
  return Number(v) / Math.pow(10, scale);
}

function convertValue(v: any, typeId: number, type: any): any {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') {
    if (typeId === TYPE_TIMESTAMP) {
      const unit = type?.unit ?? 2; // 0 s, 1 ms, 2 us, 3 ns
      const ms = unit === 0 ? Number(v) * 1000 : unit === 1 ? Number(v) : unit === 2 ? Number(v / 1000n) : Number(v / 1000000n);
      return formatDate(ms, true);
    }
    return Number(v);
  }
  if (typeId === TYPE_DATE) {
    if (v instanceof Date) return formatDate(v.getTime(), false);
    if (typeof v === 'number') return formatDate(v, false);
  }
  if (typeId === TYPE_TIMESTAMP) {
    if (v instanceof Date) return formatDate(v.getTime(), true);
    if (typeof v === 'number') return formatDate(v, true);
  }
  if (typeId === TYPE_DECIMAL && v instanceof Uint32Array) return decimalToNumber(v, type?.scale ?? 0);
  if (v instanceof Uint32Array || v instanceof Int32Array) return Array.from(v).join(',');
  if (typeof v === 'object') {
    try { return JSON.stringify(typeof v.toJSON === 'function' ? v.toJSON() : v, (_k, x) => (typeof x === 'bigint' ? Number(x) : x)); } catch { return String(v); }
  }
  return v;
}

function arrowToResult(table: any): QueryResult {
  const fields = table.schema.fields as any[];
  const columns: ColumnInfo[] = fields.map((f) => ({ name: f.name, type: arrowTypeName(f.type) }));
  const vectors = fields.map((_f, i) => table.getChildAt(i));
  const n = table.numRows;
  const rows: Row[] = new Array(n);
  for (let r = 0; r < n; r++) {
    const row: Row = {};
    for (let c = 0; c < fields.length; c++) {
      row[fields[c].name] = convertValue(vectors[c]?.get(r), fields[c].type.typeId, fields[c].type);
    }
    rows[r] = row;
  }
  return { columns, rows };
}

function arrowTypeName(t: any): string {
  switch (t.typeId) {
    case TYPE_INT: return t.bitWidth >= 64 ? 'BIGINT' : 'INTEGER';
    case 3: return 'DOUBLE';
    case 5: case 20: return 'VARCHAR';
    case 6: return 'BOOLEAN';
    case TYPE_DECIMAL: return 'DOUBLE';
    case TYPE_DATE: return 'DATE';
    case TYPE_TIMESTAMP: return 'TIMESTAMP';
    default: return 'VARCHAR';
  }
}

// ---------- API pública ----------

export async function query(sql: string): Promise<QueryResult> {
  const { conn } = await getDB();
  const t0 = performance.now();
  const table = await conn.query(sql);
  const res = arrowToResult(table);
  res.ms = Math.round(performance.now() - t0);
  return res;
}

export async function exec(sql: string): Promise<void> {
  const { conn } = await getDB();
  await conn.query(sql);
}

export async function describe(sql: string): Promise<ColumnInfo[]> {
  const res = await query(`DESCRIBE ${sql}`);
  return res.rows.map((r) => ({ name: String(r.column_name), type: String(r.column_type) }));
}

export async function registerBuffer(name: string, bytes: Uint8Array) {
  const { db } = await getDB();
  try { await db.dropFile(name); } catch { /* ignora */ }
  await db.registerFileBuffer(name, bytes);
}

export async function tableExists(name: string) {
  const r = await query(`SELECT count(*) AS n FROM information_schema.tables WHERE table_name = '${name.replace(/'/g, "''")}'`);
  return Number(r.rows[0]?.n) > 0;
}

/** Converte tipos que o navegador não representa bem (DECIMAL, HUGEINT, LIST...) */
export function normalizedSelect(columns: ColumnInfo[]): string {
  if (!columns.length) return '*';
  return columns
    .map((c) => {
      const t = c.type.toUpperCase();
      const id = qi(c.name);
      if (/^(DECIMAL|HUGEINT|UHUGEINT|UBIGINT)/.test(t)) return `TRY_CAST(${id} AS DOUBLE) AS ${id}`;
      if (/^TIMESTAMP (WITH TIME ZONE)?/.test(t) || /^TIMESTAMP_(S|MS|NS)|TIMESTAMPTZ/.test(t)) return `CAST(${id} AS TIMESTAMP) AS ${id}`;
      if (/^(INTERVAL|BLOB|UUID|TIME|BIT|MAP|STRUCT|UNION|JSON)/.test(t) || /\[\]$/.test(t)) return `CAST(${id} AS VARCHAR) AS ${id}`;
      return id;
    })
    .join(', ');
}

export async function dropTable(name: string) {
  await exec(`DROP TABLE IF EXISTS ${qi(name)}`);
  await exec(`DROP VIEW IF EXISTS ${qi(name)}`);
}
