import type { FieldRef, FilterDef, Visual } from '../types';
import { buildQuery, type CrossCondition, type ModelInfo } from '../engine/queryBuilder';
import { fieldLabel } from '../lib/fields';
import { asDims, asValues } from './useVisualData';

/** Consulta "plana" com todos os campos do visual — usada em Ver dados / Exportar CSV. */
export function visualDataQuery(visual: Visual, model: ModelInfo, filters: FilterDef[], cross: CrossCondition[]) {
  const f = visual.fields;
  const dimRoles = ['axis', 'legend', 'rows', 'columns', 'details', 'field'] as const;
  const valueRoles = ['values', 'secondary', 'x', 'y', 'size', 'target', 'tooltips'] as const;
  const dims: FieldRef[] = [];
  for (const r of dimRoles) for (const d of asDims(f[r])) if (!dims.some((x) => x.table === d.table && x.column === d.column)) dims.push(d);
  for (const d of asDims(f.values)) if (!dims.some((x) => x.table === d.table && x.column === d.column)) dims.push(d);
  const values = valueRoles.flatMap((r) => asValues(f[r]));
  if (!dims.length && !values.length) return null;
  const q = buildQuery(model, { dims, values, filters, cross, limit: 100000 });
  const headers = [...dims.map((d) => fieldLabel(d, model.measures)), ...values.map((v) => fieldLabel(v, model.measures))];
  return { ...q, headers };
}

export function toCsv(headers: string[], keys: string[], rows: Record<string, any>[]) {
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[";\n,]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [headers.map(cell).join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n');
}

export function downloadText(name: string, text: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob(['﻿' + text], { type: mime });
  downloadBlob(name, blob);
}

export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
