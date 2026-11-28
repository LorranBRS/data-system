import { useEffect, useState } from 'react';
import { X, Search } from 'lucide-react';
import type { FilterDef, FilterOp, Project } from '../types';
import { uid, useStore, useActivePage } from '../store/store';
import { findVisual, type DragField } from '../store/actions';
import { query } from '../engine/duckdb';
import { col, qi } from '../engine/sql';
import { OP_LABELS, needsValue } from '../engine/steps';
import { formatValue } from '../lib/format';
import { Collapsible } from '../ui/primitives';
import { DRAG_MIME } from './Canvas';
import { keyOf } from '../visuals/chartOption';

type Scope = { kind: 'visual'; id: string } | { kind: 'page'; id: string } | { kind: 'report' };

function getList(p: Project, scope: Scope): FilterDef[] | undefined {
  if (scope.kind === 'report') return p.reportFilters;
  if (scope.kind === 'page') return p.pages.find((x) => x.id === scope.id)?.filters;
  return findVisual(p, scope.id)?.visual.filters;
}

function mutateList(scope: Scope, fn: (list: FilterDef[]) => void) {
  useStore.getState().mutate((p) => { const l = getList(p, scope); if (l) fn(l); });
}

export function FiltersPane() {
  const project = useStore((s) => s.project);
  const selectedId = useStore((s) => s.selectedVisualId);
  const page = useActivePage();
  const sel = selectedId ? findVisual(project, selectedId) : null;
  return (
    <div className="pane filters-pane">
      <div className="pane-title">Filtros</div>
      <div className="pane-scroll">
        {sel && <FilterSection title="Filtros neste visual" scope={{ kind: 'visual', id: sel.visual.id }} list={sel.visual.filters} />}
        <FilterSection title="Filtros nesta página" scope={{ kind: 'page', id: page.id }} list={page.filters} />
        <FilterSection title="Filtros em todas as páginas" scope={{ kind: 'report' }} list={project.reportFilters} />
      </div>
    </div>
  );
}

function FilterSection({ title, scope, list }: { title: string; scope: Scope; list: FilterDef[] }) {
  const [over, setOver] = useState(false);
  return (
    <Collapsible title={title}>
      {list.map((f) => <FilterCard key={f.id} filter={f} scope={scope} />)}
      <div
        className={'filter-drop' + (over ? ' over' : '')}
        onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault(); setOver(false);
          const d = JSON.parse(e.dataTransfer.getData(DRAG_MIME) || 'null') as DragField | null;
          if (!d) return;
          if (d.kind === 'measure') { useStore.getState().toast('Filtros por medida ainda não são suportados; use uma coluna.', 'error'); return; }
          mutateList(scope, (l) => l.push({ id: uid('f'), kind: 'basic', field: { table: d.table, column: d.column }, values: [] }));
        }}
      >
        Adicionar campos de dados aqui
      </div>
    </Collapsible>
  );
}

function FilterCard({ filter, scope }: { filter: FilterDef; scope: Scope }) {
  const [open, setOpen] = useState(true);
  const [values, setValues] = useState<unknown[] | null>(null);
  const [search, setSearch] = useState('');
  const version = useStore((s) => s.dataVersion);
  const f = filter;
  const active = (f.kind === 'basic' && f.values.length > 0) || f.kind === 'advanced' || (f.kind === 'range' && (f.min || f.max)) || f.kind === 'topN';

  useEffect(() => {
    if (f.kind !== 'basic' || !open) return;
    let alive = true;
    query(`SELECT DISTINCT ${col(f.field.table, f.field.column)} AS v FROM ${qi(f.field.table)} ORDER BY 1 NULLS FIRST LIMIT 500`)
      .then((r) => { if (alive) setValues(r.rows.map((x) => x.v)); })
      .catch(() => { if (alive) setValues([]); });
    return () => { alive = false; };
  }, [f.kind, f.field.table, f.field.column, open, version]);

  const update = (next: FilterDef) => mutateList(scope, (l) => { const i = l.findIndex((x) => x.id === f.id); if (i >= 0) l[i] = next; });
  const selected = f.kind === 'basic' ? new Set(f.values.map(keyOf)) : new Set<string>();
  const shown = (values ?? []).filter((v) => !search || String(v ?? '(Em branco)').toLowerCase().includes(search.toLowerCase()));

  return (
    <div className={'filter-card' + (active ? ' active' : '')}>
      <div className="filter-card-head" onClick={() => setOpen(!open)}>
        <span className={'chev' + (open ? ' open' : '')}>›</span>
        <div className="filter-card-title">
          <b>{f.field.column}</b>
          <span className="muted">{summary(f)}</span>
        </div>
        <button className="icon-btn xs" title="Remover filtro" onClick={(e) => { e.stopPropagation(); mutateList(scope, (l) => { const i = l.findIndex((x) => x.id === f.id); if (i >= 0) l.splice(i, 1); }); }}><X size={12} /></button>
      </div>
      {open && (
        <div className="filter-card-body">
          <select value={f.kind} onChange={(e) => {
            const k = e.target.value;
            if (k === 'basic') update({ id: f.id, kind: 'basic', field: f.field, values: [] });
            else if (k === 'advanced') update({ id: f.id, kind: 'advanced', field: f.field, op: 'contains', value: '' });
            else if (k === 'range') update({ id: f.id, kind: 'range', field: f.field });
          }}>
            <option value="basic">Filtragem básica</option>
            <option value="advanced">Filtragem avançada</option>
            <option value="range">Intervalo</option>
          </select>
          {f.kind === 'basic' && (
            <>
              {(values?.length ?? 0) > 8 && <div className="search-box sm"><Search size={12} /><input placeholder="Pesquisar" value={search} onChange={(e) => setSearch(e.target.value)} /></div>}
              <label className="toggle-inline"><input type="checkbox" checked={!!f.exclude} onChange={(e) => update({ ...f, exclude: e.target.checked })} /> Excluir selecionados</label>
              <div className="filter-values">
                {values === null && <div className="muted">Carregando…</div>}
                {shown.map((v) => (
                  <label key={keyOf(v)} className="slicer-item">
                    <input type="checkbox" checked={selected.has(keyOf(v))} onChange={() => {
                      const k = keyOf(v);
                      update({ ...f, values: selected.has(k) ? f.values.filter((x) => keyOf(x) !== k) : [...f.values, v as any] });
                    }} />
                    <span>{v === null ? '(Em branco)' : typeof v === 'number' ? formatValue(v) : String(v)}</span>
                  </label>
                ))}
              </div>
            </>
          )}
          {f.kind === 'advanced' && (
            <>
              <select value={f.op} onChange={(e) => update({ ...f, op: e.target.value as FilterOp })}>
                {(Object.keys(OP_LABELS) as FilterOp[]).map((op) => <option key={op} value={op}>{OP_LABELS[op]}</option>)}
              </select>
              {needsValue(f.op) && <input value={f.value} placeholder="Valor" onChange={(e) => update({ ...f, value: e.target.value })} />}
            </>
          )}
          {f.kind === 'range' && (
            <div className="row gap">
              <input placeholder="Mínimo" value={f.min ?? ''} onChange={(e) => update({ ...f, min: e.target.value })} />
              <input placeholder="Máximo" value={f.max ?? ''} onChange={(e) => update({ ...f, max: e.target.value })} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function summary(f: FilterDef) {
  switch (f.kind) {
    case 'basic': return f.values.length ? `${f.exclude ? 'não é' : 'é'} ${f.values.slice(0, 2).map((v) => v ?? '(Em branco)').join(', ')}${f.values.length > 2 ? '…' : ''}` : 'é (Tudo)';
    case 'advanced': return `${OP_LABELS[f.op]} ${needsValue(f.op) ? f.value : ''}`;
    case 'range': return f.min || f.max ? `${f.min ?? '…'} a ${f.max ?? '…'}` : 'é (Tudo)';
    case 'topN': return `Top ${f.n}`;
  }
}
