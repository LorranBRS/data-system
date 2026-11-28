import { useEffect, useMemo, useState } from 'react';
import { Calculator, Table2, Wand2, BarChartHorizontal } from 'lucide-react';
import type { ColumnInfo, FormatKind, Row } from '../types';
import { useStore } from '../store/store';
import { query } from '../engine/duckdb';
import { col, isDateType, isNumericType, qi, typeLabel } from '../engine/sql';
import { DataGrid, type GridColumn } from '../ui/DataGrid';
import { formatValue } from '../lib/format';
import { columnIcon } from '../report/FieldsPane';

export function DataView() {
  const project = useStore((s) => s.project);
  const schemas = useStore((s) => s.schemas);
  const version = useStore((s) => s.dataVersion);
  const wanted = useStore((s) => s.dataViewTable);
  const st = useStore.getState;
  const tables = project.queries.filter((q) => q.load && schemas[q.name]);
  const [table, setTable] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [count, setCount] = useState(0);
  const [selCol, setSelCol] = useState<string | null>(null);
  const current = table && schemas[table] ? table : wanted && schemas[wanted] ? wanted : tables[0]?.name ?? null;

  useEffect(() => { if (wanted && schemas[wanted]) { setTable(wanted); useStore.setState({ dataViewTable: null }); } }, [wanted, schemas]);

  useEffect(() => {
    if (!current) return;
    let alive = true;
    Promise.all([query(`SELECT * FROM ${qi(current)} LIMIT 5000`), query(`SELECT count(*) AS n FROM ${qi(current)}`)])
      .then(([r, c]) => { if (alive) { setRows(r.rows); setCount(Number(c.rows[0].n)); } })
      .catch(() => {});
    return () => { alive = false; };
  }, [current, version]);

  const cols = current ? schemas[current] : [];
  const gridCols: GridColumn[] = useMemo(() => cols.map((c) => {
    const s = project.columnSettings[`${current}.${c.name}`];
    return {
      key: c.name,
      width: 150,
      label: <span className="pq-head"><span className="type-badge">{typeLabel(c.type)}</span><span className="pq-name">{c.name}</span></span>,
      align: isNumericType(c.type) ? 'right' : 'left',
      render: (v: any) => (v === null ? '' : typeof v === 'number' ? formatValue(v, s?.format ?? 'auto') : String(v)),
      onHeaderClick: () => setSelCol(c.name),
    };
  }), [cols, current, project.columnSettings]);

  if (!tables.length) {
    return <div className="empty-view"><Table2 size={44} strokeWidth={1.2} /><h2>Exibição de dados</h2><p>Nenhuma tabela carregada.</p><button className="btn primary" onClick={() => st().openDialog('getData')}>Obter dados</button></div>;
  }

  return (
    <div className="data-view">
      <div className="data-tables">
        <div className="pq-side-title">Tabelas</div>
        {tables.map((t) => (
          <div key={t.id} className={'pq-query' + (t.name === current ? ' active' : '')} onClick={() => { setTable(t.name); setSelCol(null); }}>
            <Table2 size={14} /><span className="pq-query-name">{t.name}</span><span className="muted small">{schemas[t.name].length}</span>
          </div>
        ))}
      </div>
      <div className="data-main">
        <div className="data-toolbar">
          <b>{current}</b>
          <span className="muted">{count.toLocaleString('pt-BR')} linhas · {cols.length} colunas{count > 5000 ? ' · exibindo 5.000' : ''}</span>
          <span className="grow" />
          <button className="btn sm" onClick={() => st().openDialog('measure', { table: current })}><Calculator size={14} /> Nova medida</button>
          <button className="btn sm" onClick={() => { const q = project.queries.find((x) => x.name === current); if (q) { st().setEditingQuery(q.id); st().setView('transform'); } }}><Wand2 size={14} /> Transformar</button>
        </div>
        <div className="data-grid-wrap">
          <DataGrid columns={gridCols} rows={rows} sortable rowNumbers selectedColumn={selCol} rowHeight={26} />
        </div>
      </div>
      {selCol && current && cols.find((c) => c.name === selCol) && (
        <ColumnProfile table={current} column={cols.find((c) => c.name === selCol)!} onClose={() => setSelCol(null)} />
      )}
    </div>
  );
}

function ColumnProfile({ table, column, onClose }: { table: string; column: ColumnInfo; onClose: () => void }) {
  const version = useStore((s) => s.dataVersion);
  const setting = useStore((s) => s.project.columnSettings[`${table}.${column.name}`]);
  const allCols = useStore((s) => s.schemas[table]);
  const [stats, setStats] = useState<Row | null>(null);
  const [top, setTop] = useState<Row[]>([]);
  const [hist, setHist] = useState<Row[]>([]);
  const numeric = isNumericType(column.type);
  const c = col(table, column.name);

  useEffect(() => {
    let alive = true;
    const numStats = numeric ? `, avg(${c}) AS avg, median(${c}) AS median, stddev_samp(${c}) AS sd, sum(${c}) AS sum` : '';
    const q1 = `SELECT count(*) AS n, count(${c}) AS nn, count(DISTINCT ${c}) AS d, min(${c}) AS mn, max(${c}) AS mx${numStats} FROM ${qi(table)}`;
    const q2 = `SELECT ${c} AS v, count(*) AS n FROM ${qi(table)} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`;
    const q3 = numeric
      ? `WITH b AS (SELECT min(${c}) AS lo, max(${c}) AS hi FROM ${qi(table)})
         SELECT least(floor((${c} - lo) / nullif((hi - lo) / 12.0, 0)), 11) AS bin, min(${c}) AS lo, max(${c}) AS hi, count(*) AS n
         FROM ${qi(table)}, b WHERE ${c} IS NOT NULL GROUP BY 1 ORDER BY 1`
      : null;
    Promise.all([query(q1), query(q2), q3 ? query(q3) : Promise.resolve(null)]).then(([a, b, h]) => {
      if (!alive) return;
      setStats(a.rows[0]); setTop(b.rows); setHist(h?.rows ?? []);
    }).catch(() => {});
    return () => { alive = false; };
  }, [table, column.name, version]);

  const set = (patch: any) => useStore.getState().mutate((p) => { p.columnSettings[`${table}.${column.name}`] = { ...p.columnSettings[`${table}.${column.name}`], ...patch }; });
  const maxTop = Math.max(1, ...top.map((t) => t.n));
  const maxHist = Math.max(1, ...hist.map((t) => t.n));
  const f = (v: any) => (v === null || v === undefined ? '—' : typeof v === 'number' ? formatValue(v) : String(v));

  return (
    <div className="profile-pane">
      <div className="pq-side-title"><BarChartHorizontal size={14} /> Perfil da coluna<button className="icon-btn xs" onClick={onClose}>✕</button></div>
      <div className="pad-sm">
        <div className="profile-name">{columnIcon(column.type, column.name)} <b>{column.name}</b> <span className="muted small">{column.type}</span></div>
        {stats && (
          <table className="stats">
            <tbody>
              <tr><td>Linhas</td><td>{f(stats.n)}</td></tr>
              <tr><td>Valores distintos</td><td>{f(stats.d)}{stats.d === stats.n ? ' (únicos)' : ''}</td></tr>
              <tr><td>Vazios (nulos)</td><td>{f(stats.n - stats.nn)} ({formatValue(stats.n ? (stats.n - stats.nn) / stats.n : 0, 'percent', 1)})</td></tr>
              <tr><td>Mínimo</td><td>{f(stats.mn)}</td></tr>
              <tr><td>Máximo</td><td>{f(stats.mx)}</td></tr>
              {numeric && <><tr><td>Soma</td><td>{f(stats.sum)}</td></tr><tr><td>Média</td><td>{f(stats.avg)}</td></tr><tr><td>Mediana</td><td>{f(stats.median)}</td></tr><tr><td>Desvio padrão</td><td>{f(stats.sd)}</td></tr></>}
            </tbody>
          </table>
        )}
        {numeric && hist.length > 0 && (
          <>
            <div className="fmt-section">Distribuição</div>
            <div className="histogram">
              {hist.map((h, i) => <div key={i} className="hbar" style={{ height: `${(h.n / maxHist) * 100}%` }} title={`${f(h.lo)} – ${f(h.hi)}: ${h.n}`} />)}
            </div>
          </>
        )}
        <div className="fmt-section">Valores mais frequentes</div>
        {top.map((t, i) => (
          <div key={i} className="topval">
            <div className="topval-bar" style={{ width: `${(t.n / maxTop) * 100}%` }} />
            <span className="topval-label">{t.v === null ? '(Em branco)' : f(t.v)}</span>
            <span className="topval-n">{f(t.n)}</span>
          </div>
        ))}
        <div className="fmt-section">Propriedades no modelo</div>
        <label className="field"><span className="field-label">Formato</span>
          <select value={setting?.format ?? 'auto'} onChange={(e) => set({ format: e.target.value as FormatKind })}>
            <option value="auto">Automático</option><option value="number">Número (2 casas)</option><option value="integer">Número inteiro</option>
            <option value="currency">Moeda (R$)</option><option value="percent">Porcentagem</option><option value="text">Texto</option>
          </select>
        </label>
        <label className="field"><span className="field-label">Resumo padrão</span>
          <select value={setting?.summarize ?? ''} onChange={(e) => set({ summarize: e.target.value || undefined })}>
            <option value="">Automático</option><option value="sum">Soma</option><option value="avg">Média</option><option value="min">Mínimo</option><option value="max">Máximo</option><option value="count">Contagem</option><option value="countDistinct">Contagem distinta</option><option value="none">Não resumir</option>
          </select>
        </label>
        <label className="field"><span className="field-label">Classificar por coluna</span>
          <select value={setting?.sortBy ?? ''} onChange={(e) => set({ sortBy: e.target.value || undefined })}>
            <option value="">(ela mesma)</option>
            {allCols.filter((x) => x.name !== column.name).map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
          </select>
        </label>
        <label className="toggle-inline"><input type="checkbox" checked={!!setting?.hidden} onChange={(e) => set({ hidden: e.target.checked })} /> Ocultar no relatório</label>
        {isDateType(column.type) && <div className="hint-box">Dica: crie uma <b>Tabela de calendário</b> em Obter dados para análises por ano, mês e trimestre.</div>}
      </div>
    </div>
  );
}
