import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Play, Save, Table2, History, Terminal } from 'lucide-react';
import type { QueryResult } from '../types';
import { uid, useStore } from '../store/store';
import { query } from '../engine/duckdb';
import { cleanError } from '../engine/pipeline';
import { qi } from '../engine/sql';
import { DataGrid, type GridColumn } from '../ui/DataGrid';
import { formatValue } from '../lib/format';
import { columnIcon } from '../report/FieldsPane';
import { downloadText, toCsv } from '../visuals/exportData';
import { uniqueQueryName } from '../store/actions';

const HIST_KEY = 'ds.sqlHistory';

function loadHistory(): string[] {
  try { return JSON.parse(localStorage.getItem(HIST_KEY) ?? '[]'); } catch { return []; }
}

export function SqlView() {
  const schemas = useStore((s) => s.schemas);
  const queries = useStore((s) => s.project.queries);
  const st = useStore.getState;
  const first = queries.find((q) => schemas[q.name])?.name;
  const [sql, setSql] = useState(() => (first ? `SELECT *\nFROM ${qi(first)}\nLIMIT 100` : 'SELECT 42 AS resposta'));
  const [res, setRes] = useState<QueryResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<string[]>(loadHistory);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const ta = useRef<HTMLTextAreaElement>(null);

  const run = async () => {
    const text = (ta.current && ta.current.selectionEnd > ta.current.selectionStart ? sql.slice(ta.current.selectionStart, ta.current.selectionEnd) : sql).trim();
    if (!text) return;
    setRunning(true);
    try {
      const r = await query(text);
      setRes(r); setErr(null);
      const h = [text, ...history.filter((x) => x !== text)].slice(0, 30);
      setHistory(h);
      try { localStorage.setItem(HIST_KEY, JSON.stringify(h)); } catch { /* ignora */ }
    } catch (e) {
      setErr(cleanError(e)); setRes(null);
    } finally { setRunning(false); }
  };

  useEffect(() => { if (first && !res && !err) run(); }, []);

  const cols: GridColumn[] = useMemo(() => (res?.columns ?? []).map((c) => ({
    key: c.name, label: c.name, width: 150,
    align: /INT|DOUBLE/.test(c.type) ? 'right' : 'left',
    render: (v: any) => (v === null ? 'null' : typeof v === 'number' ? formatValue(v) : String(v)),
  })), [res]);

  const insert = (text: string) => {
    const el = ta.current;
    if (!el) { setSql(sql + text); return; }
    const s = el.selectionStart, e = el.selectionEnd;
    setSql(sql.slice(0, s) + text + sql.slice(e));
    setTimeout(() => { el.focus(); el.selectionStart = el.selectionEnd = s + text.length; }, 0);
  };

  return (
    <div className="sql-view">
      <div className="sql-schema">
        <div className="pq-side-title">Tabelas</div>
        {queries.filter((q) => schemas[q.name]).map((q) => (
          <div key={q.id}>
            <div className="pq-query" onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(q.name)) n.delete(q.name); else n.add(q.name); return n; })} onDoubleClick={() => insert(qi(q.name))}>
              <Table2 size={14} /><span className="pq-query-name">{q.name}</span>
            </div>
            {open.has(q.name) && schemas[q.name].map((c) => (
              <div key={c.name} className="sql-col" onDoubleClick={() => insert(qi(c.name))} title="Duplo clique para inserir">
                {columnIcon(c.type, c.name)}<span>{c.name}</span><span className="muted small">{c.type}</span>
              </div>
            ))}
          </div>
        ))}
        <div className="pq-side-title sub"><History size={13} /> Histórico</div>
        {history.map((h, i) => <div key={i} className="sql-hist" title={h} onClick={() => setSql(h)}>{h.replace(/\s+/g, ' ').slice(0, 60)}</div>)}
      </div>
      <div className="sql-main">
        <div className="data-toolbar">
          <button className="btn primary sm" onClick={run} disabled={running}><Play size={14} /> {running ? 'Executando…' : 'Executar'}</button>
          <span className="muted small">Ctrl+Enter executa (ou só o trecho selecionado) · motor DuckDB</span>
          <span className="grow" />
          <button className="btn sm" disabled={!res} onClick={() => res && downloadText('consulta.csv', toCsv(res.columns.map((c) => c.name), res.columns.map((c) => c.name), res.rows))}><Download size={14} /> CSV</button>
          <button className="btn sm" onClick={() => {
            const id = uid('q');
            st().mutate((p) => { p.queries.push({ id, name: uniqueQueryName('Consulta SQL'), load: true, steps: [], source: { type: 'sql', sql } }); });
            st().refresh([id]).then(() => st().toast('Consulta salva como nova tabela do modelo', 'success'));
          }}><Save size={14} /> Salvar como tabela</button>
        </div>
        <textarea
          ref={ta}
          className="sql-editor mono"
          value={sql}
          spellCheck={false}
          onChange={(e) => setSql(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); }
            if (e.key === 'Tab') { e.preventDefault(); insert('  '); }
          }}
        />
        <div className="sql-result">
          {err && <div className="pq-error"><Terminal size={18} /><div><b>Erro</b><div className="mono">{err}</div></div></div>}
          {res && <DataGrid columns={cols} rows={res.rows} sortable rowNumbers rowHeight={26} emptyText="A consulta não retornou linhas" />}
        </div>
        <div className="status-bar">{res && <span>{res.rows.length.toLocaleString('pt-BR')} linhas · {res.columns.length} colunas · {res.ms} ms</span>}</div>
      </div>
    </div>
  );
}
