import { ArrowDown, ArrowUp, ChevronsDown, Copy, Download, Image, Maximize2, Minimize2, Table2, Trash2, FilterX, GripHorizontal } from 'lucide-react';
import type { Page, Visual } from '../types';
import { useStore } from '../store/store';
import { deleteVisual, duplicateVisual, updateVisual } from '../store/actions';
import { VisualRenderer } from '../visuals/VisualRenderer';
import { supportsDrill, visualDef } from '../visuals/defs';
import { DRILL_ALL, hierarchyRole } from '../visuals/ChartVisual';
import { chartInstances } from '../visuals/EChart';
import { downloadBlob } from '../visuals/exportData';
import { fieldLabel } from '../lib/fields';
import { asDims, asValues } from '../visuals/useVisualData';
import { themeById } from '../lib/themes';
import { ErrorBoundary } from '../ui/ErrorBoundary';

export function autoTitle(v: Visual, measures: any[]): string {
  if (v.type === 'text') return '';
  const def = visualDef(v.type);
  if (v.type === 'slicer') { const f = v.fields.field?.[0]; return f ? fieldLabel(f, measures) : def.label; }
  if (v.type === 'card' || v.type === 'multiCard' || v.type === 'kpi' || v.type === 'gauge') return '';
  const vals = [...asValues(v.fields.values), ...asValues(v.fields.secondary), ...asValues(v.fields.x), ...asValues(v.fields.y)].map((x) => fieldLabel(x, measures));
  const dimsAll = [...asDims(v.fields.axis), ...asDims(v.fields.legend), ...asDims(v.fields.rows), ...asDims(v.fields.columns), ...asDims(v.fields.details)];
  if (v.type === 'table') return '';
  const level = v.drill?.path?.length ?? 0;
  const hr = hierarchyRole(v.type);
  const levels = asDims(v.fields[hr]);
  const dims = levels.length > 1 ? [levels[Math.min(level, levels.length - 1)], ...dimsAll.filter((d) => !levels.includes(d))] : dimsAll;
  const vs = vals.length > 2 ? vals.slice(0, 2).join(', ') + '…' : vals.join(' e ');
  const ds = dims.map((d) => fieldLabel(d, measures)).join(' e ');
  return vs && ds ? `${vs} por ${ds}` : vs || ds;
}

export function VisualContainer({ visual, page, focus }: { visual: Visual; page: Page; focus?: boolean }) {
  const selected = useStore((s) => s.selectedVisualId === visual.id);
  const measures = useStore((s) => s.project.measures);
  const themeId = useStore((s) => s.project.theme);
  const cross = useStore((s) => s.crossFilters[page.id]);
  const theme = themeById(themeId);
  const st = useStore.getState;
  const title = visual.format.title ?? autoTitle(visual, measures);
  const showTitle = visual.format.showTitle !== false && !!title;
  const hr = hierarchyRole(visual.type);
  const levels = asDims(visual.fields[hr]);
  const drillable = supportsDrill(visual.type) && levels.length > 1;
  const path = visual.drill?.path ?? [];
  const isChart = chartInstances.has(visual.id) || !['table', 'matrix', 'card', 'multiCard', 'slicer', 'text', 'kpi'].includes(visual.type);
  const isSource = cross?.sourceVisualId === visual.id;

  const exportPng = () => {
    const chart = chartInstances.get(visual.id);
    if (!chart) return;
    const url = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: theme.visual });
    fetch(url).then((r) => r.blob()).then((b) => downloadBlob(`${title || 'visual'}.png`, b));
  };

  return (
    <div
      className={'visual' + (selected ? ' selected' : '') + (focus ? ' focus' : '')}
      style={{ background: visual.format.background ?? theme.visual, color: theme.text }}
      onMouseDown={() => { if (!selected) st().selectVisual(visual.id); }}
    >
      {!focus && <div className="visual-drag visual-drag-strip" title="Arraste para mover" />}
      <div className="visual-actions">
        {!focus && <span className="visual-drag grip" title="Arraste para mover"><GripHorizontal size={13} /></span>}
        {drillable && (
          <>
            <button className="icon-btn sm" title="Fazer drill up" disabled={!path.length} onClick={() => updateVisual(visual.id, (v) => { v.drill = { enabled: v.drill?.enabled ?? false, path: path.slice(0, -1) }; }, false)}><ArrowUp size={13} /></button>
            <button className={'icon-btn sm' + (visual.drill?.enabled ? ' active' : '')} title="Ativar o modo drill-down (clique em um ponto para detalhar)" onClick={() => updateVisual(visual.id, (v) => { v.drill = { enabled: !v.drill?.enabled, path: v.drill?.path ?? [] }; }, false)}><ArrowDown size={13} /></button>
            <button className="icon-btn sm" title="Ir para o próximo nível da hierarquia" disabled={path.length >= levels.length - 1} onClick={() => updateVisual(visual.id, (v) => { v.drill = { enabled: v.drill?.enabled ?? false, path: [...path, DRILL_ALL] }; }, false)}><ChevronsDown size={13} /></button>
            <span className="sep" />
          </>
        )}
        {isSource && <button className="icon-btn sm" title="Limpar filtro cruzado" onClick={() => st().setCrossFilter(page.id, null)}><FilterX size={13} /></button>}
        {visual.type !== 'text' && <button className="icon-btn sm" title="Ver dados / SQL" onClick={() => st().openDialog('visualData', { visualId: visual.id, pageId: page.id })}><Table2 size={13} /></button>}
        {visual.type !== 'text' && <button className="icon-btn sm" title="Exportar dados (CSV)" onClick={() => st().openDialog('visualData', { visualId: visual.id, pageId: page.id, download: true })}><Download size={13} /></button>}
        {isChart && <button className="icon-btn sm" title="Exportar imagem (PNG)" onClick={exportPng}><Image size={13} /></button>}
        <button className="icon-btn sm" title={focus ? 'Voltar ao relatório' : 'Modo de foco'} onClick={() => st().setFocusVisual(focus ? null : visual.id)}>{focus ? <Minimize2 size={13} /> : <Maximize2 size={13} />}</button>
        {!focus && <button className="icon-btn sm" title="Duplicar" onClick={() => duplicateVisual(visual.id)}><Copy size={13} /></button>}
        {!focus && <button className="icon-btn sm" title="Remover" onClick={() => deleteVisual(visual.id)}><Trash2 size={13} /></button>}
      </div>
      {showTitle && <div className={'visual-title' + (focus ? '' : ' visual-drag')} style={{ color: theme.text }}>{title}</div>}
      {drillable && path.length > 0 && (
        <div className="drill-crumbs">
          {path.map((p, i) => <span key={i}>{fieldLabel(levels[i], measures)}: <b>{p === DRILL_ALL ? 'Todos' : p === null ? '(Em branco)' : String(p)}</b></span>)}
        </div>
      )}
      <div className="visual-body"><ErrorBoundary compact resetKey={JSON.stringify([visual.type, visual.fields])}><VisualRenderer visual={visual} page={page} /></ErrorBoundary></div>
    </div>
  );
}
