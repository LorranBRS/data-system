// Converte o resultado de uma consulta em opções do ECharts para cada tipo de gráfico.
import type { EChartsOption } from 'echarts';
import type { FormatKind, Row, VisualFormat, VisualType } from '../types';
import { compact, dimLabel, formatValue } from '../lib/format';

export interface ChartCtx {
  type: VisualType;
  rows: Row[];
  nDims: number; // quantas dimensões (d0, d1)
  hasLegend: boolean;
  valueLabels: string[];
  valueFormats: { kind: FormatKind; decimals: number }[];
  nMain: number; // quantos valores são séries principais (o resto é dica de ferramenta)
  nSecondary: number; // para combo
  palette: string[];
  format: VisualFormat;
  dark: boolean;
  textColor: string;
  selected: Set<string> | null; // categorias selecionadas (filtro cruzado originado neste visual)
}

export const keyOf = (v: unknown) => (v === null || v === undefined ? '\u0000null' : String(v));
const label = dimLabel;

function uniq(rows: Row[], col: string) {
  const seen = new Map<string, unknown>();
  for (const r of rows) { const k = keyOf(r[col]); if (!seen.has(k)) seen.set(k, r[col]); }
  return [...seen.values()];
}

export interface ChartBuild {
  option: EChartsOption;
  categories: unknown[]; // valores brutos do eixo (para clique)
  seriesRaw: unknown[]; // valores brutos da legenda
}

export function buildChartOption(c: ChartCtx): ChartBuild {
  const fmt = (i: number) => (v: any) => (typeof v === 'number' ? formatValue(v, c.valueFormats[i]?.kind, c.valueFormats[i]?.decimals) : label(v));
  const showLegend = c.format.showLegend !== false;
  const labelsOn = !!c.format.dataLabels;
  const axisText = { color: c.textColor, fontSize: 11 };
  const splitLine = { lineStyle: { color: c.dark ? '#333a4a' : '#ececec' } };
  const base: EChartsOption = {
    color: c.palette,
    backgroundColor: 'transparent',
    textStyle: { fontFamily: 'Segoe UI, system-ui, sans-serif', color: c.textColor },
    animationDuration: 350,
  };
  const opacity = (k: unknown) => (c.selected && !c.selected.has(keyOf(k)) ? 0.3 : 1);

  switch (c.type) {
    case 'column': case 'stackedColumn': case 'percentColumn':
    case 'bar': case 'stackedBar': case 'percentBar':
    case 'line': case 'area': case 'stackedArea': case 'combo': {
      const horizontal = ['bar', 'stackedBar', 'percentBar'].includes(c.type);
      const stacked = ['stackedColumn', 'percentColumn', 'stackedBar', 'percentBar', 'stackedArea'].includes(c.type);
      const percent = c.type === 'percentColumn' || c.type === 'percentBar';
      const categories = uniq(c.rows, 'd0');
      const catIndex = new Map(categories.map((k, i) => [keyOf(k), i]));
      let series: any[] = [];
      let seriesRaw: unknown[] = [];
      const kindOf = (i: number): 'bar' | 'line' => {
        if (c.type === 'combo') return i < c.nMain - c.nSecondary ? 'bar' : 'line';
        return ['line', 'area', 'stackedArea'].includes(c.type) ? 'line' : 'bar';
      };
      if (c.hasLegend) {
        seriesRaw = uniq(c.rows, 'd1');
        const idx = new Map(seriesRaw.map((k, i) => [keyOf(k), i]));
        const data = seriesRaw.map(() => categories.map(() => null as number | null));
        for (const r of c.rows) data[idx.get(keyOf(r.d1))!][catIndex.get(keyOf(r.d0))!] = r.v0;
        series = seriesRaw.map((s, i) => ({ name: label(s), type: kindOf(0), data: data[i], _fmt: 0 }));
      } else {
        const data = Array.from({ length: c.valueLabels.length }, () => categories.map(() => null as number | null));
        for (const r of c.rows) {
          const ci = catIndex.get(keyOf(r.d0))!;
          c.valueLabels.forEach((_, vi) => { data[vi][ci] = r['v' + vi]; });
        }
        series = c.valueLabels.slice(0, c.nMain).map((name, i) => ({
          name, type: kindOf(i), data: data[i], _fmt: i,
          yAxisIndex: c.type === 'combo' && kindOf(i) === 'line' ? 1 : 0,
        }));
        (series as any)._tooltips = data.slice(c.nMain);
      }
      const tooltipData: (number | null)[][] = (series as any)._tooltips ?? [];
      if (percent) {
        const totals = categories.map((_, ci) => series.reduce((a, s) => a + (Number(s.data[ci]) || 0), 0));
        series.forEach((s) => { s.data = s.data.map((v: number | null, ci: number) => (v === null || !totals[ci] ? null : v / totals[ci])); });
      }
      series = series.map((s) => {
        const vf = percent ? (v: number) => formatValue(v, 'percent', 1) : fmt(s._fmt);
        const out: any = {
          name: s.name, type: s.type, yAxisIndex: s.yAxisIndex ?? 0,
          data: s.data.map((v: number | null, i: number) => ({ value: v, itemStyle: { opacity: opacity(categories[i]) } })),
          emphasis: { focus: 'series' },
          label: {
            show: labelsOn, fontSize: 10, color: c.textColor,
            position: stacked ? 'inside' : horizontal ? 'right' : 'top',
            formatter: (p: any) => (p.value === null || p.value === undefined ? '' : percent ? formatValue(p.value, 'percent', 0) : compact(p.value, c.valueFormats[s._fmt]?.kind)),
          },
          _vf: vf,
        };
        if (stacked) out.stack = 'total';
        if (s.type === 'line') {
          out.smooth = c.format.smooth !== false;
          out.symbolSize = 6;
          out.connectNulls = true;
          if (c.type === 'area' || c.type === 'stackedArea') out.areaStyle = { opacity: 0.35 };
        } else {
          out.barMaxWidth = 48;
          out.itemStyle = { borderRadius: horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0] };
        }
        return out;
      });
      const valueAxis = (i: number): any => ({
        type: 'value',
        axisLabel: { ...axisText, formatter: (v: number) => (percent ? formatValue(v, 'percent', 0) : compact(v, c.valueFormats[i]?.kind)) },
        splitLine, max: percent ? 1 : undefined,
      });
      const catAxis: any = {
        type: 'category', data: categories.map(label),
        axisLabel: { ...axisText, hideOverlap: true, ...(horizontal ? { width: 110, overflow: 'truncate' } : {}) },
        axisTick: { show: false }, axisLine: { lineStyle: { color: c.dark ? '#555' : '#ccc' } },
        inverse: horizontal,
        boundaryGap: series.some((s) => s.type === 'bar') ? true : false,
      };
      const secondaryIdx = c.nMain - c.nSecondary;
      const option: EChartsOption = {
        ...base,
        legend: { show: showLegend && series.length > 1, type: 'scroll', top: 0, textStyle: { color: c.textColor, fontSize: 11 } },
        grid: { left: 8, right: labelsOn && horizontal ? 64 : 16, top: showLegend && series.length > 1 ? 34 : labelsOn && !horizontal ? 22 : 14, bottom: 6, containLabel: true },
        tooltip: {
          trigger: 'axis', axisPointer: { type: series.some((s) => s.type === 'line') ? 'line' : 'shadow' }, confine: true,
          formatter: (params: any) => {
            const ps = Array.isArray(params) ? params : [params];
            const ci = ps[0]?.dataIndex ?? 0;
            let html = `<b>${ps[0]?.axisValueLabel ?? ''}</b>`;
            for (const p of ps) {
              const s = series[p.seriesIndex];
              html += `<br/>${p.marker} ${p.seriesName}: <b>${p.value === null || p.value === undefined ? '—' : s._vf(p.value)}</b>`;
            }
            tooltipData.forEach((arr, ti) => {
              html += `<br/><span style="opacity:.75">${c.valueLabels[c.nMain + ti]}: ${fmt(c.nMain + ti)(arr[ci])}</span>`;
            });
            return html;
          },
        },
        xAxis: horizontal ? valueAxis(0) : catAxis,
        yAxis: horizontal ? catAxis : c.type === 'combo' && c.nSecondary > 0 ? [valueAxis(0), { ...valueAxis(secondaryIdx), splitLine: { show: false } }] : valueAxis(0),
        series: series.map(({ _vf, ...s }) => ({ ...s, tooltip: undefined })) as any,
      };
      // re-anexa os formatadores (removidos acima para não poluir a série)
      (option.series as any[]).forEach((s, i) => { s._vf = series[i]._vf; });
      return { option, categories, seriesRaw };
    }

    case 'pie': case 'donut': {
      const categories = c.rows.map((r) => r.d0);
      const option: EChartsOption = {
        ...base,
        tooltip: { trigger: 'item', confine: true, formatter: (p: any) => `${p.marker} ${p.name}<br/><b>${fmt(0)(p.value)}</b> (${p.percent}%)` },
        legend: { show: showLegend, type: 'scroll', top: 0, textStyle: { color: c.textColor, fontSize: 11 } },
        series: [{
          type: 'pie',
          radius: c.type === 'donut' ? ['42%', '68%'] : ['0%', '68%'],
          center: ['50%', showLegend ? '56%' : '50%'],
          itemStyle: { borderColor: c.dark ? '#1c1f2b' : '#fff', borderWidth: 1.5 },
          label: { show: labelsOn !== false, color: c.textColor, fontSize: 10, formatter: '{d}%' },
          data: c.rows.map((r) => ({ name: label(r.d0), value: r.v0, itemStyle: { opacity: opacity(r.d0) } })),
        }],
      };
      return { option, categories, seriesRaw: [] };
    }

    case 'treemap': {
      const categories = c.rows.map((r) => r.d0);
      return {
        categories, seriesRaw: [],
        option: {
          ...base,
          tooltip: { confine: true, formatter: (p: any) => `${p.name}<br/><b>${fmt(0)(p.value)}</b>` },
          series: [{
            type: 'treemap', roam: false, nodeClick: false, breadcrumb: { show: false },
            width: '100%', height: '100%', top: 0, left: 0,
            label: { show: true, formatter: (p: any) => `${p.name}\n${compact(p.value, c.valueFormats[0]?.kind)}`, fontSize: 11 },
            itemStyle: { borderColor: c.dark ? '#1c1f2b' : '#fff', borderWidth: 2, gapWidth: 2 },
            data: c.rows.map((r, i) => ({ name: label(r.d0), value: r.v0, itemStyle: { color: c.palette[i % c.palette.length], opacity: opacity(r.d0) } })),
          }],
        },
      };
    }

    case 'funnel': {
      const sorted = [...c.rows].sort((a, b) => (b.v0 ?? 0) - (a.v0 ?? 0));
      const categories = sorted.map((r) => r.d0);
      return {
        categories, seriesRaw: [],
        option: {
          ...base,
          tooltip: { trigger: 'item', confine: true, formatter: (p: any) => `${p.name}<br/><b>${fmt(0)(p.value)}</b>` },
          series: [{
            type: 'funnel', sort: 'descending', left: '8%', width: '84%', top: 8, bottom: 8, gap: 2,
            label: { show: true, position: 'inside', formatter: (p: any) => `${p.name}: ${compact(p.value, c.valueFormats[0]?.kind)}`, fontSize: 11 },
            data: sorted.map((r) => ({ name: label(r.d0), value: r.v0, itemStyle: { opacity: opacity(r.d0) } })),
          }],
        },
      };
    }

    case 'scatter': {
      const groups = c.hasLegend ? uniq(c.rows, 'd1') : [null];
      const sizeIdx = c.valueLabels.length >= 3 ? 2 : -1;
      const sizes = sizeIdx >= 0 ? c.rows.map((r) => Number(r.v2) || 0) : [];
      const maxSize = Math.max(1, ...sizes);
      const categories = c.rows.map((r) => r.d0);
      const series: any[] = groups.map((g) => ({
        name: c.hasLegend ? label(g) : c.valueLabels[1] ?? '',
        type: 'scatter',
        data: c.rows.filter((r) => !c.hasLegend || keyOf(r.d1) === keyOf(g)).map((r) => ({
          value: [r.v0, r.v1, r.v2], name: label(r.d0), raw: r.d0,
          symbolSize: sizeIdx >= 0 ? 6 + 34 * Math.sqrt((Number(r.v2) || 0) / maxSize) : 10,
          itemStyle: { opacity: c.selected ? opacity(r.d0) : 0.8 },
        })),
      }));
      return {
        categories, seriesRaw: groups,
        option: {
          ...base,
          legend: { show: showLegend && c.hasLegend, type: 'scroll', top: 0, textStyle: { color: c.textColor, fontSize: 11 } },
          grid: { left: 8, right: 20, top: c.hasLegend ? 34 : 16, bottom: 22, containLabel: true },
          tooltip: {
            trigger: 'item', confine: true,
            formatter: (p: any) => `<b>${p.data.name}</b><br/>${c.valueLabels[0]}: ${fmt(0)(p.value[0])}<br/>${c.valueLabels[1]}: ${fmt(1)(p.value[1])}${sizeIdx >= 0 ? `<br/>${c.valueLabels[2]}: ${fmt(2)(p.value[2])}` : ''}`,
          },
          xAxis: { type: 'value', name: c.valueLabels[0], nameLocation: 'middle', nameGap: 24, axisLabel: { ...axisText, formatter: (v: number) => compact(v, c.valueFormats[0]?.kind) }, splitLine },
          yAxis: { type: 'value', name: c.valueLabels[1], axisLabel: { ...axisText, formatter: (v: number) => compact(v, c.valueFormats[1]?.kind) }, splitLine },
          series,
        },
      };
    }

    case 'waterfall': {
      const categories = c.rows.map((r) => r.d0);
      const vals = c.rows.map((r) => Number(r.v0) || 0);
      const bases: number[] = [], up: (number | string)[] = [], down: (number | string)[] = [];
      let acc = 0;
      for (const v of vals) {
        if (v >= 0) { bases.push(acc); up.push(v); down.push('-'); } else { bases.push(acc + v); up.push('-'); down.push(-v); }
        acc += v;
      }
      const labels = [...categories.map(label), 'Total'];
      return {
        categories, seriesRaw: [],
        option: {
          ...base,
          grid: { left: 8, right: 16, top: 14, bottom: 6, containLabel: true },
          tooltip: {
            trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true,
            formatter: (ps: any) => {
              const i = ps[0].dataIndex;
              const v = i < vals.length ? vals[i] : acc;
              return `<b>${labels[i]}</b><br/>${c.valueLabels[0]}: <b>${fmt(0)(v)}</b>`;
            },
          },
          xAxis: { type: 'category', data: labels, axisLabel: { ...axisText, hideOverlap: true }, axisTick: { show: false } },
          yAxis: { type: 'value', axisLabel: { ...axisText, formatter: (v: number) => compact(v, c.valueFormats[0]?.kind) }, splitLine },
          series: [
            { type: 'bar', stack: 'w', itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, data: [...bases, 0], tooltip: { show: false } } as any,
            { name: 'Aumento', type: 'bar', stack: 'w', itemStyle: { color: '#1AAB40' }, label: { show: labelsOn, position: 'top', fontSize: 10, formatter: (p: any) => compact(p.value, c.valueFormats[0]?.kind) }, data: [...up, '-'] },
            { name: 'Redução', type: 'bar', stack: 'w', itemStyle: { color: '#D64550' }, label: { show: labelsOn, position: 'bottom', fontSize: 10, formatter: (p: any) => '-' + compact(p.value, c.valueFormats[0]?.kind) }, data: [...down, '-'] },
            { name: 'Total', type: 'bar', stack: 'w', itemStyle: { color: c.palette[0] }, label: { show: labelsOn, position: 'top', fontSize: 10, formatter: (p: any) => compact(p.value, c.valueFormats[0]?.kind) }, data: [...vals.map(() => '-'), acc] },
          ],
        },
      };
    }

    case 'heatmap': {
      const xs = uniq(c.rows, 'd0');
      const ys = uniq(c.rows, 'd1');
      const xi = new Map(xs.map((k, i) => [keyOf(k), i]));
      const yi = new Map(ys.map((k, i) => [keyOf(k), i]));
      const values = c.rows.map((r) => Number(r.v0) || 0);
      return {
        categories: xs, seriesRaw: ys,
        option: {
          ...base,
          grid: { left: 8, right: 16, top: 10, bottom: 40, containLabel: true },
          tooltip: { confine: true, formatter: (p: any) => `${label(xs[p.value[0]])} · ${label(ys[p.value[1]])}<br/><b>${fmt(0)(p.value[2])}</b>` },
          xAxis: { type: 'category', data: xs.map(label), axisLabel: { ...axisText, hideOverlap: true }, splitArea: { show: true } },
          yAxis: { type: 'category', data: ys.map(label), axisLabel: axisText, splitArea: { show: true } },
          visualMap: {
            min: Math.min(0, ...values), max: Math.max(1, ...values), calculable: true, orient: 'horizontal', left: 'center', bottom: 0,
            itemHeight: 120, textStyle: { color: c.textColor, fontSize: 10 },
            inRange: { color: [c.dark ? '#22283a' : '#f0f6ff', c.palette[0]] },
            formatter: (v: any) => compact(Number(v), c.valueFormats[0]?.kind),
          },
          series: [{
            type: 'heatmap',
            data: c.rows.map((r) => [xi.get(keyOf(r.d0)), yi.get(keyOf(r.d1)), r.v0]),
            label: { show: labelsOn, fontSize: 10, formatter: (p: any) => compact(p.value[2], c.valueFormats[0]?.kind) },
          }],
        },
      };
    }

    case 'radar': {
      const categories = c.rows.map((r) => r.d0);
      const maxV = Math.max(1, ...c.rows.flatMap((r) => c.valueLabels.map((_, i) => Number(r['v' + i]) || 0)));
      return {
        categories, seriesRaw: [],
        option: {
          ...base,
          legend: { show: showLegend && c.valueLabels.length > 1, top: 0, textStyle: { color: c.textColor, fontSize: 11 } },
          tooltip: { confine: true },
          radar: { indicator: categories.map((k) => ({ name: label(k), max: maxV * 1.1 })), radius: '65%', axisName: { color: c.textColor, fontSize: 11 } },
          series: [{
            type: 'radar', areaStyle: { opacity: 0.2 },
            data: c.valueLabels.map((name, i) => ({ name, value: c.rows.map((r) => r['v' + i]) })),
          }],
        },
      };
    }

    case 'gauge': {
      const v = Number(c.rows[0]?.v0) || 0;
      const target = Number(c.rows[0]?.v1);
      const max = Number.isFinite(target) && target > 0 ? target : niceMax(v * 1.5);
      return {
        categories: [], seriesRaw: [],
        option: {
          ...base,
          series: [{
            type: 'gauge', min: 0, max, radius: '92%', center: ['50%', '60%'], startAngle: 200, endAngle: -20,
            progress: { show: true, width: 18, itemStyle: { color: c.palette[0] } },
            axisLine: { lineStyle: { width: 18, color: [[1, c.dark ? '#2a3042' : '#e6e6e6']] } },
            pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false },
            axisLabel: { show: true, distance: -40, color: c.textColor, fontSize: 10, formatter: (x: number) => (x === 0 || Math.abs(x - max) < 1e-9 ? compact(x, c.valueFormats[0]?.kind) : '') },
            anchor: { show: false },
            title: { show: false },
            detail: { valueAnimation: true, offsetCenter: [0, '0%'], fontSize: 22, fontWeight: 600, color: c.textColor, formatter: (x: number) => compact(x, c.valueFormats[0]?.kind) },
            data: [{ value: v }],
          }],
        },
      };
    }

    default:
      return { option: base, categories: [], seriesRaw: [] };
  }
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / p) * p;
}
