import type { FieldRef, Measure, ValueRef } from '../types';
import { AGG_LABELS } from '../engine/steps';

export function fieldLabel(f: FieldRef | ValueRef, measures: Measure[]): string {
  if ('kind' in f) {
    if (f.kind === 'measure') return measures.find((m) => m.id === f.id)?.name ?? '(medida removida)';
    return `${AGG_LABELS[f.agg]} de ${f.column}`;
  }
  return f.column;
}

export const sameField = (a: FieldRef, b: FieldRef) => a.table === b.table && a.column === b.column;
