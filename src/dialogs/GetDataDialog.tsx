import { useRef, useState } from 'react';
import { CalendarDays, Code2, FileSpreadsheet, FileText, Globe, Keyboard, Sparkles, Upload, Plus, Trash2, Braces, Database } from 'lucide-react';
import type { FileFormat, QueryDef } from '../types';
import { uid, useStore } from '../store/store';
import { detectFormat, excelSheets, putBlob } from '../engine/sources';
import { uniqueQueryName } from '../store/actions';
import { calendarSql } from '../engine/sample';
import { isDesktop, pickDataFiles } from '../platform/desktop';
import { Field, Modal } from '../ui/primitives';
import { query } from '../engine/duckdb';
import { col, isDateType, qi } from '../engine/sql';

type Tab = 'file' | 'web' | 'manual' | 'sql' | 'calendar';

export function GetDataDialog({ onClose, initialTab }: { onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab ?? 'file');
  const st = useStore.getState;

  const finish = async (qs: QueryDef[], transform: boolean) => {
    st().mutate((p) => { p.queries.push(...qs); });
    onClose();
    await st().refresh(qs.map((q) => q.id));
    const errs = useStore.getState().queryErrors;
    const failed = qs.filter((q) => errs[q.id]);
    if (failed.length) st().toast(`Falha ao carregar ${failed.map((q) => q.name).join(', ')}: ${errs[failed[0].id]}`, 'error');
    else st().toast(`${qs.length} tabela(s) carregada(s)`, 'success');
    if (transform || failed.length) { st().setEditingQuery(qs[0].id); st().setView('transform'); }
  };

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'file', label: 'Arquivo', icon: <Upload size={16} /> },
    { id: 'web', label: 'Web (URL)', icon: <Globe size={16} /> },
    { id: 'manual', label: 'Inserir dados', icon: <Keyboard size={16} /> },
    { id: 'sql', label: 'Consulta SQL', icon: <Code2 size={16} /> },
    { id: 'calendar', label: 'Tabela de calendário', icon: <CalendarDays size={16} /> },
  ];

  return (
    <Modal title="Obter dados" onClose={onClose} width={820} className="getdata">
      <div className="getdata-body">
        <div className="getdata-tabs">
          {tabs.map((t) => <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.icon}{t.label}</button>)}
          <div className="grow" />
          <button onClick={() => { onClose(); st().openDialog('loadSample'); }}><Sparkles size={16} />Dados de exemplo</button>
        </div>
        <div className="getdata-content">
          {tab === 'file' && <FileTab onDone={finish} />}
          {tab === 'web' && <WebTab onDone={finish} />}
          {tab === 'manual' && <ManualTab onDone={finish} />}
          {tab === 'sql' && <SqlTab onDone={finish} />}
          {tab === 'calendar' && <CalendarTab onDone={finish} />}
        </div>
      </div>
    </Modal>
  );
}

type Done = (qs: QueryDef[], transform: boolean) => void;

function Actions({ disabled, onLoad, onTransform }: { disabled?: boolean; onLoad: () => void; onTransform: () => void }) {
  return (
    <div className="getdata-actions">
      <button className="btn" disabled={disabled} onClick={onTransform}>Transformar dados</button>
      <button className="btn primary" disabled={disabled} onClick={onLoad}>Carregar</button>
    </div>
  );
}

interface PendingFile { file: { name: string }; path?: string; format: FileFormat; bytes: Uint8Array; sheets?: string[]; chosen: string[] }

function FileTab({ onDone }: { onDone: Done }) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [over, setOver] = useState(false);
  const [delim, setDelim] = useState('');
  const [header, setHeader] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const addItems = async (items: { name: string; bytes: Uint8Array; path?: string }[]) => {
    setErr(null);
    const out: PendingFile[] = [];
    for (const it of items) {
      const format = detectFormat(it.name);
      if (!format) { setErr(`Formato não suportado: ${it.name}`); continue; }
      let sheets: string[] | undefined;
      if (format === 'xlsx') {
        try { sheets = await excelSheets(it.bytes); } catch (e: any) { setErr(`Não foi possível ler ${it.name}: ${e?.message ?? e}`); continue; }
      }
      out.push({ file: { name: it.name }, path: it.path, format, bytes: it.bytes, sheets, chosen: sheets ? [sheets[0]] : [] });
    }
    setFiles((f) => [...f, ...out]);
  };
  const add = async (list: FileList | null) => {
    if (!list) return;
    await addItems(await Promise.all(Array.from(list).map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
  };
  const browse = async () => {
    if (!isDesktop) { input.current?.click(); return; }
    try { await addItems(await pickDataFiles()); } catch (e: any) { setErr(String(e?.message ?? e)); }
  };

  const build = async () => {
    const qs: QueryDef[] = [];
    for (const f of files) {
      const blobKey = uid('b');
      await putBlob(blobKey, f.bytes);
      if (f.format === 'xlsx') {
        for (const sheet of f.chosen) {
          qs.push({ id: uid('q'), name: uniqueQueryName(f.chosen.length > 1 ? sheet : f.file.name), load: true, steps: [], source: { type: 'file', format: 'xlsx', fileName: f.file.name, blobKey, sheet, path: f.path } });
        }
      } else {
        qs.push({
          id: uid('q'), name: uniqueQueryName(f.file.name), load: true, steps: [],
          source: { type: 'file', format: f.format, fileName: f.file.name, blobKey, path: f.path, ...(f.format === 'csv' ? { delimiter: delim || undefined, header } : {}) },
        });
      }
    }
    // nomes únicos entre si
    const seen = new Set<string>();
    for (const q of qs) { let n = q.name, i = 2; while (seen.has(n)) n = `${q.name} (${i++})`; q.name = n; seen.add(n); }
    return qs;
  };

  const hasCsv = files.some((f) => f.format === 'csv');
  return (
    <div className="form">
      <div
        className={'dropzone' + (over ? ' over' : '')}
        onClick={browse}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
      >
        <Upload size={28} strokeWidth={1.4} />
        <b>Arraste arquivos aqui ou clique para escolher</b>
        <span className="muted">CSV, TXT, TSV, Excel (.xlsx/.xls/.ods), JSON, NDJSON, Parquet · os dados ficam no seu computador</span>
        <input ref={input} type="file" multiple hidden accept=".csv,.txt,.tsv,.xlsx,.xls,.xlsm,.ods,.json,.ndjson,.jsonl,.parquet" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>
      {err && <div className="error-text">{err}</div>}
      {files.map((f, i) => (
        <div key={i} className="file-row">
          {f.format === 'xlsx' ? <FileSpreadsheet size={18} /> : f.format === 'json' ? <Braces size={18} /> : f.format === 'parquet' ? <Database size={18} /> : <FileText size={18} />}
          <div className="grow">
            <b>{f.file.name}</b> <span className="muted small">{(f.bytes.length / 1024).toFixed(0)} KB · {f.format.toUpperCase()}{f.path ? ' · será relido do disco ao atualizar' : ''}</span>
            {f.sheets && (
              <div className="chips">
                {f.sheets.map((s) => (
                  <label key={s} className={'chip' + (f.chosen.includes(s) ? ' on' : '')}>
                    <input type="checkbox" hidden checked={f.chosen.includes(s)} onChange={() => setFiles((all) => all.map((x, j) => (j === i ? { ...x, chosen: x.chosen.includes(s) ? x.chosen.filter((y) => y !== s) : [...x.chosen, s] } : x)))} />
                    {s}
                  </label>
                ))}
              </div>
            )}
          </div>
          <button className="icon-btn" onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
        </div>
      ))}
      {hasCsv && (
        <div className="row gap">
          <Field label="Delimitador (CSV)">
            <select value={delim} onChange={(e) => setDelim(e.target.value)}>
              <option value="">Detectar automaticamente</option><option value=",">Vírgula (,)</option><option value=";">Ponto e vírgula (;)</option><option value={'\t'}>Tabulação</option><option value="|">Barra vertical (|)</option>
            </select>
          </Field>
          <Field label="Cabeçalho">
            <select value={header ? '1' : '0'} onChange={(e) => setHeader(e.target.value === '1')}><option value="1">Primeira linha é cabeçalho</option><option value="0">Sem cabeçalho</option></select>
          </Field>
        </div>
      )}
      <Actions disabled={!files.length || files.some((f) => f.sheets && !f.chosen.length)} onLoad={async () => onDone(await build(), false)} onTransform={async () => onDone(await build(), true)} />
    </div>
  );
}

function WebTab({ onDone }: { onDone: Done }) {
  const [url, setUrl] = useState('');
  const [format, setFormat] = useState<FileFormat | ''>('');
  const fmt = (format || detectFormat(url.split('?')[0]) || 'csv') as FileFormat;
  const make = (): QueryDef[] => [{ id: uid('q'), name: uniqueQueryName(url.split('/').pop()?.split('?')[0] || 'Web'), load: true, steps: [], source: { type: 'url', url, format: fmt } }];
  return (
    <div className="form">
      <Field label="URL do arquivo" hint="O servidor precisa permitir acesso pelo navegador (CORS). Funciona com CSV, JSON, Parquet e Excel públicos, ex.: arquivos raw do GitHub.">
        <input autoFocus placeholder="https://exemplo.com/dados.csv" value={url} onChange={(e) => setUrl(e.target.value)} />
      </Field>
      <Field label="Formato">
        <select value={format} onChange={(e) => setFormat(e.target.value as any)}>
          <option value="">Detectar pela extensão ({fmt.toUpperCase()})</option><option value="csv">CSV</option><option value="json">JSON</option><option value="parquet">Parquet</option><option value="xlsx">Excel</option>
        </select>
      </Field>
      <Actions disabled={!/^https?:\/\//.test(url)} onLoad={() => onDone(make(), false)} onTransform={() => onDone(make(), true)} />
    </div>
  );
}

function ManualTab({ onDone }: { onDone: Done }) {
  const [name, setName] = useState('Tabela');
  const [cols, setCols] = useState(['Coluna1', 'Coluna2']);
  const [rows, setRows] = useState<string[][]>([['', ''], ['', '']]);
  const make = (): QueryDef[] => [{ id: uid('q'), name: uniqueQueryName(name), load: true, steps: [], source: { type: 'manual', columns: cols, rows } }];
  const onPaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text');
    if (!text.includes('\t') && !text.includes('\n')) return;
    e.preventDefault();
    const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.length);
    const grid = lines.map((l) => l.split('\t'));
    const width = Math.max(...grid.map((r) => r.length));
    setCols(grid[0].concat(Array(width - grid[0].length).fill('')).map((c, i) => c || `Coluna${i + 1}`));
    setRows(grid.slice(1).map((r) => r.concat(Array(width - r.length).fill(''))));
  };
  return (
    <div className="form" onPaste={onPaste}>
      <Field label="Nome da tabela"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="muted small">Dica: cole (Ctrl+V) um intervalo copiado do Excel — a primeira linha vira o cabeçalho.</div>
      <div className="manual-grid">
        <table>
          <thead>
            <tr>
              <th />
              {cols.map((c, i) => <th key={i}><input value={c} onChange={(e) => setCols(cols.map((x, j) => (j === i ? e.target.value : x)))} /></th>)}
              <th><button className="icon-btn xs" title="Adicionar coluna" onClick={() => { setCols([...cols, `Coluna${cols.length + 1}`]); setRows(rows.map((r) => [...r, ''])); }}><Plus size={12} /></button></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri}>
                <td className="muted small">{ri + 1}</td>
                {r.map((v, ci) => <td key={ci}><input value={v} onChange={(e) => setRows(rows.map((x, j) => (j === ri ? x.map((y, k) => (k === ci ? e.target.value : y)) : x)))} /></td>)}
                <td><button className="icon-btn xs" onClick={() => setRows(rows.filter((_, j) => j !== ri))}><Trash2 size={12} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="btn sm" onClick={() => setRows([...rows, cols.map(() => '')])}><Plus size={13} /> Linha</button>
      </div>
      <Actions disabled={!cols.length || !name.trim()} onLoad={() => onDone(make(), false)} onTransform={() => onDone(make(), true)} />
    </div>
  );
}

function SqlTab({ onDone }: { onDone: Done }) {
  const queries = useStore((s) => s.project.queries);
  const [name, setName] = useState('Consulta SQL');
  const [sql, setSql] = useState(queries[0] ? `SELECT *\nFROM ${qi(queries[0].name)}` : "SELECT * FROM (VALUES (1, 'a'), (2, 'b')) AS t(id, letra)");
  const make = (): QueryDef[] => [{ id: uid('q'), name: uniqueQueryName(name), load: true, steps: [], source: { type: 'sql', sql } }];
  return (
    <div className="form">
      <Field label="Nome"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="SQL (DuckDB)" hint="Pode referenciar outras consultas pelo nome entre aspas duplas. Suporta JOIN, CTE (WITH), funções de janela, PIVOT, etc.">
        <textarea rows={9} className="mono" value={sql} onChange={(e) => setSql(e.target.value)} />
      </Field>
      <Actions disabled={!sql.trim()} onLoad={() => onDone(make(), false)} onTransform={() => onDone(make(), true)} />
    </div>
  );
}

function CalendarTab({ onDone }: { onDone: Done }) {
  const schemas = useStore((s) => s.schemas);
  const dateCols = Object.entries(schemas).flatMap(([t, cols]) => cols.filter((c) => isDateType(c.type)).map((c) => `${t}|${c.name}`));
  const year = new Date().getFullYear();
  const [start, setStart] = useState(`${year - 2}-01-01`);
  const [end, setEnd] = useState(`${year}-12-31`);
  const [busy, setBusy] = useState(false);
  const make = (): QueryDef[] => [{ id: uid('q'), name: uniqueQueryName('dCalendario'), load: true, steps: [], source: { type: 'sql', sql: calendarSql(start, end) } }];
  return (
    <div className="form">
      <div className="muted">Cria uma tabela de datas contínua com Ano, Trimestre, Mês, Nome do mês, Ano-Mês, Dia da semana e indicador de fim de semana — essencial para análises de tempo.</div>
      <div className="row gap">
        <Field label="Data inicial"><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Data final"><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      {dateCols.length > 0 && (
        <Field label="Ou usar o intervalo de uma coluna">
          <select defaultValue="" disabled={busy} onChange={async (e) => {
            if (!e.target.value) return;
            const [t, c] = e.target.value.split('|');
            setBusy(true);
            try {
              const r = await query(`SELECT CAST(min(${col(t, c)}) AS DATE) AS a, CAST(max(${col(t, c)}) AS DATE) AS b FROM ${qi(t)}`);
              const a = String(r.rows[0].a ?? start), b = String(r.rows[0].b ?? end);
              setStart(a.slice(0, 4) + '-01-01'); setEnd(b.slice(0, 4) + '-12-31');
            } finally { setBusy(false); }
          }}>
            <option value="">Escolha uma coluna de data…</option>
            {dateCols.map((d) => <option key={d} value={d}>{d.replace('|', ' › ')}</option>)}
          </select>
        </Field>
      )}
      <Actions disabled={!start || !end || start > end} onLoad={() => onDone(make(), false)} onTransform={() => onDone(make(), true)} />
    </div>
  );
}
