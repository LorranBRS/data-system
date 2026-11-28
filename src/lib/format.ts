import type { ColumnSetting, FormatKind, Measure, ValueRef } from '../types';

const nf = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat('pt-BR', opts);
const cache = new Map<string, Intl.NumberFormat>();
function fmt(key: string, opts: Intl.NumberFormatOptions) {
  let f = cache.get(key);
  if (!f) { f = nf(opts); cache.set(key, f); }
  return f;
}

export function formatValue(v: unknown, kind: FormatKind = 'auto', decimals = 2): string {
  if (v === null || v === undefined || v === '') return '(Em branco)';
  if (typeof v === 'boolean') return v ? 'Verdadeiro' : 'Falso';
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) return '∞';
  switch (kind) {
    case 'currency': return fmt('c' + decimals, { style: 'currency', currency: 'BRL', minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v);
    case 'percent': return fmt('p' + decimals, { style: 'percent', minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v);
    case 'integer': return fmt('i', { maximumFractionDigits: 0 }).format(v);
    case 'number': return fmt('n' + decimals, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v);
    case 'text': return String(v);
    default:
      return Number.isInteger(v) ? fmt('i', { maximumFractionDigits: 0 }).format(v) : fmt('a', { maximumFractionDigits: 2 }).format(v);
  }
}

/** Rótulo de categoria (eixos, segmentações, linhas de matriz): inteiros sem separador de milhar (ex.: anos e IDs). */
export function dimLabel(v: unknown): string {
  if (v === null || v === undefined) return '(Em branco)';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : formatValue(v);
  if (typeof v === 'boolean') return v ? 'Verdadeiro' : 'Falso';
  return String(v);
}

/** Formato compacto para eixos e cartões: 1,2 mil · 3,4 mi · 5,6 bi */
export function compact(v: unknown, kind: FormatKind = 'auto'): string {
  if (typeof v !== 'number') return formatValue(v, kind);
  if (kind === 'percent') return formatValue(v, 'percent', 1);
  const a = Math.abs(v);
  const prefix = kind === 'currency' ? 'R$ ' : '';
  const sign = v < 0 ? '-' : '';
  const n = (x: number, s: string) => sign + prefix + fmt('k', { maximumFractionDigits: 1 }).format(x) + s;
  if (a >= 1e9) return n(a / 1e9, ' bi');
  if (a >= 1e6) return n(a / 1e6, ' mi');
  if (a >= 1e4) return n(a / 1e3, ' mil');
  return formatValue(v, kind === 'auto' ? 'auto' : kind, kind === 'currency' ? 2 : 0);
}

export function valueFormat(v: ValueRef, measures: Measure[], settings: Record<string, ColumnSetting>): { kind: FormatKind; decimals: number } {
  if (v.kind === 'measure') {
    const m = measures.find((x) => x.id === v.id);
    return { kind: m?.format ?? 'auto', decimals: m?.decimals ?? 2 };
  }
  if (v.agg === 'count' || v.agg === 'countDistinct') return { kind: 'integer', decimals: 0 };
  const s = settings[`${v.table}.${v.column}`];
  return { kind: s?.format ?? 'auto', decimals: 2 };
}
