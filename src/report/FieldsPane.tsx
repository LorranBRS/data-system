import { useState } from 'react';
import { Calculator, Calendar, ChevronRight, EyeOff, Hash, Search, Sigma, Table as TableIcon, Type, ToggleLeft } from 'lucide-react';
import { useStore } from '../store/store';
import { addFieldSmart, type DragField } from '../store/actions';
import { isDateType, isNumericType } from '../engine/sql';
import { useMenu } from '../ui/primitives';
import { DRAG_MIME } from './Canvas';
import { findVisual } from '../store/actions';
import { visualDef } from '../visuals/defs';

export function columnIcon(type: string, name = '') {
  if (isNumericType(type) && !/id$/i.test(name)) return <Sigma size={13} />;
  if (isNumericType(type)) return <Hash size={13} />;
  if (isDateType(type)) return <Calendar size={13} />;
  if (/BOOL/i.test(type)) return <ToggleLeft size={13} />;
  return <Type size={13} />;
}

export function FieldsPane() {
  const project = useStore((s) => s.project);
  const schemas = useStore((s) => s.schemas);
  const selectedId = useStore((s) => s.selectedVisualId);
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const menu = useMenu();
  const st = useStore.getState;

  // campos usados no visual selecionado (para marcar com ✓)
  const used = new Set<string>();
  const sel = selectedId ? findVisual(project, selectedId) : null;
  if (sel) {
    for (const r of visualDef(sel.visual.type).roles) {
      for (const f of sel.visual.fields[r.role] ?? []) {
        if ('kind' in f) used.add(f.kind === 'measure' ? 'm:' + f.id : `c:${f.table}.${f.column}`);
        else used.add(`c:${f.table}.${f.column}`);
      }
    }
  }

  const tables = project.queries.filter((x) => x.load && schemas[x.name]);
  const match = (s: string) => !q || s.toLowerCase().includes(q.toLowerCase());

  const dragStart = (e: React.DragEvent, d: DragField) => {
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(d));
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div className="pane fields-pane">
      <div className="pane-title">Dados</div>
      <div className="search-box"><Search size={13} /><input placeholder="Pesquisar" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="fields-list">
        {!tables.length && <div className="muted pad">Nenhuma tabela carregada. Use <b>Obter dados</b>.</div>}
        {tables.map((t) => {
          const cols = schemas[t.name].filter((c) => !project.columnSettings[`${t.name}.${c.name}`]?.hidden && match(c.name));
          const measures = project.measures.filter((m) => m.table === t.name && match(m.name));
          if (q && !cols.length && !measures.length && !match(t.name)) return null;
          const open = !closed.has(t.name) || !!q;
          return (
            <div key={t.id} className="field-table">
              <div
                className="field-table-head"
                onClick={() => setClosed((s) => { const n = new Set(s); if (n.has(t.name)) n.delete(t.name); else n.add(t.name); return n; })}
                onContextMenu={(e) => {
                  e.preventDefault();
                  menu(e, [
                    { label: 'Nova medida', icon: <Calculator size={14} />, onClick: () => st().openDialog('measure', { table: t.name }) },
                    { label: 'Editar consulta', onClick: () => { st().setEditingQuery(t.id); st().setView('transform'); } },
                    { label: 'Exibir dados', onClick: () => useStore.setState({ view: 'data', dataViewTable: t.name }) },
                  ]);
                }}
              >
                <ChevronRight size={13} className={'chev' + (open ? ' open' : '')} />
                <TableIcon size={14} />
                <span className="field-table-name">{t.name}</span>
              </div>
              {open && (
                <div className="field-items">
                  {measures.map((m) => (
                    <div
                      key={m.id}
                      className={'field-item measure' + (used.has('m:' + m.id) ? ' used' : '')}
                      draggable
                      onDragStart={(e) => dragStart(e, { kind: 'measure', id: m.id })}
                      onClick={() => addFieldSmart({ kind: 'measure', id: m.id })}
                      onDoubleClick={() => st().openDialog('measure', { id: m.id })}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        menu(e, [
                          { label: 'Editar medida', onClick: () => st().openDialog('measure', { id: m.id }) },
                          { label: 'Excluir medida', danger: true, onClick: () => st().mutate((p) => { p.measures = p.measures.filter((x) => x.id !== m.id); }) },
                        ]);
                      }}
                      title={m.expression}
                    >
                      <span className="chk">{used.has('m:' + m.id) ? '✓' : ''}</span>
                      <Calculator size={13} className="fi-icon m" />
                      <span>{m.name}</span>
                    </div>
                  ))}
                  {cols.map((c) => {
                    const key = `${t.name}.${c.name}`;
                    const setting = project.columnSettings[key];
                    return (
                      <div
                        key={c.name}
                        className={'field-item' + (used.has('c:' + key) ? ' used' : '')}
                        draggable
                        onDragStart={(e) => dragStart(e, { kind: 'column', table: t.name, column: c.name })}
                        onClick={() => addFieldSmart({ kind: 'column', table: t.name, column: c.name })}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          const setSetting = (patch: any) => st().mutate((p) => { p.columnSettings[key] = { ...p.columnSettings[key], ...patch }; });
                          menu(e, [
                            { label: 'Nova medida', icon: <Calculator size={14} />, onClick: () => st().openDialog('measure', { table: t.name, column: c.name }) },
                            { separator: true },
                            { label: 'Resumir: Soma', checked: setting?.summarize === 'sum', onClick: () => setSetting({ summarize: 'sum' }) },
                            { label: 'Resumir: Média', checked: setting?.summarize === 'avg', onClick: () => setSetting({ summarize: 'avg' }) },
                            { label: 'Resumir: Contagem', checked: setting?.summarize === 'count', onClick: () => setSetting({ summarize: 'count' }) },
                            { label: 'Não resumir', checked: setting?.summarize === 'none', onClick: () => setSetting({ summarize: 'none' }) },
                            { separator: true },
                            { label: 'Formato: Moeda (R$)', checked: setting?.format === 'currency', onClick: () => setSetting({ format: 'currency' }) },
                            { label: 'Formato: Porcentagem', checked: setting?.format === 'percent', onClick: () => setSetting({ format: 'percent' }) },
                            { label: 'Formato: Número', checked: setting?.format === 'number', onClick: () => setSetting({ format: 'number' }) },
                            { label: 'Formato: Automático', checked: !setting?.format || setting.format === 'auto', onClick: () => setSetting({ format: 'auto' }) },
                            { separator: true },
                            { label: 'Classificar por coluna…', onClick: () => st().openDialog('sortBy', { table: t.name, column: c.name }) },
                            { label: 'Ocultar no relatório', icon: <EyeOff size={14} />, onClick: () => setSetting({ hidden: true }) },
                          ]);
                        }}
                      >
                        <span className="chk">{used.has('c:' + key) ? '✓' : ''}</span>
                        <span className="fi-icon">{columnIcon(c.type, c.name)}</span>
                        <span>{c.name}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
