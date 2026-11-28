import { useMemo } from 'react';
import type { FieldRef, Page, ValueRef, Visual } from '../types';
import { buildQuery } from '../engine/queryBuilder';
import { fieldLabel } from '../lib/fields';
import { dimLabel, formatValue, valueFormat } from '../lib/format';
import { themeById } from '../lib/themes';
import { useStore } from '../store/store';
import { DataGrid, type GridColumn } from '../ui/DataGrid';
import { isValueRef, useEffectiveFilters, useModel, useSqlList } from './useVisualData';
import { VisualMessage } from './VisualMessage';

function hexToRgba(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function TableVisual({ visual, page }: { visual: Visual; page: Page }) {
  const model = useModel();
  const themeId = useStore((s) => s.project.theme);
  const accent = themeById(themeId).palette[0];
  const { filters, cross } = useEffectiveFilters(visual, page);
  const fields = visual.fields.values ?? [];
  const dims = fields.filter((f) => !isValueRef(f)) as FieldRef[];
  const vals = fields.filter(isValueRef) as ValueRef[];
  const showTotals = visual.format.showTotals !== false && vals.length > 0 && dims.length > 0;

  const { results, error, loading } = useSqlList(() => {
    if (!fields.length) return [];
    const out = [buildQuery(model, { dims, values: vals, filters, cross, limit: visual.format.limit ?? 5000 }).sql];
    if (showTotals) out.push(buildQuery(model, { dims: [], values: vals, filters, cross }).sql);
    return out;
  }, [model, filters, cross, JSON.stringify(fields), showTotals, visual.format.limit]);

  const { columns, rows, totals } = useMemo(() => {
    const res = results?.[0];
    if (!res) return { columns: [] as GridColumn[], rows: [], totals: null };
    let di = 0, vi = 0;
    const maxByCol: Record<string, number> = {};
    const columns: GridColumn[] = fields.map((f, idx) => {
      const key = isValueRef(f) ? `v${vi++}` : `d${di++}`;
      const fmt = isValueRef(f) ? valueFormat(f, model.measures, model.columnSettings) : null;
      if (fmt) maxByCol[key] = Math.max(...res.rows.map((r) => Math.abs(Number(r[key]) || 0)), 0);
      return {
        key,
        label: fieldLabel(f, model.measures),
        align: fmt ? 'right' : 'left',
        render: (v: any) => (fmt ? formatValue(v, fmt.kind, fmt.decimals) : dimLabel(v)),
        cellStyle: fmt && visual.format.conditionalFormat
          ? (v: any) => {
              const m = maxByCol[key];
              const pct = m ? Math.abs(Number(v) || 0) / m : 0;
              return { background: `linear-gradient(90deg, ${hexToRgba(accent, 0.28)} ${pct * 100}%, transparent ${pct * 100}%)` };
            }
          : undefined,
        sortValue: (v: any) => v,
      } as GridColumn;
    });
    let totals: any = null;
    if (showTotals && results?.[1]?.rows[0]) {
      const t = results[1].rows[0];
      totals = {};
      columns.forEach((c) => { if (c.key.startsWith('v')) totals[c.key] = t[c.key]; });
    }
    return { columns, rows: res.rows, totals };
  }, [results, fields, model, visual.format.conditionalFormat, accent, showTotals]);

  if (!fields.length) return <VisualMessage text="Arraste campos para Colunas" type="table" />;
  if (error) return <VisualMessage text={error} error />;
  if (!results && loading) return <VisualMessage text="Carregando…" />;

  return (
    <DataGrid
      columns={columns}
      rows={rows}
      totals={totals}
      sortable
      compact
      rowHeight={Math.round((visual.format.fontSize ?? 12) * 2.1)}
      fontSize={visual.format.fontSize ?? 12}
      onCellClick={(row, c) => {
        if (!c.key.startsWith('d')) return;
        const idx = Number(c.key.slice(1));
        const field = dims[idx];
        const st = useStore.getState();
        const cur = st.crossFilters[page.id];
        const conds = [{ field, value: row[c.key] }];
        const same = cur && cur.sourceVisualId === visual.id && JSON.stringify(cur.conditions) === JSON.stringify(conds);
        st.setCrossFilter(page.id, same ? null : { sourceVisualId: visual.id, conditions: conds });
      }}
    />
  );
}
