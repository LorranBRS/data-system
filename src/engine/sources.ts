// Carregamento das fontes de dados para tabelas brutas no DuckDB.
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import type { FileFormat, QueryDef, SourceDef } from '../types';
import { exec, registerBuffer } from './duckdb';
import { qi, ql } from './sql';
import { sampleCsv } from './sample';
import { isDesktop, readLocalFile } from '../platform/desktop';

const memBlobs = new Map<string, Uint8Array>();

export async function putBlob(key: string, bytes: Uint8Array) {
  memBlobs.set(key, bytes);
  try { await idbSet('blob:' + key, bytes); } catch { /* armazenamento indisponível */ }
}

export async function getBlob(key: string): Promise<Uint8Array | undefined> {
  if (memBlobs.has(key)) return memBlobs.get(key);
  try {
    const b = (await idbGet('blob:' + key)) as Uint8Array | undefined;
    if (b) memBlobs.set(key, b);
    return b;
  } catch { return undefined; }
}

export async function deleteBlob(key: string) {
  memBlobs.delete(key);
  try { await idbDel('blob:' + key); } catch { /* ignora */ }
}

export function detectFormat(fileName: string): FileFormat | null {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  if (ext === 'csv' || ext === 'txt') return 'csv';
  if (ext === 'tsv') return 'tsv';
  if (ext === 'json' || ext === 'ndjson' || ext === 'jsonl') return 'json';
  if (ext === 'parquet') return 'parquet';
  if (ext === 'xlsx' || ext === 'xls' || ext === 'xlsm' || ext === 'ods') return 'xlsx';
  return null;
}

export async function excelSheets(bytes: Uint8Array): Promise<string[]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(bytes, { type: 'array', bookSheets: true });
  return wb.SheetNames;
}

async function excelToCsv(bytes: Uint8Array, sheet?: string): Promise<Uint8Array> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(bytes, { type: 'array', cellDates: true });
  const name = sheet && wb.SheetNames.includes(sheet) ? sheet : wb.SheetNames[0];
  const csv = XLSX.utils.sheet_to_csv(wb.Sheets[name], { blankrows: false, dateNF: 'yyyy-mm-dd' });
  return new TextEncoder().encode(csv);
}

const encoder = new TextEncoder();

async function loadBytes(rawTable: string, fileId: string, format: FileFormat, bytes: Uint8Array, opts: { sheet?: string; delimiter?: string; header?: boolean }) {
  let fmt = format;
  let data = bytes;
  if (fmt === 'xlsx') { data = await excelToCsv(bytes, opts.sheet); fmt = 'csv'; }
  const fname = `${fileId}.${fmt === 'tsv' ? 'csv' : fmt}`;
  await registerBuffer(fname, data);
  let reader: string;
  if (fmt === 'csv' || fmt === 'tsv') {
    const parts = [`header = ${opts.header === false ? 'false' : 'true'}`, 'sample_size = 20000'];
    const delim = fmt === 'tsv' ? '\t' : opts.delimiter;
    if (delim) parts.push(`delim = ${ql(delim)}`);
    reader = `read_csv_auto(${ql(fname)}, ${parts.join(', ')})`;
  } else if (fmt === 'json') {
    reader = `read_json_auto(${ql(fname)})`;
  } else {
    reader = `read_parquet(${ql(fname)})`;
  }
  await exec(`CREATE OR REPLACE TABLE ${qi(rawTable)} AS SELECT * FROM ${reader}`);
}

export const rawTableName = (q: QueryDef) => `__src_${q.id}`;

/**
 * Materializa a fonte de uma consulta e devolve o SQL base (SELECT ...) a partir do qual as etapas são aplicadas.
 */
export async function loadSource(q: QueryDef): Promise<string> {
  const src: SourceDef = q.source;
  const raw = rawTableName(q);
  switch (src.type) {
    case 'file': {
      let bytes: Uint8Array | undefined;
      // no app desktop, relê o arquivo original do disco (como o Power BI faz ao atualizar)
      if (src.path && isDesktop) {
        try {
          bytes = await readLocalFile(src.path);
          await putBlob(src.blobKey, bytes);
        } catch { /* arquivo movido/apagado: usa a cópia salva no projeto */ }
      }
      if (!bytes) bytes = await getBlob(src.blobKey);
      if (!bytes) throw new Error(`Arquivo "${src.path ?? src.fileName}" não está mais disponível. Importe-o novamente.`);
      await loadBytes(raw, q.id, src.format, bytes, src);
      return `SELECT * FROM ${qi(raw)}`;
    }
    case 'url': {
      const res = await fetch(src.url);
      if (!res.ok) throw new Error(`Falha ao baixar ${src.url}: HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      await loadBytes(raw, q.id, src.format, bytes, {});
      return `SELECT * FROM ${qi(raw)}`;
    }
    case 'sample': {
      const csv = sampleCsv(src.table);
      await loadBytes(raw, q.id, 'csv', encoder.encode(csv), {});
      return `SELECT * FROM ${qi(raw)}`;
    }
    case 'manual': {
      if (!src.columns.length) return 'SELECT NULL AS "Coluna1" WHERE false';
      const rows = src.rows.filter((r) => r.some((c) => c !== ''));
      if (!rows.length) return `SELECT ${src.columns.map((c) => `NULL::VARCHAR AS ${qi(c)}`).join(', ')} WHERE false`;
      const csv = [src.columns, ...rows].map((r) => r.map((v) => (/[",\n]/.test(v ?? '') ? '"' + v.replace(/"/g, '""') + '"' : v ?? '')).join(',')).join('\n');
      await loadBytes(raw, q.id, 'csv', encoder.encode(csv), {});
      return `SELECT * FROM ${qi(raw)}`;
    }
    case 'sql':
      return src.sql.trim().replace(/;\s*$/, '');
  }
}

export function sourceLabel(src: SourceDef): string {
  switch (src.type) {
    case 'file': return `${src.format.toUpperCase()} · ${src.path ?? src.fileName}${src.sheet ? ` [${src.sheet}]` : ''}`;
    case 'url': return `Web · ${src.url}`;
    case 'sql': return 'Consulta SQL';
    case 'manual': return 'Dados inseridos manualmente';
    case 'sample': return `Exemplo · ${src.table}`;
  }
}
