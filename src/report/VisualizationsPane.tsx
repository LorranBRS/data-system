import { useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import type { AggFn, FieldRef, Role, ValueRef, Visual, VisualFormat } from '../types';
import { useStore } from '../store/store';
import { addFieldToRole, addVisual, changeVisualType, findVisual, removeFieldFromRole, updateVisual, type DragField } from '../store/actions';
import { CHART_TYPES, VISUALS, visualDef } from '../visuals/defs';
import { VisualIcon } from '../ui/VisualIcon';
import { fieldLabel } from '../lib/fields';
import { AGG_LABELS } from '../engine/steps';
import { Field, Toggle, useMenu } from '../ui/primitives';
import { DRAG_MIME } from './Canvas';

export function VisualizationsPane() {
  const project = useStore((s) => s.project);
  const selectedId = useStore((s) => s.selectedVisualId);
  const [tab, setTab] = useState<'fields' | 'format'>('fields');
  const sel = selectedId ? findVisual(project, selectedId) : null;

  return (
    <div className="pane viz-pane">
      <div className="pane-title">Visualizações</div>
      <div className="viz-gallery">
        {VISUALS.map((v) => (
          <button
            key={v.type}
            className={'viz-btn' + (sel?.visual.type === v.type ? ' active' : '')}
            title={v.label}
            onClick={() => (sel ? changeVisualType(sel.visual.id, v.type) : addVisual(v.type))}
          >
            <VisualIcon type={v.type} />
          </button>
        ))}
      </div>
      {sel ? (
        <>
          <div className="tabs">
            <button className={tab === 'fields' ? 'on' : ''} onClick={() => setTab('fields')}>Campos</button>
            <button className={tab === 'format' ? 'on' : ''} onClick={() => setTab('format')}>Formatar</button>
          </div>
          <div className="pane-scroll">
            {tab === 'fields' ? <FieldWells visual={sel.visual} /> : <FormatPanel visual={sel.visual} />}
          </div>
        </>
      ) : (
        <div className="muted pad">Selecione um visual para editar os campos, ou clique em um tipo acima para adicionar um novo visual.</div>
      )}
    </div>
  );
}

function FieldWells({ visual }: { visual: Visual }) {
  const def = visualDef(visual.type);
  const measures = useStore((s) => s.project.measures);
  const [over, setOver] = useState<Role | null>(null);
  const menu = useMenu();
  if (!def.roles.length) return <div className="muted pad">Este visual não usa campos.</div>;
  return (
    <div className="wells">
      {def.roles.map((r) => {
        const items = visual.fields[r.role] ?? [];
        return (
          <div key={r.role} className="well">
            <div className="well-label">{r.label}</div>
            <div
              className={'well-drop' + (over === r.role ? ' over' : '')}
              onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); setOver(r.role); } }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const raw = e.dataTransfer.getData(DRAG_MIME);
                if (raw) addFieldToRole(visual.id, r.role, JSON.parse(raw) as DragField);
              }}
            >
              {items.map((f, i) => (
                <div key={i} className={'well-item' + ('kind' in f ? ' value' : '')}>
                  <span className="well-item-label" title={fieldLabel(f, measures)}>{fieldLabel(f, measures)}</span>
                  {'kind' in f && f.kind === 'column' && (
                    <button className="icon-btn xs" title="Resumir por" onClick={(e) => {
                      menu(e.currentTarget.getBoundingClientRect(), (Object.keys(AGG_LABELS) as AggFn[]).map((agg) => ({
                        label: AGG_LABELS[agg], checked: f.agg === agg,
                        onClick: () => updateVisual(visual.id, (v) => { const it = v.fields[r.role]![i] as ValueRef; if (it.kind === 'column') it.agg = agg; }),
                      })));
                    }}><ChevronDown size={12} /></button>
                  )}
                  {r.kind === 'any' && (
                    <button className="icon-btn xs" title="Mostrar valores / resumir" onClick={(e) => {
                      const isVal = 'kind' in f;
                      menu(e.currentTarget.getBoundingClientRect(), [
                        { label: 'Não resumir', checked: !isVal, onClick: () => updateVisual(visual.id, (v) => { const it = v.fields[r.role]![i]; if ('kind' in it && it.kind === 'column') v.fields[r.role]![i] = { table: it.table, column: it.column } as FieldRef; }) },
                        ...(Object.keys(AGG_LABELS) as AggFn[]).map((agg) => ({
                          label: AGG_LABELS[agg], checked: isVal && (f as any).agg === agg,
                          onClick: () => updateVisual(visual.id, (v) => { const it = v.fields[r.role]![i]; if (!('kind' in it)) v.fields[r.role]![i] = { kind: 'column', table: it.table, column: it.column, agg }; else if (it.kind === 'column') it.agg = agg; }),
                        })),
                      ]);
                    }}><ChevronDown size={12} /></button>
                  )}
                  <button className="icon-btn xs" title="Remover campo" onClick={() => removeFieldFromRole(visual.id, r.role, i)}><X size={12} /></button>
                </div>
              ))}
              {(!r.max || items.length < r.max) && <div className="well-placeholder">Adicionar campos aqui</div>}
            </div>
          </div>
        );
      })}
      {['column', 'stackedColumn', 'bar', 'stackedBar', 'line', 'area', 'pie', 'donut', 'treemap', 'funnel', 'combo', 'waterfall', 'percentColumn', 'percentBar', 'stackedArea'].includes(visual.type) && (visual.fields[visual.type === 'pie' || visual.type === 'donut' ? 'legend' : 'axis']?.length ?? 0) > 1 && (
        <div className="hint-box">Hierarquia com vários níveis: use os botões ↓ no cabeçalho do visual para fazer drill-down.</div>
      )}
    </div>
  );
}

function FormatPanel({ visual }: { visual: Visual }) {
  const f = visual.format;
  const set = (patch: Partial<VisualFormat>) => updateVisual(visual.id, (v) => { v.format = { ...v.format, ...patch }; });
  const isChart = CHART_TYPES.includes(visual.type);
  const axisChart = ['column', 'stackedColumn', 'percentColumn', 'bar', 'stackedBar', 'percentBar', 'line', 'area', 'stackedArea', 'combo', 'pie', 'donut', 'treemap', 'funnel'].includes(visual.type);
  return (
    <div className="format-panel">
      <div className="fmt-section">Geral</div>
      <Toggle label="Título" checked={f.showTitle !== false} onChange={(v) => set({ showTitle: v })} />
      <Field label="Texto do título"><input value={f.title ?? ''} placeholder="Automático" onChange={(e) => set({ title: e.target.value || undefined })} /></Field>
      <Field label="Cor de fundo">
        <div className="row gap">
          <input type="color" value={f.background ?? '#ffffff'} onChange={(e) => set({ background: e.target.value })} />
          {f.background && <button className="link" onClick={() => set({ background: undefined })}>Padrão</button>}
        </div>
      </Field>
      {(isChart || ['card', 'kpi', 'multiCard', 'text'].includes(visual.type)) && (
        <Field label={isChart ? 'Cor principal' : 'Cor do valor'}>
          <div className="row gap">
            <input type="color" value={f.color ?? '#118dff'} onChange={(e) => set({ color: e.target.value })} />
            {f.color && <button className="link" onClick={() => set({ color: undefined })}>Tema</button>}
          </div>
        </Field>
      )}
      {['card', 'multiCard', 'kpi', 'table', 'matrix', 'text'].includes(visual.type) && (
        <Field label="Tamanho da fonte"><input type="number" min={8} max={72} value={f.fontSize ?? ''} placeholder="Auto" onChange={(e) => set({ fontSize: e.target.value ? Number(e.target.value) : undefined })} /></Field>
      )}
      {isChart && (
        <>
          <div className="fmt-section">Gráfico</div>
          {visual.type !== 'gauge' && <Toggle label="Legenda" checked={f.showLegend !== false} onChange={(v) => set({ showLegend: v })} />}
          <Toggle label="Rótulos de dados" checked={!!f.dataLabels} onChange={(v) => set({ dataLabels: v })} />
          {['line', 'area', 'stackedArea', 'combo'].includes(visual.type) && <Toggle label="Linha suavizada" checked={f.smooth !== false} onChange={(v) => set({ smooth: v })} />}
        </>
      )}
      {axisChart && (
        <Field label="Classificar">
          <select value={f.sort ?? ''} onChange={(e) => set({ sort: (e.target.value || undefined) as any })}>
            <option value="">Automático</option>
            <option value="valueDesc">Valor (maior → menor)</option>
            <option value="valueAsc">Valor (menor → maior)</option>
            <option value="axisAsc">Eixo (A → Z)</option>
            <option value="axisDesc">Eixo (Z → A)</option>
          </select>
        </Field>
      )}
      {(axisChart || visual.type === 'table' || visual.type === 'scatter') && (
        <Field label="Limite de itens (Top N)"><input type="number" min={1} value={f.limit ?? ''} placeholder="Sem limite" onChange={(e) => set({ limit: e.target.value ? Number(e.target.value) : undefined })} /></Field>
      )}
      {(visual.type === 'table' || visual.type === 'matrix') && (
        <>
          <div className="fmt-section">Tabela</div>
          <Toggle label="Totais" checked={f.showTotals !== false} onChange={(v) => set({ showTotals: v })} />
          {visual.type === 'table' && <Toggle label="Barras de dados (formatação condicional)" checked={!!f.conditionalFormat} onChange={(v) => set({ conditionalFormat: v })} />}
        </>
      )}
      {visual.type === 'slicer' && (
        <Field label="Estilo da segmentação">
          <select value={f.slicerStyle ?? 'list'} onChange={(e) => { set({ slicerStyle: e.target.value as any }); updateVisual(visual.id, (v) => { v.slicer = undefined; }); }}>
            <option value="list">Lista</option>
            <option value="dropdown">Suspenso</option>
            <option value="buttons">Botões</option>
            <option value="range">Intervalo (números/datas)</option>
          </select>
        </Field>
      )}
      {visual.type === 'text' && (
        <Field label="Texto" hint="Use # para título, ## subtítulo, **negrito**, *itálico*, - lista">
          <textarea rows={6} value={f.text ?? ''} onChange={(e) => set({ text: e.target.value })} />
        </Field>
      )}
    </div>
  );
}
