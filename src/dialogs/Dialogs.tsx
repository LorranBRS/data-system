import { useEffect, useState } from 'react';
import { Download, Code2 } from 'lucide-react';
import { useStore, emptyProject } from '../store/store';
import { Field, Modal, PromptDialog } from '../ui/primitives';
import { GetDataDialog } from './GetDataDialog';
import { MeasureDialog } from './MeasureDialog';
import { findVisual } from '../store/actions';
import { visualDataQuery, downloadText, toCsv } from '../visuals/exportData';
import { useModel, slicerToFilter } from '../visuals/useVisualData';
import { query } from '../engine/duckdb';
import { cleanError, invalidateSource } from '../engine/pipeline';
import { DataGrid } from '../ui/DataGrid';
import { formatValue } from '../lib/format';
import { createRelationship } from '../views/ModelView';
import { sampleProject } from '../store/sampleProject';
import { DAX_FUNCTIONS } from '../engine/dax';
import type { FilterDef } from '../types';

export function Dialogs() {
  const dialog = useStore((s) => s.dialog);
  const close = useStore((s) => s.closeDialog);
  if (!dialog) return null;
  switch (dialog.kind) {
    case 'getData': return <GetDataDialog onClose={close} initialTab={dialog.payload?.tab} />;
    case 'measure': return <MeasureDialog payload={dialog.payload ?? {}} onClose={close} />;
    case 'prompt': return <PromptDialog {...dialog.payload} onClose={close} />;
    case 'visualData': return <VisualDataDialog payload={dialog.payload} onClose={close} />;
    case 'relationship': return <RelationshipDialog onClose={close} />;
    case 'loadSample': return <LoadSampleDialog onClose={close} />;
    case 'newProject': return <ConfirmNew onClose={close} />;
    case 'sortBy': return <SortByDialog payload={dialog.payload} onClose={close} />;
    case 'editSource': return <EditSourceDialog payload={dialog.payload} onClose={close} />;
    case 'help': return <HelpDialog onClose={close} />;
    default: return null;
  }
}

function VisualDataDialog({ payload, onClose }: { payload: { visualId: string; pageId: string; download?: boolean }; onClose: () => void }) {
  const project = useStore((s) => s.project);
  const cross = useStore((s) => s.crossFilters[payload.pageId]);
  const model = useModel();
  const [state, setState] = useState<{ rows: any[]; keys: string[]; headers: string[]; sql: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showSql, setShowSql] = useState(false);
  const found = findVisual(project, payload.visualId);

  useEffect(() => {
    if (!found) return;
    const { visual, page } = found;
    const filters: FilterDef[] = [...project.reportFilters, ...page.filters, ...visual.filters];
    for (const o of page.visuals) if (o.id !== visual.id && o.type === 'slicer') { const f = slicerToFilter(o); if (f) filters.push(f); }
    const conds = cross && cross.sourceVisualId !== visual.id ? cross.conditions : [];
    try {
      const q = visualDataQuery(visual, model, filters, conds);
      if (!q) { setErr('O visual não tem campos'); return; }
      query(q.sql).then((r) => {
        const keys = [...q.dimAliases, ...q.valueAliases];
        setState({ rows: r.rows, keys, headers: q.headers, sql: q.sql });
        if (payload.download) {
          downloadText('dados-visual.csv', toCsv(q.headers, keys, r.rows));
          onClose();
        }
      }).catch((e) => setErr(cleanError(e)));
    } catch (e: any) { setErr(e.message); }
  }, []);

  if (payload.download && !err) return null;
  return (
    <Modal title="Dados do visual" onClose={onClose} width={920} footer={<>
      <button className="btn" onClick={() => setShowSql(!showSql)}><Code2 size={14} /> {showSql ? 'Ocultar' : 'Mostrar'} SQL</button>
      <span className="grow muted small">{state ? `${state.rows.length.toLocaleString('pt-BR')} linhas` : ''}</span>
      <button className="btn primary" disabled={!state} onClick={() => state && downloadText('dados-visual.csv', toCsv(state.headers, state.keys, state.rows))}><Download size={14} /> Exportar CSV</button>
    </>}>
      {err && <div className="error-text">{err}</div>}
      {showSql && state && <pre className="sql-preview">{state.sql}</pre>}
      {state && (
        <div style={{ height: 420 }}>
          <DataGrid
            columns={state.keys.map((k, i) => ({ key: k, label: state.headers[i], align: k.startsWith('v') ? 'right' : 'left', render: (v: any) => (v === null ? '(Em branco)' : typeof v === 'number' ? formatValue(v) : String(v)) }))}
            rows={state.rows}
            sortable
            rowHeight={26}
          />
        </div>
      )}
    </Modal>
  );
}

function RelationshipDialog({ onClose }: { onClose: () => void }) {
  const schemas = useStore((s) => s.schemas);
  const tables = useStore((s) => s.project.queries).filter((q) => q.load && schemas[q.name]).map((q) => q.name);
  const [a, setA] = useState({ table: tables[0] ?? '', column: schemas[tables[0]]?.[0]?.name ?? '' });
  const [b, setB] = useState({ table: tables[1] ?? tables[0] ?? '', column: schemas[tables[1] ?? tables[0]]?.[0]?.name ?? '' });
  const pick = (side: typeof a, set: (v: typeof a) => void, label: string) => (
    <div className="grow">
      <Field label={label}><select value={side.table} onChange={(e) => set({ table: e.target.value, column: schemas[e.target.value]?.[0]?.name ?? '' })}>{tables.map((t) => <option key={t}>{t}</option>)}</select></Field>
      <Field label="Coluna"><select value={side.column} onChange={(e) => set({ ...side, column: e.target.value })}>{schemas[side.table]?.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
    </div>
  );
  return (
    <Modal title="Novo relacionamento" onClose={onClose} width={600} footer={<>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn primary" disabled={a.table === b.table} onClick={async () => { await createRelationship(a, b); onClose(); }}>OK</button>
    </>}>
      <div className="row gap">{pick(a, setA, 'Primeira tabela')}{pick(b, setB, 'Segunda tabela')}</div>
      <div className="hint-box">A cardinalidade (muitos-para-um) e a direção são detectadas automaticamente pela unicidade dos valores.</div>
    </Modal>
  );
}

function LoadSampleDialog({ onClose }: { onClose: () => void }) {
  const hasContent = useStore((s) => s.project.queries.length > 0);
  const load = async () => {
    onClose();
    const st = useStore.getState();
    await st.setProject(sampleProject());
    st.setView('report');
    st.toast('Projeto de exemplo carregado: 3 anos de vendas, 4 tabelas, 9 medidas e 2 páginas', 'success');
  };
  useEffect(() => { if (!hasContent) load(); }, []);
  if (!hasContent) return null;
  return (
    <Modal title="Carregar dados de exemplo" onClose={onClose} width={460} footer={<>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn primary" onClick={load}>Substituir projeto atual</button>
    </>}>
      <p>O projeto de exemplo substituirá o relatório atual. Salve-o antes (Arquivo › Salvar) se quiser mantê-lo.</p>
    </Modal>
  );
}

function ConfirmNew({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Novo relatório" onClose={onClose} width={440} footer={<>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn primary" onClick={async () => { onClose(); await useStore.getState().setProject(emptyProject()); }}>Criar novo</button>
    </>}>
      <p>O relatório atual será fechado. Alterações não salvas em arquivo serão perdidas.</p>
    </Modal>
  );
}

function SortByDialog({ payload, onClose }: { payload: { table: string; column: string }; onClose: () => void }) {
  const cols = useStore((s) => s.schemas[payload.table]) ?? [];
  const current = useStore((s) => s.project.columnSettings[`${payload.table}.${payload.column}`]?.sortBy ?? '');
  const [v, setV] = useState(current);
  return (
    <Modal title={`Classificar "${payload.column}" por coluna`} onClose={onClose} width={420} footer={<>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn primary" onClick={() => { useStore.getState().mutate((p) => { const k = `${payload.table}.${payload.column}`; p.columnSettings[k] = { ...p.columnSettings[k], sortBy: v || undefined }; }); onClose(); }}>OK</button>
    </>}>
      <Field label="Ordenar pelos valores de" hint="Ex.: ordenar Nome do mês pelo número do mês.">
        <select value={v} onChange={(e) => setV(e.target.value)}>
          <option value="">(a própria coluna)</option>
          {cols.filter((c) => c.name !== payload.column).map((c) => <option key={c.name}>{c.name}</option>)}
        </select>
      </Field>
    </Modal>
  );
}

function EditSourceDialog({ payload, onClose }: { payload: { queryId: string }; onClose: () => void }) {
  const q = useStore((s) => s.project.queries.find((x) => x.id === payload.queryId));
  const [sql, setSql] = useState(q?.source.type === 'sql' ? q.source.sql : '');
  const [url, setUrl] = useState(q?.source.type === 'url' ? q.source.url : '');
  const [manual, setManual] = useState(q?.source.type === 'manual' ? [q.source.columns.join('\t'), ...q.source.rows.map((r) => r.join('\t'))].join('\n') : '');
  if (!q) return null;
  const save = () => {
    const st = useStore.getState();
    st.mutate((p) => {
      const qq = p.queries.find((x) => x.id === q.id)!;
      if (qq.source.type === 'sql') qq.source.sql = sql;
      if (qq.source.type === 'url') qq.source.url = url;
      if (qq.source.type === 'manual') {
        const lines = manual.split('\n').filter((l) => l.trim());
        qq.source.columns = (lines[0] ?? '').split('\t');
        qq.source.rows = lines.slice(1).map((l) => l.split('\t'));
      }
    });
    invalidateSource(q.id);
    st.refresh([q.id]);
    onClose();
  };
  return (
    <Modal title={`Fonte de "${q.name}"`} onClose={onClose} width={700} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={save}>Salvar</button></>}>
      {q.source.type === 'sql' && <Field label="SQL"><textarea rows={12} className="mono" value={sql} onChange={(e) => setSql(e.target.value)} /></Field>}
      {q.source.type === 'url' && <Field label="URL"><input value={url} onChange={(e) => setUrl(e.target.value)} /></Field>}
      {q.source.type === 'manual' && <Field label="Dados (separados por tabulação; primeira linha = cabeçalho)"><textarea rows={12} className="mono" value={manual} onChange={(e) => setManual(e.target.value)} /></Field>}
    </Modal>
  );
}

function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Guia rápido do Data System" onClose={onClose} width={760}>
      <div className="help">
        <h3>Fluxo de trabalho</h3>
        <ol>
          <li><b>Obter dados</b>: importe CSV, Excel, JSON, Parquet, URLs, digite dados ou use SQL. Tudo é processado localmente pelo DuckDB no navegador.</li>
          <li><b>Transformar</b> (Editor de Consultas): limpe e modele os dados com etapas aplicadas — filtrar, remover colunas, alterar tipos, mesclar, acrescentar, agrupar, dinamizar e mais.</li>
          <li><b>Modelo</b>: relacione tabelas fato e dimensão (esquema estrela). Use “Detectar automaticamente”.</li>
          <li><b>Medidas</b>: crie cálculos com DAX (ex.: <code>DIVIDE([Lucro], [Receita Total])</code>).</li>
          <li><b>Relatório</b>: monte visuais, segmentações e filtros; clique nos gráficos para filtragem cruzada e use drill-down em hierarquias.</li>
        </ol>
        <h3>Funções DAX suportadas</h3>
        <p className="mono small">{DAX_FUNCTIONS.join(' · ')}</p>
        <p>Referências: <code>Tabela[Coluna]</code>, <code>'Tabela com espaço'[Coluna]</code>, <code>[Outra Medida]</code>. Operadores: <code>+ - * / &amp; = &lt;&gt; &lt; &gt; &lt;= &gt;= &amp;&amp; || IN {'{…}'}</code>.</p>
        <h3>Atalhos</h3>
        <ul>
          <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd>: desfazer / refazer</li>
          <li><kbd>Delete</kbd>: remover o visual selecionado · <kbd>Ctrl</kbd>+<kbd>D</kbd>: duplicar</li>
          <li><kbd>Ctrl</kbd>+<kbd>S</kbd>: salvar projeto (.dsproj) · <kbd>Ctrl</kbd>+<kbd>Enter</kbd>: executar SQL</li>
          <li><kbd>Ctrl</kbd>+clique em botões de segmentação: seleção múltipla</li>
        </ul>
        <h3>Seus dados</h3>
        <p>Nada é enviado a servidores. O projeto é salvo automaticamente no navegador e pode ser exportado como arquivo <code>.dsproj</code> (com os dados embutidos).</p>
      </div>
    </Modal>
  );
}
