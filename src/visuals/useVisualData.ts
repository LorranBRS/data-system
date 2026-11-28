import { useEffect, useMemo, useState } from 'react';
import type { FieldRef, FilterDef, Page, QueryResult, ValueRef, Visual } from '../types';
import { query } from '../engine/duckdb';
import { cleanError } from '../engine/pipeline';
import { modelInfo, useStore } from '../store/store';
import type { CrossCondition, ModelInfo } from '../engine/queryBuilder';

const cache = new Map<string, Promise<QueryResult>>();

export function runCached(sql: string, version: number): Promise<QueryResult> {
  const key = version + '|' + sql;
  let p = cache.get(key);
  if (!p) {
    p = query(sql);
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    if (cache.size > 300) cache.delete(cache.keys().next().value!);
  }
  return p;
}

export function useModel(): ModelInfo {
  const project = useStore((s) => s.project);
  const schemas = useStore((s) => s.schemas);
  return useMemo(() => modelInfo({ project, schemas }), [project, schemas]);
}

/** Executa uma lista de SQL (gerada de forma síncrona) e devolve os resultados. */
export function useSqlList(build: () => string[], deps: unknown[]) {
  const version = useStore((s) => s.dataVersion);
  const [state, setState] = useState<{ results: QueryResult[] | null; error: string | null; loading: boolean }>({ results: null, error: null, loading: true });
  const built = useMemo(() => {
    try { return { sqls: build(), error: null as string | null }; } catch (e: any) { return { sqls: [] as string[], error: String(e?.message ?? e) }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  const key = built.sqls.join('\n;;\n');

  useEffect(() => {
    if (built.error) { setState({ results: null, error: built.error, loading: false }); return; }
    if (!built.sqls.length) { setState({ results: [], error: null, loading: false }); return; }
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    Promise.all(built.sqls.map((s) => runCached(s, version)))
      .then((results) => { if (alive) setState({ results, error: null, loading: false }); })
      .catch((e) => { if (alive) setState({ results: null, error: cleanError(e), loading: false }); });
    return () => { alive = false; };
  }, [key, version, built.error]);

  return { ...state, sqls: built.sqls };
}

export function slicerToFilter(v: Visual): FilterDef | null {
  const field = v.fields.field?.[0] as FieldRef | undefined;
  if (!field || !v.slicer) return null;
  if (v.format.slicerStyle === 'range') {
    if (!v.slicer.min && !v.slicer.max) return null;
    return { id: 'slicer-' + v.id, kind: 'range', field, min: v.slicer.min, max: v.slicer.max };
  }
  if (!v.slicer.values?.length) return null;
  return { id: 'slicer-' + v.id, kind: 'basic', field, values: v.slicer.values };
}

/** Filtros efetivos para um visual: relatório + página + visual + segmentações da página. */
export function useEffectiveFilters(visual: Visual, page: Page) {
  const reportFilters = useStore((s) => s.project.reportFilters);
  const cross = useStore((s) => s.crossFilters[page.id]);
  return useMemo(() => {
    const filters: FilterDef[] = [...reportFilters, ...page.filters, ...visual.filters];
    for (const other of page.visuals) {
      if (other.id === visual.id || other.type !== 'slicer') continue;
      const f = slicerToFilter(other);
      if (f) filters.push(f);
    }
    const crossConds: CrossCondition[] = cross && cross.sourceVisualId !== visual.id ? cross.conditions : [];
    return { filters, cross: crossConds };
  }, [reportFilters, page.filters, page.visuals, visual.id, visual.filters, cross]);
}

export const isValueRef = (f: FieldRef | ValueRef): f is ValueRef => 'kind' in f;
export const asDims = (list?: (FieldRef | ValueRef)[]) => (list ?? []).filter((f) => !isValueRef(f)) as FieldRef[];
export const asValues = (list?: (FieldRef | ValueRef)[]) => (list ?? []).filter(isValueRef);
