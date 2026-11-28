import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowDownAZ, ArrowUpAZ, CalendarDays, Check, ChevronDown, Code2, Columns3, Combine, Copy, Database, Eraser, Filter,
  FunctionSquare, GitMerge, Group, Hash, ListOrdered, Pencil, Plus, Replace, Rows3, Scissors, SplitSquareHorizontal, Table2, Trash2, Type, X, CaseSensitive, ArrowLeftRight, Layers,
} from 'lucide-react';
import type { ColumnInfo, QueryDef, Row, Step, StepKind } from '../types';
import { useStore } from '../store/store';
import { compileQuery, cleanError, StepError, invalidateSource } from '../engine/pipeline';
import { query, normalizedSelect } from '../engine/duckdb';
import { qi, typeLabel } from '../engine/sql';
import { STEP_LABELS, describeStep } from '../engine/steps';
import { sourceLabel } from '../engine/sources';
import { DataGrid, type GridColumn } from '../ui/DataGrid';
import { useMenu } from '../ui/primitives';
import { StepDialog, defaultStep } from './StepDialog';
import { deleteQuery, renameTable, uniqueQueryName } from '../store/actions';
import { formatValue } from '../lib/format';
import { uid } from '../store/store';

interface Preview {
  columns: ColumnInfo[];
  rows: Row[];
  total: number;
  sql: string;
  profile: Record<string, { valid: number; empty: number; distinct: number }>;
  ms: number;
}

export function TransformView() {
  const project = useStore((s) => s.project);
  const editingId = useStore((s) => s.editingQueryId);
  const errors = useStore((s) => s.queryErrors);
  const refreshing = useStore((s) => s.refreshing);
  const st = useStore.getState;
  const q = project.queries.find((x) => x.id === editingId) ?? project.queries[0];
  const [rawStepIdx, setStepIdx] = useState<number>(q ? q.steps.length - 1 : -1);
  // a etapa selecionada nunca pode passar da última (ex.: após desfazer)
  const stepIdx = q ? Math.min(rawStepIdx, q.steps.length - 1) : -1;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [err, setErr] = useState<{ msg: string; step: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [selCol, setSelCol] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ step: Step; replaceIndex?: number; columns?: ColumnInfo[] } | null>(null);
  const [showSql, setShowSql] = useState(false);
  const menu = useMenu();

  useEffect(() => { if (q) setStepIdx(q.steps.length - 1); setSelCol(null); }, [q?.id]);
  useEffect(() => { if (q && rawStepIdx > q.steps.length - 1) setStepIdx(q.steps.length - 1); }, [q?.steps.length]);

  const stepsKey = q ? JSON.stringify([q.source, q.steps.slice(0, stepIdx + 1)]) : '';
  useEffect(() => {
    if (!q) return;
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const { sql, columns } = await compileQuery(q, project, stepIdx + 1);
        const t0 = performance.now();
        const norm = normalizedSelect(columns);
        const [data, count] = await Promise.all([
          query(`SELECT ${norm} FROM (${sql}) AS t LIMIT 1000`),
          query(`SELECT count(*) AS n FROM (${sql}) AS t`),
        ]);
        const profParts = columns.slice(0, 120).flatMap((c, i) => [`count(${qi(c.name)}) AS "n${i}"`, `count(DISTINCT ${qi(c.name)}) AS "d${i}"`]);
        const prof = profParts.length ? await query(`SELECT count(*) AS total, ${profParts.join(', ')} FROM (SELECT * FROM (${sql}) AS t LIMIT 1000) AS s`) : null;
        const profile: Preview['profile'] = {};
        const pr = prof?.rows[0];
        if (pr) columns.slice(0, 120).forEach((c, i) => { profile[c.name] = { valid: pr['n' + i], empty: pr.total - pr['n' + i], distinct: pr['d' + i] }; });
        if (alive) {
          setPreview({ columns, rows: data.rows, total: Number(count.rows[0].n), sql, profile, ms: Math.round(performance.now() - t0) });
          setErr(null);
        }
      } catch (e: any) {
        if (alive) { setErr({ msg: e instanceof StepError ? e.message : cleanError(e), step: e instanceof StepError ? e.stepIndex : stepIdx }); setPreview(null); }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [stepsKey, q?.id, project.queries.length]);

  const columns = preview?.columns ?? [];

  const addStep = (step: Step) => {
    if (!q) return;
    st().mutate((p) => {
      const qq = p.queries.find((x) => x.id === q.id)!;
      qq.steps.splice(stepIdx + 1, 0, step);
    });
    setStepIdx(stepIdx + 1);
  };
  const saveStep = (step: Step, replaceIndex?: number) => {
    if (replaceIndex === undefined) return addStep(step);
    st().mutate((p) => { p.queries.find((x) => x.id === q!.id)!.steps[replaceIndex] = step; });
  };
  const openStep = (kind: StepKind, column?: string) => {
    if (!columns.length && kind !== 'customSql') { st().toast('Carregue uma prévia válida antes de adicionar etapas', 'error'); return; }
    setDialog({ step: defaultStep(kind, columns, column ?? selCol ?? undefined) });
  };
  const quick = (step: Step) => addStep(step);

  const colHeaderMenu = (e: React.MouseEvent, c: ColumnInfo) => {
    e.stopPropagation();
    setSelCol(c.name);
    const id = () => Math.random().toString(36).slice(2, 9);
    menu(e.currentTarget.getBoundingClientRect(), [
      { label: 'Classificar crescente', icon: <ArrowUpAZ size={14} />, onClick: () => quick({ id: id(), kind: 'sort', column: c.name, dir: 'asc' }) },
      { label: 'Classificar decrescente', icon: <ArrowDownAZ size={14} />, onClick: () => quick({ id: id(), kind: 'sort', column: c.name, dir: 'desc' }) },
      { label: 'Filtrar…', icon: <Filter size={14} />, onClick: () => openStep('filterRows', c.name) },
      { label: 'Remover vazios', icon: <Eraser size={14} />, onClick: () => quick({ id: id(), kind: 'filterRows', column: c.name, op: 'notEmpty', value: '' }) },
      { separator: true },
      { label: 'Remover coluna', icon: <Trash2 size={14} />, onClick: () => quick({ id: id(), kind: 'removeColumns', columns: [c.name] }) },
      { label: 'Remover outras colunas', onClick: () => quick({ id: id(), kind: 'keepColumns', columns: [c.name] }) },
      { label: 'Renomear…', icon: <Pencil size={14} />, onClick: () => openStep('renameColumn', c.name) },
      { label: 'Alterar tipo…', icon: <Type size={14} />, onClick: () => openStep('changeType', c.name) },
      { label: 'Substituir valores…', icon: <Replace size={14} />, onClick: () => openStep('replaceValues', c.name) },
      { label: 'Preencher nulos…', onClick: () => openStep('fillNull', c.name) },
      { label: 'Formatar texto…', icon: <CaseSensitive size={14} />, onClick: () => openStep('textTransform', c.name) },
      { label: 'Dividir coluna…', icon: <Scissors size={14} />, onClick: () => openStep('splitColumn', c.name) },
      { label: 'Extrair da data…', icon: <CalendarDays size={14} />, onClick: () => openStep('extractDate', c.name) },
      { separator: true },
      { label: 'Remover duplicatas', onClick: () => quick({ id: id(), kind: 'removeDuplicates', columns: [c.name] }) },
      { label: 'Agrupar por…', icon: <Group size={14} />, onClick: () => openStep('groupBy', c.name) },
      { label: 'Não dinamizar colunas…', onClick: () => openStep('unpivot', c.name) },
    ]);
  };

  const gridCols: GridColumn[] = useMemo(() => columns.map((c) => {
    const p = preview?.profile[c.name];
    const total = p ? p.valid + p.empty : 0;
    return {
      key: c.name,
      width: 150,
      label: (
        <span className="pq-head">
          <span className="type-badge" title={c.type}>{typeLabel(c.type)}</span>
          <span className="pq-name">{c.name}</span>
        </span>
      ),
      headerExtra: (
        <>
          <button className="icon-btn xs pq-menu" onClick={(e) => colHeaderMenu(e, c)}><ChevronDown size={12} /></button>
          {p && total > 0 && (
            <div className="quality" title={`Válidos: ${p.valid} · Vazios: ${p.empty} · Distintos: ${p.distinct}`}>
              <div className="q-valid" style={{ width: `${(p.valid / total) * 100}%` }} />
              <div className="q-empty" style={{ width: `${(p.empty / total) * 100}%` }} />
            </div>
          )}
        </>
      ),
      headerClass: 'pq-header',
      onHeaderClick: () => setSelCol(c.name),
      align: /INT|DOUBLE|DECIMAL|FLOAT|REAL/i.test(c.type) ? 'right' : 'left',
      render: (v: any) => (v === null ? 'null' : typeof v === 'number' ? formatValue(v) : typeof v === 'boolean' ? String(v) : String(v)),
    };
  }), [columns, preview, stepIdx]);

  if (!q) {
    return (
      <div className="empty-view">
        <Database size={44} strokeWidth={1.2} />
        <h2>Editor de Consultas</h2>
        <p>Nenhuma consulta ainda. Importe dados para começar a transformar.</p>
        <button className="btn primary" onClick={() => st().openDialog('getData')}>Obter dados</button>
      </div>
    );
  }

  const tb = (icon: React.ReactNode, label: string, onClick: () => void, title?: string) => (
    <button className="tb-btn" onClick={onClick} title={title ?? label}>{icon}<span>{label}</span></button>
  );

  return (
    <div className="transform-view">
      <div className="pq-toolbar">
        <button className="tb-btn primary" onClick={async () => { await st().refresh(); st().setView('report'); }} title="Aplicar todas as consultas ao modelo e voltar ao relatório">
          <Check size={18} /><span>{refreshing ? 'Aplicando…' : 'Fechar e aplicar'}</span>
        </button>
        <div className="tb-sep" />
        {tb(<Columns3 size={18} />, 'Escolher colunas', () => openStep('keepColumns'))}
        {tb(<Trash2 size={18} />, 'Remover colunas', () => openStep('removeColumns'))}
        {tb(<Rows3 size={18} />, 'Manter linhas', () => openStep('keepTop'))}
        {tb(<Filter size={18} />, 'Filtrar linhas', () => openStep('filterRows'))}
        {tb(<Copy size={18} />, 'Remover duplicatas', () => openStep('removeDuplicates'))}
        <div className="tb-sep" />
        {tb(<Type size={18} />, 'Tipo de dados', () => openStep('changeType'))}
        {tb(<Replace size={18} />, 'Substituir valores', () => openStep('replaceValues'))}
        {tb(<SplitSquareHorizontal size={18} />, 'Dividir coluna', () => openStep('splitColumn'))}
        {tb(<Group size={18} />, 'Agrupar por', () => openStep('groupBy'))}
        {tb(<ArrowLeftRight size={18} />, 'Dinamizar', () => openStep('pivot'))}
        {tb(<Layers size={18} />, 'Não dinamizar', () => openStep('unpivot'))}
        <div className="tb-sep" />
        {tb(<FunctionSquare size={18} />, 'Coluna personalizada', () => openStep('addColumn'))}
        {tb(<ListOrdered size={18} />, 'Coluna condicional', () => openStep('conditionalColumn'))}
        {tb(<Hash size={18} />, 'Coluna de índice', () => openStep('addIndex'))}
        {tb(<CalendarDays size={18} />, 'Data', () => openStep('extractDate'))}
        <div className="tb-sep" />
        {tb(<GitMerge size={18} />, 'Mesclar consultas', () => openStep('merge'))}
        {tb(<Combine size={18} />, 'Acrescentar consultas', () => openStep('append'))}
        {tb(<Code2 size={18} />, 'SQL personalizado', () => openStep('customSql'))}
      </div>
      <div className="pq-body">
        <QueryList current={q} errors={errors} />
        <div className="pq-center">
          <div className="formula-bar">
            <span className="fx">fx</span>
            <span className="formula-text" title={preview?.sql}>{stepIdx >= 0 ? `${STEP_LABELS[q.steps[stepIdx]?.kind]}: ${describeStep(q.steps[stepIdx])}` : `Fonte: ${sourceLabel(q.source)}`}</span>
            <button className={'btn sm' + (showSql ? ' active' : '')} onClick={() => setShowSql(!showSql)}><Code2 size={13} /> SQL</button>
          </div>
          {showSql && preview && <pre className="sql-preview">{preview.sql}</pre>}
          <div className="pq-grid">
            {err ? (
              <div className="pq-error">
                <AlertTriangle size={20} />
                <div>
                  <b>{err.step < 0 ? 'Erro na fonte de dados' : `Erro na etapa "${STEP_LABELS[q.steps[err.step]?.kind] ?? ''}"`}</b>
                  <div>{err.msg}</div>
                  {err.step >= 0 && <button className="btn sm" onClick={() => setStepIdx(err.step - 1)}>Ir para a etapa anterior</button>}
                </div>
              </div>
            ) : preview ? (
              <DataGrid columns={gridCols} rows={preview.rows} rowNumbers selectedColumn={selCol} rowHeight={26} />
            ) : <div className="muted pad">{loading ? 'Carregando prévia…' : ''}</div>}
          </div>
          <div className="status-bar">
            {preview && <span>{preview.columns.length} colunas · {preview.total.toLocaleString('pt-BR')} linhas{preview.total > 1000 ? ' (prévia de 1.000)' : ''} · {preview.ms} ms</span>}
            {loading && <span className="muted"> · atualizando…</span>}
            <span className="muted right">Perfil de coluna baseado nas primeiras 1.000 linhas</span>
          </div>
        </div>
        <QuerySettings q={q} stepIdx={stepIdx} setStepIdx={setStepIdx} errStep={err?.step ?? null} onEdit={async (i) => {
          try {
            const { columns: cols } = await compileQuery(q, project, i);
            setDialog({ step: q.steps[i], replaceIndex: i, columns: cols });
          } catch (e: any) { st().toast(cleanError(e), 'error'); }
        }} />
      </div>
      {dialog && <StepDialog initial={dialog.step} columns={dialog.columns ?? columns} queryId={q.id} onSave={(s) => saveStep(s, dialog.replaceIndex)} onClose={() => setDialog(null)} />}
    </div>
  );
}

function QueryList({ current, errors }: { current: QueryDef; errors: Record<string, string> }) {
  const queries = useStore((s) => s.project.queries);
  const menu = useMenu();
  const st = useStore.getState;
  return (
    <div className="pq-queries">
      <div className="pq-side-title">Consultas [{queries.length}]<button className="icon-btn xs" title="Nova fonte" onClick={() => st().openDialog('getData')}><Plus size={13} /></button></div>
      {queries.map((x) => (
        <div
          key={x.id}
          className={'pq-query' + (x.id === current.id ? ' active' : '') + (x.load ? '' : ' noload')}
          onClick={() => st().setEditingQuery(x.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            menu(e, [
              { label: 'Renomear', onClick: () => st().openDialog('prompt', { title: 'Renomear consulta', label: 'Nome', initial: x.name, onSubmit: (v: string) => renameTable(x.name, v) }) },
              { label: 'Duplicar', onClick: () => { const id = uid('q'); st().mutate((p) => { p.queries.push({ ...JSON.parse(JSON.stringify(x)), id, name: uniqueQueryName(x.name) }); }); st().setEditingQuery(id); } },
              { label: 'Referenciar (nova consulta a partir desta)', onClick: () => { const id = uid('q'); st().mutate((p) => { p.queries.push({ id, name: uniqueQueryName(x.name + ' ref'), load: true, steps: [], source: { type: 'sql', sql: `SELECT * FROM ${qi(x.name)}` } }); }); st().setEditingQuery(id); } },
              { label: 'Habilitar carga', checked: x.load, onClick: () => st().mutate((p) => { const qq = p.queries.find((y) => y.id === x.id)!; qq.load = !qq.load; }) },
              { label: 'Recarregar fonte', onClick: () => { invalidateSource(x.id); st().refresh([x.id]); } },
              { separator: true },
              { label: 'Excluir', danger: true, onClick: () => deleteQuery(x.id) },
            ]);
          }}
        >
          <Table2 size={14} />
          <span className="pq-query-name">{x.name}</span>
          {errors[x.id] && <span title={errors[x.id]}><AlertTriangle size={13} className="warn" /></span>}
        </div>
      ))}
    </div>
  );
}

function QuerySettings({ q, stepIdx, setStepIdx, errStep, onEdit }: { q: QueryDef; stepIdx: number; setStepIdx: (i: number) => void; errStep: number | null; onEdit: (i: number) => void }) {
  const st = useStore.getState;
  const [name, setName] = useState(q.name);
  useEffect(() => setName(q.name), [q.name]);
  const removeStep = (i: number) => {
    st().mutate((p) => { p.queries.find((x) => x.id === q.id)!.steps.splice(i, 1); });
    if (stepIdx >= i) setStepIdx(Math.max(-1, stepIdx - 1));
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= q.steps.length) return;
    st().mutate((p) => { const s = p.queries.find((x) => x.id === q.id)!.steps; [s[i], s[j]] = [s[j], s[i]]; });
    setStepIdx(j);
  };
  return (
    <div className="pq-settings">
      <div className="pq-side-title">Configurações da consulta</div>
      <div className="pad-sm">
        <label className="field"><span className="field-label">Nome</span>
          <input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() && name !== q.name) { if (!renameTable(q.name, name.trim())) setName(q.name); } }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        </label>
      </div>
      <div className="pq-side-title sub">Etapas aplicadas</div>
      <div className="steps">
        <div className={'step' + (stepIdx === -1 ? ' active' : '') + (errStep === -1 ? ' error' : '')} onClick={() => setStepIdx(-1)}>
          <Database size={13} /><span className="step-name">Fonte</span>
          {(q.source.type === 'sql' || q.source.type === 'manual' || q.source.type === 'url') && (
            <button className="icon-btn xs" title="Editar fonte" onClick={(e) => { e.stopPropagation(); st().openDialog('editSource', { queryId: q.id }); }}><Pencil size={11} /></button>
          )}
        </div>
        {q.steps.map((s, i) => (
          <div key={s.id} className={'step' + (stepIdx === i ? ' active' : '') + (i > stepIdx ? ' future' : '') + (errStep === i ? ' error' : '')} onClick={() => setStepIdx(i)} title={describeStep(s)}>
            {errStep === i ? <AlertTriangle size={13} className="warn" /> : <span className="step-num">{i + 1}</span>}
            <span className="step-name">{STEP_LABELS[s.kind]}</span>
            <span className="step-actions">
              <button className="icon-btn xs" title="Editar etapa" onClick={(e) => { e.stopPropagation(); onEdit(i); }}><Pencil size={11} /></button>
              <button className="icon-btn xs" title="Mover para cima" onClick={(e) => { e.stopPropagation(); move(i, -1); }}>↑</button>
              <button className="icon-btn xs" title="Mover para baixo" onClick={(e) => { e.stopPropagation(); move(i, 1); }}>↓</button>
              <button className="icon-btn xs" title="Excluir etapa" onClick={(e) => { e.stopPropagation(); removeStep(i); }}><X size={11} /></button>
            </span>
          </div>
        ))}
      </div>
      <div className="pad-sm muted small">Fonte: {sourceLabel(q.source)}</div>
    </div>
  );
}
