import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Row } from '../types';

export interface GridColumn {
  key: string;
  label: ReactNode;
  align?: 'left' | 'right';
  width?: number;
  render?: (v: any, row: Row) => ReactNode;
  cellStyle?: (v: any, row: Row) => CSSProperties | undefined;
  headerExtra?: ReactNode;
  headerClass?: string;
  onHeaderClick?: () => void;
  sortValue?: (v: any) => any;
}

interface Props {
  columns: GridColumn[];
  rows: Row[];
  totals?: Row | null;
  rowHeight?: number;
  sortable?: boolean;
  rowNumbers?: boolean;
  onCellClick?: (row: Row, col: GridColumn) => void;
  selectedColumn?: string | null;
  compact?: boolean;
  fontSize?: number;
  emptyText?: string;
}

export function DataGrid({ columns, rows, totals, rowHeight = 28, sortable, rowNumbers, onCellClick, selectedColumn, compact, fontSize, emptyText }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const c = columns.find((x) => x.key === sort.key);
    const sv = c?.sortValue ?? ((v: any) => v);
    return [...rows].sort((a, b) => {
      const x = sv(a[sort.key]), y = sv(b[sort.key]);
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (x < y ? -1 : 1) * sort.dir;
    });
  }, [rows, sort, columns]);

  const headerH = rowHeight + 2;
  const total = sorted.length;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 10);
  const end = Math.min(total, Math.ceil((scrollTop + height) / rowHeight) + 10);
  const visible = sorted.slice(start, end);

  const template = (rowNumbers ? '48px ' : '') + columns.map((c) => (c.width ? `${c.width}px` : 'minmax(110px, 1fr)')).join(' ');
  const style: CSSProperties = { gridTemplateColumns: template, fontSize };

  return (
    <div
      className={'grid' + (compact ? ' compact' : '')}
      ref={(el) => {
        (ref as any).current = el;
        if (el && Math.abs(el.clientHeight - height) > 4) setHeight(el.clientHeight || 600);
      }}
      onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
    >
      <div className="grid-inner" style={{ minHeight: headerH + total * rowHeight + (totals ? rowHeight : 0) }}>
        <div className="grid-row grid-head" style={{ ...style, height: headerH }}>
          {rowNumbers && <div className="grid-cell grid-rownum" />}
          {columns.map((c) => (
            <div
              key={c.key}
              className={'grid-cell ' + (c.headerClass ?? '') + (c.align === 'right' ? ' right' : '') + (selectedColumn === c.key ? ' selected' : '')}
              onClick={() => {
                if (c.onHeaderClick) c.onHeaderClick();
                else if (sortable) setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }));
              }}
            >
              <span className="grid-head-label">{c.label}</span>
              {sort?.key === c.key && <span className="sort-ind">{sort.dir === 1 ? '▲' : '▼'}</span>}
              {c.headerExtra}
            </div>
          ))}
        </div>
        <div style={{ height: start * rowHeight }} />
        {visible.map((r, i) => (
          <div key={start + i} className="grid-row" style={{ ...style, height: rowHeight }}>
            {rowNumbers && <div className="grid-cell grid-rownum">{start + i + 1}</div>}
            {columns.map((c) => {
              const v = r[c.key];
              return (
                <div
                  key={c.key}
                  className={'grid-cell' + (c.align === 'right' ? ' right' : '') + (v === null || v === undefined ? ' null' : '') + (selectedColumn === c.key ? ' selected' : '') + (onCellClick ? ' clickable' : '')}
                  style={c.cellStyle?.(v, r)}
                  onClick={onCellClick ? () => onCellClick(r, c) : undefined}
                  title={typeof v === 'string' ? v : undefined}
                >
                  {c.render ? c.render(v, r) : v === null || v === undefined ? 'null' : String(v)}
                </div>
              );
            })}
          </div>
        ))}
        <div style={{ height: (total - end) * rowHeight }} />
        {totals && (
          <div className="grid-row grid-total" style={{ ...style, height: rowHeight }}>
            {rowNumbers && <div className="grid-cell grid-rownum" />}
            {columns.map((c, i) => (
              <div key={c.key} className={'grid-cell' + (c.align === 'right' ? ' right' : '')}>
                {i === 0 && (totals[c.key] === undefined || totals[c.key] === null) ? 'Total' : c.render ? c.render(totals[c.key], totals) : totals[c.key] ?? ''}
              </div>
            ))}
          </div>
        )}
        {!total && <div className="grid-empty">{emptyText ?? 'Nenhuma linha'}</div>}
      </div>
    </div>
  );
}
