import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { Page, Row, Visual } from '../types';
import { buildQuery } from '../engine/queryBuilder';
import { fieldLabel } from '../lib/fields';
import { dimLabel, formatValue, valueFormat } from '../lib/format';
import { asDims, asValues, useEffectiveFilters, useModel, useSqlList } from './useVisualData';
import { keyOf } from './chartOption';
import { VisualMessage } from './VisualMessage';

const MAX_COLS = 40;
const label = dimLabel;

export function MatrixVisual({ visual, page }: { visual: Visual; page: Page }) {
  const model = useModel();
  const { filters, cross } = useEffectiveFilters(visual, page);
  const rowDims = asDims(visual.fields.rows);
  const colDim = asDims(visual.fields.columns)[0];
  const values = asValues(visual.fields.values);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // consulta por nível: k = 0 (total geral) .. rowDims.length; com e sem a dimensão de colunas
  const { results, error } = useSqlList(() => {
    if (!values.length || (!rowDims.length && !colDim)) return [];
    const out: string[] = [];
    for (let k = 0; k <= rowDims.length; k++) {
      const dims = rowDims.slice(0, k);
      out.push(buildQuery(model, { dims, values, filters, cross, limit: 20000 }).sql);
      if (colDim) out.push(buildQuery(model, { dims: [...dims, colDim], values, filters, cross, limit: 50000 }).sql);
    }
    return out;
  }, [model, filters, cross, JSON.stringify([rowDims, colDim, values])]);

  const data = useMemo(() => {
    if (!results?.length) return null;
    const step = colDim ? 2 : 1;
    // valores: mapa "nível|caminho|coluna" -> linha
    const cells = new Map<string, Row>();
    const levels: Row[][] = [];
    let colValues: unknown[] = [];
    for (let k = 0; k <= rowDims.length; k++) {
      const base = results[k * step];
      levels.push(base.rows);
      for (const r of base.rows) cells.set(`${k}|${pathKey(r, k)}|*`, r);
      if (colDim) {
        const withCol = results[k * step + 1];
        for (const r of withCol.rows) cells.set(`${k}|${pathKey(r, k)}|${keyOf(r['d' + k])}`, r);
        if (k === 0) colValues = withCol.rows.map((r) => r.d0).slice(0, MAX_COLS);
      }
    }
    return { cells, levels, colValues };
  }, [results, rowDims.length, colDim]);

  if (!values.length || (!rowDims.length && !colDim)) return <VisualMessage text="Adicione Linhas e Valores" type="matrix" />;
  if (error) return <VisualMessage text={error} error />;
  if (!data) return <VisualMessage text="Carregando…" />;

  const fmts = values.map((v) => valueFormat(v, model.measures, model.columnSettings));
  const colKeys = colDim ? [...data.colValues.map(keyOf), '*'] : ['*'];
  const colLabels = colDim ? [...data.colValues.map(label), 'Total'] : [''];
  const fs = visual.format.fontSize ?? 12;

  const renderCells = (k: number, pk: string) =>
    colKeys.map((ck) => values.map((_, vi) => {
      const r = data.cells.get(`${k}|${pk}|${ck}`);
      return <td key={ck + vi} className={'num' + (ck === '*' && colDim ? ' tot' : '')}>{r ? formatValue(r['v' + vi], fmts[vi].kind, fmts[vi].decimals) : ''}</td>;
    }));

  const renderLevel = (k: number, prefix: unknown[]): JSX.Element[] => {
    if (k >= rowDims.length) return [];
    const rows = data.levels[k + 1].filter((r) => prefix.every((p, i) => keyOf(r['d' + i]) === keyOf(p)));
    return rows.map((r) => {
      const path = [...prefix, r['d' + k]];
      const pk = path.map(keyOf).join('\u0001');
      const canExpand = k + 1 < rowDims.length;
      const open = expanded.has(pk);
      return (
        <Fragment key={pk}>
          <tr className={'lvl' + k}>
            <td className="rowhdr" style={{ paddingLeft: 8 + k * 16 }}>
              {canExpand ? (
                <button className="mx-toggle" onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(pk)) n.delete(pk); else n.add(pk); return n; })}>
                  {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
              ) : <span className="mx-spacer" />}
              {label(r['d' + k])}
            </td>
            {renderCells(k + 1, pk)}
          </tr>
          {open && renderLevel(k + 1, path)}
        </Fragment>
      );
    });
  };

  return (
    <div className="matrix-wrap" style={{ fontSize: fs }}>
      <table className="matrix">
        <thead>
          {colDim && (
            <tr>
              <th className="rowhdr">{fieldLabel(colDim, model.measures)}</th>
              {colLabels.map((l, i) => <th key={i} colSpan={values.length} className="colgrp">{l}</th>)}
            </tr>
          )}
          <tr>
            <th className="rowhdr">{rowDims.map((d) => fieldLabel(d, model.measures)).join(' / ')}</th>
            {colKeys.map((ck) => values.map((v, vi) => <th key={ck + vi} className="num">{fieldLabel(v, model.measures)}</th>))}
          </tr>
        </thead>
        <tbody>
          {renderLevel(0, [])}
          {visual.format.showTotals !== false && (
            <tr className="grand">
              <td className="rowhdr">Total</td>
              {renderCells(0, '')}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function pathKey(r: Row, k: number) {
  const parts: string[] = [];
  for (let i = 0; i < k; i++) parts.push(keyOf(r['d' + i]));
  return parts.join('\u0001');
}
