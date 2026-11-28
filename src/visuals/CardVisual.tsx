import { useMemo } from 'react';
import type { Page, Visual } from '../types';
import { buildQuery } from '../engine/queryBuilder';
import { fieldLabel } from '../lib/fields';
import { compact, formatValue, valueFormat } from '../lib/format';
import { themeById } from '../lib/themes';
import { useStore } from '../store/store';
import { asDims, asValues, useEffectiveFilters, useModel, useSqlList } from './useVisualData';
import { VisualMessage } from './VisualMessage';
import { EChart } from './EChart';

export function CardVisual({ visual, page }: { visual: Visual; page: Page }) {
  const model = useModel();
  const { filters, cross } = useEffectiveFilters(visual, page);
  const values = asValues(visual.fields.values);
  const list = visual.type === 'card' ? values.slice(0, 1) : values;
  const { results, error } = useSqlList(
    () => (list.length ? [buildQuery(model, { dims: [], values: list, filters, cross }).sql] : []),
    [model, filters, cross, JSON.stringify(list)],
  );
  if (!list.length) return <VisualMessage text="Adicione um campo" type={visual.type} />;
  if (error) return <VisualMessage text={error} error />;
  const row = results?.[0]?.rows[0];
  const fs = visual.format.fontSize;
  return (
    <div className={visual.type === 'card' ? 'card-visual' : 'multicard-visual'}>
      {list.map((v, i) => {
        const f = valueFormat(v, model.measures, model.columnSettings);
        const val = row?.['v' + i];
        return (
          <div className="card-item" key={i}>
            <div className="card-value" style={{ fontSize: fs, color: visual.format.color }} title={formatValue(val, f.kind, f.decimals)}>
              {row ? compact(val, f.kind) : '…'}
            </div>
            <div className="card-label">{fieldLabel(v, model.measures)}</div>
          </div>
        );
      })}
    </div>
  );
}

export function KpiVisual({ visual, page }: { visual: Visual; page: Page }) {
  const model = useModel();
  const themeId = useStore((s) => s.project.theme);
  const theme = themeById(themeId);
  const { filters, cross } = useEffectiveFilters(visual, page);
  const value = asValues(visual.fields.values)[0];
  const target = asValues(visual.fields.target)[0];
  const axis = asDims(visual.fields.axis)[0];
  const { results, error } = useSqlList(() => {
    if (!value) return [];
    const out = [buildQuery(model, { dims: [], values: [value, ...(target ? [target] : [])], filters, cross }).sql];
    if (axis) out.push(buildQuery(model, { dims: [axis], values: [value], filters, cross, sort: [{ by: 'dim', index: 0, dir: 'asc' }], limit: 500 }).sql);
    return out;
  }, [model, filters, cross, JSON.stringify([value, target, axis])]);

  const spark = useMemo(() => {
    const rows = results?.[1]?.rows;
    if (!rows?.length) return null;
    return {
      grid: { left: 0, right: 0, top: 4, bottom: 0 },
      xAxis: { type: 'category', show: false, data: rows.map((r) => String(r.d0)) },
      yAxis: { type: 'value', show: false, scale: true },
      tooltip: { trigger: 'axis', confine: true },
      series: [{ type: 'line', data: rows.map((r) => r.v0), smooth: true, symbol: 'none', lineStyle: { width: 2, color: theme.palette[0] }, areaStyle: { color: theme.palette[0], opacity: 0.12 } }],
    } as any;
  }, [results, theme]);

  if (!value) return <VisualMessage text="Adicione Valor e (opcional) Meta e Tendência" type="kpi" />;
  if (error) return <VisualMessage text={error} error />;
  const row = results?.[0]?.rows[0];
  const f = valueFormat(value, model.measures, model.columnSettings);
  const v = Number(row?.v0);
  const t = target ? Number(row?.v1) : NaN;
  const diff = Number.isFinite(t) && t !== 0 ? (v - t) / Math.abs(t) : null;
  const good = diff === null ? null : diff >= 0;
  return (
    <div className="kpi-visual">
      <div className="kpi-top">
        <div className="kpi-value" style={{ color: good === null ? undefined : good ? '#1AAB40' : '#D64550', fontSize: visual.format.fontSize ?? 28 }}>
          {row ? compact(row.v0, f.kind) : '…'}
        </div>
        <div className="card-label">{fieldLabel(value, model.measures)}</div>
        {diff !== null && (
          <div className="kpi-target">
            Meta: {compact(t, f.kind)} <span className={good ? 'pos' : 'neg'}>({diff >= 0 ? '+' : ''}{formatValue(diff, 'percent', 1)})</span>
          </div>
        )}
      </div>
      {spark && <div className="kpi-spark"><EChart id={visual.id + '-spark'} option={spark} /></div>}
    </div>
  );
}
