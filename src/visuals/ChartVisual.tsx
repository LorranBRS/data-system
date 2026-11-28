import { useMemo } from 'react';
import type { FieldRef, Page, ValueRef, Visual } from '../types';
import { buildQuery } from '../engine/queryBuilder';
import { useStore } from '../store/store';
import { themeById } from '../lib/themes';
import { fieldLabel, sameField } from '../lib/fields';
import { valueFormat } from '../lib/format';
import { isDateType, isNumericType } from '../engine/sql';
import { asDims, asValues, useEffectiveFilters, useModel, useSqlList } from './useVisualData';
import { buildChartOption, keyOf } from './chartOption';
import { EChart } from './EChart';
import { VisualMessage } from './VisualMessage';

export const DRILL_ALL = '__ALL__';

export function hierarchyRole(type: Visual['type']) {
  return type === 'pie' || type === 'donut' ? 'legend' : 'axis';
}

export function ChartVisual({ visual, page }: { visual: Visual; page: Page }) {
  const model = useModel();
  const themeId = useStore((s) => s.project.theme);
  const crossFilter = useStore((s) => s.crossFilters[page.id]);
  const theme = themeById(themeId);
  const dark = theme.id === 'noturno';
  const { filters, cross } = useEffectiveFilters(visual, page);
  const t = visual.type;

  const plan = useMemo(() => {
    const hr = hierarchyRole(t);
    const levels = asDims(visual.fields[hr]);
    const path = visual.drill?.path ?? [];
    const level = Math.min(path.length, Math.max(0, levels.length - 1));
    const drillConds = path.slice(0, level)
      .map((v, i) => (v === DRILL_ALL ? null : { field: levels[i], value: v }))
      .filter(Boolean) as { field: FieldRef; value: any }[];
    let dims: FieldRef[] = [];
    let values: ValueRef[] = [];
    let nMain = 0, nSecondary = 0, hasLegend = false;
    const main = asValues(visual.fields.values);
    const tips = asValues(visual.fields.tooltips);
    switch (t) {
      case 'scatter': {
        const det = asDims(visual.fields.details)[0];
        const leg = asDims(visual.fields.legend)[0];
        dims = [det, leg].filter(Boolean) as FieldRef[];
        hasLegend = !!leg && !!det;
        values = [...asValues(visual.fields.x), ...asValues(visual.fields.y), ...asValues(visual.fields.size)];
        nMain = values.length;
        if (!det || values.length < 2) return { error: 'Adicione Detalhes, Eixo X e Eixo Y' };
        break;
      }
      case 'heatmap': {
        dims = [...asDims(visual.fields.columns), ...asDims(visual.fields.rows)];
        values = main.slice(0, 1);
        nMain = 1;
        if (dims.length < 2 || !values.length) return { error: 'Adicione Eixo X, Eixo Y e Valor' };
        break;
      }
      case 'gauge': {
        values = [...main.slice(0, 1), ...asValues(visual.fields.target)];
        nMain = values.length;
        if (!values.length) return { error: 'Adicione um valor' };
        break;
      }
      default: {
        const cat = levels[level];
        if (!cat) return { error: `Adicione um campo em "${t === 'pie' || t === 'donut' ? 'Legenda' : 'Eixo'}"` };
        const leg = hr === 'axis' ? asDims(visual.fields.legend)[0] : undefined;
        const secondary = t === 'combo' ? asValues(visual.fields.secondary) : [];
        if (!main.length && !secondary.length) return { error: 'Adicione um campo em "Valores"' };
        dims = [cat, ...(leg ? [leg] : [])];
        hasLegend = !!leg;
        if (leg) values = main.slice(0, 1);
        else if (['pie', 'donut', 'treemap', 'funnel', 'waterfall'].includes(t)) values = [...main.slice(0, 1), ...tips];
        else values = [...main, ...secondary, ...tips];
        nMain = leg ? 1 : ['pie', 'donut', 'treemap', 'funnel', 'waterfall'].includes(t) ? 1 : main.length + secondary.length;
        nSecondary = leg ? 0 : secondary.length;
      }
    }
    return { dims, values, nMain, nSecondary, hasLegend, levels, level, drillConds };
  }, [t, visual.fields, visual.drill]);

  const sortSpec = useMemo(() => {
    if ('error' in plan || !plan.dims) return undefined;
    const s = visual.format.sort;
    if (s === 'valueDesc' || s === 'valueAsc') return [{ by: 'value' as const, index: 0, dir: s === 'valueDesc' ? 'desc' as const : 'asc' as const }];
    if (s === 'axisAsc' || s === 'axisDesc') return plan.dims.map((_, i) => ({ by: 'dim' as const, index: i, dir: s === 'axisDesc' ? 'desc' as const : 'asc' as const }));
    // padrão: barras/colunas/pizza ordenadas pelo valor; séries temporais pelo eixo
    const d0 = plan.dims[0];
    const type = d0 ? model.tables[d0.table]?.find((c) => c.name === d0.column)?.type ?? '' : '';
    const timeLike = isDateType(type) || isNumericType(type) || !!(d0 && model.columnSettings[`${d0.table}.${d0.column}`]?.sortBy) || /^(ano|m[eê]s|data|trimestre|dia|year|month|date)/i.test(d0?.column ?? '');
    const lineLike = ['line', 'area', 'stackedArea', 'combo', 'waterfall', 'heatmap', 'radar'].includes(t);
    if (plan.hasLegend || lineLike || timeLike) return plan.dims.map((_, i) => ({ by: 'dim' as const, index: i, dir: 'asc' as const }));
    return [{ by: 'value' as const, index: 0, dir: 'desc' as const }];
  }, [plan, visual.format.sort, model, t]);

  const { results, error, loading } = useSqlList(() => {
    if ('error' in plan) return [];
    return [buildQuery(model, {
      dims: plan.dims!, values: plan.values!, filters, cross: [...cross, ...plan.drillConds!],
      sort: sortSpec, limit: visual.format.limit ?? (t === 'scatter' ? 5000 : 1000),
    }).sql];
  }, [plan, model, filters, cross, sortSpec, visual.format.limit, t]);

  const selected = useMemo(() => {
    if (!crossFilter || crossFilter.sourceVisualId !== visual.id || 'error' in plan) return null;
    const d0 = plan.dims?.[0];
    const vals = crossFilter.conditions.filter((c) => d0 && sameField(c.field, d0)).map((c) => keyOf(c.value));
    return vals.length ? new Set(vals) : null;
  }, [crossFilter, visual.id, plan]);

  const built = useMemo(() => {
    if (!results?.[0] || 'error' in plan) return null;
    return buildChartOption({
      type: t,
      rows: results[0].rows,
      nDims: plan.dims!.length,
      hasLegend: plan.hasLegend!,
      valueLabels: plan.values!.map((v) => fieldLabel(v, model.measures)),
      valueFormats: plan.values!.map((v) => valueFormat(v, model.measures, model.columnSettings)),
      nMain: plan.nMain!,
      nSecondary: plan.nSecondary!,
      palette: visual.format.color ? [visual.format.color, ...theme.palette] : theme.palette,
      format: visual.format,
      dark,
      textColor: dark ? '#c9cdd8' : '#605e5c',
      selected,
    });
  }, [results, plan, t, model, visual.format, theme, dark, selected]);

  if ('error' in plan) return <VisualMessage text={plan.error!} type={t} />;
  if (error) return <VisualMessage text={error} error />;
  if (!built) return <VisualMessage text={loading ? 'Carregando…' : ''} />;
  if (!results![0].rows.length) return <VisualMessage text="Sem dados para os filtros atuais" />;

  const onClick = (p: any) => {
    const st = useStore.getState();
    if (t === 'gauge' || t === 'radar') return;
    let raw: unknown;
    const conds: { field: FieldRef; value: any }[] = [];
    if (t === 'scatter') {
      raw = p.data?.raw;
      conds.push({ field: plan.dims![0], value: raw });
    } else if (t === 'heatmap') {
      conds.push({ field: plan.dims![0], value: built.categories[p.value?.[0]] });
      conds.push({ field: plan.dims![1], value: built.seriesRaw[p.value?.[1]] });
    } else {
      if (p.dataIndex >= built.categories.length) return; // barra "Total" da cascata
      raw = built.categories[p.dataIndex];
      // drill-down
      if (visual.drill?.enabled && plan.levels!.length > plan.level! + 1) {
        st.mutate((proj) => {
          const v = proj.pages.find((x) => x.id === page.id)?.visuals.find((x) => x.id === visual.id);
          if (v) v.drill = { enabled: true, path: [...(v.drill?.path ?? []).slice(0, plan.level!), raw as any] };
        }, { history: false });
        if (st.crossFilters[page.id]?.sourceVisualId === visual.id) st.setCrossFilter(page.id, null);
        return;
      }
      conds.push({ field: plan.dims![0], value: raw });
      if (plan.hasLegend && p.seriesIndex !== undefined) conds.push({ field: plan.dims![1], value: built.seriesRaw[p.seriesIndex] });
    }
    const current = st.crossFilters[page.id];
    const same = current && current.sourceVisualId === visual.id && JSON.stringify(current.conditions) === JSON.stringify(conds);
    st.setCrossFilter(page.id, same ? null : { sourceVisualId: visual.id, conditions: conds });
  };

  return <EChart id={visual.id} option={built.option} onClick={onClick} dark={dark} />;
}
