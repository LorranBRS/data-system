import { useMemo, useState } from 'react';
import { Eraser, Search } from 'lucide-react';
import type { FieldRef, Page, Visual } from '../types';
import { buildQuery } from '../engine/queryBuilder';
import { dimLabel } from '../lib/format';
import { isDateType, isNumericType, col } from '../engine/sql';
import { useStore } from '../store/store';
import { useEffectiveFilters, useModel, useSqlList } from './useVisualData';
import { keyOf } from './chartOption';
import { VisualMessage } from './VisualMessage';

const label = dimLabel;

export function SlicerVisual({ visual, page }: { visual: Visual; page: Page }) {
  const model = useModel();
  const { filters, cross } = useEffectiveFilters(visual, page);
  const field = visual.fields.field?.[0] as FieldRef | undefined;
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const style = visual.format.slicerStyle ?? 'list';
  const type = field ? model.tables[field.table]?.find((c) => c.name === field.column)?.type ?? '' : '';
  const rangeCapable = isNumericType(type) || isDateType(type);

  const { results, error } = useSqlList(() => {
    if (!field) return [];
    if (style === 'range') {
      return [`SELECT min(${col(field.table, field.column)}) AS lo, max(${col(field.table, field.column)}) AS hi FROM ${'"' + field.table.replace(/"/g, '""') + '"'}`];
    }
    return [buildQuery(model, { dims: [field], values: [], filters, cross, limit: 2000 }).sql];
  }, [model, filters, cross, JSON.stringify(field), style]);

  const selected = useMemo(() => new Set((visual.slicer?.values ?? []).map(keyOf)), [visual.slicer]);

  const update = (slicer: Visual['slicer']) => {
    useStore.getState().mutate((p) => {
      const v = p.pages.find((x) => x.id === page.id)?.visuals.find((x) => x.id === visual.id);
      if (v) v.slicer = slicer;
    }, { history: false });
  };

  if (!field) return <VisualMessage text="Adicione um campo" type="slicer" />;
  if (error) return <VisualMessage text={error} error />;

  if (style === 'range') {
    const r = results?.[0]?.rows[0];
    if (!rangeCapable) return <VisualMessage text="O estilo Intervalo funciona com números e datas" />;
    const inputType = isDateType(type) ? 'date' : 'number';
    return (
      <div className="slicer slicer-range">
        <div className="slicer-range-row">
          <input type={inputType} value={visual.slicer?.min ?? ''} placeholder={r ? String(r.lo ?? '') : ''} onChange={(e) => update({ values: [], min: e.target.value, max: visual.slicer?.max })} />
          <span>até</span>
          <input type={inputType} value={visual.slicer?.max ?? ''} placeholder={r ? String(r.hi ?? '') : ''} onChange={(e) => update({ values: [], min: visual.slicer?.min, max: e.target.value })} />
        </div>
        <div className="slicer-hint">Intervalo dos dados: {r ? `${label(r.lo)} – ${label(r.hi)}` : '…'}</div>
        {(visual.slicer?.min || visual.slicer?.max) && <button className="link" onClick={() => update(undefined)}>Limpar</button>}
      </div>
    );
  }

  const items = (results?.[0]?.rows ?? []).map((r) => r.d0);
  const filtered = search ? items.filter((v) => label(v).toLowerCase().includes(search.toLowerCase())) : items;
  const toggle = (v: unknown, multi: boolean) => {
    const k = keyOf(v);
    const cur = visual.slicer?.values ?? [];
    let next: any[];
    if (multi) next = selected.has(k) ? cur.filter((x) => keyOf(x) !== k) : [...cur, v];
    else next = selected.has(k) && cur.length === 1 ? [] : [v];
    update({ values: next });
  };

  const header = (
    <div className="slicer-tools">
      {items.length > 8 && style !== 'buttons' && (
        <div className="slicer-search"><Search size={12} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Pesquisar" /></div>
      )}
      {selected.size > 0 && <button className="icon-btn sm" title="Limpar seleções" onClick={() => update(undefined)}><Eraser size={13} /></button>}
    </div>
  );

  if (style === 'buttons') {
    return (
      <div className="slicer">
        {header}
        <div className="slicer-buttons">
          {filtered.map((v) => (
            <button key={keyOf(v)} className={'slicer-btn' + (selected.has(keyOf(v)) ? ' on' : '')} onClick={(e) => toggle(v, e.ctrlKey || e.metaKey)}>{label(v)}</button>
          ))}
        </div>
      </div>
    );
  }

  if (style === 'dropdown') {
    const text = selected.size === 0 ? 'Tudo' : selected.size === 1 ? label(visual.slicer!.values[0]) : 'Várias seleções';
    return (
      <div className="slicer">
        <div className="slicer-dropdown" onClick={() => setOpen(!open)}>{text}<span>▾</span></div>
        {open && (
          <div className="slicer-pop">
            {header}
            <div className="slicer-list">
              {filtered.map((v) => (
                <label key={keyOf(v)} className="slicer-item">
                  <input type="checkbox" checked={selected.has(keyOf(v))} onChange={() => toggle(v, true)} />
                  <span>{label(v)}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="slicer">
      {header}
      <div className="slicer-list">
        <label className="slicer-item all">
          <input type="checkbox" checked={selected.size === 0} onChange={() => update(undefined)} />
          <span>Selecionar tudo</span>
        </label>
        {filtered.map((v) => (
          <label key={keyOf(v)} className="slicer-item">
            <input type="checkbox" checked={selected.has(keyOf(v))} onChange={() => toggle(v, true)} />
            <span>{label(v)}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
