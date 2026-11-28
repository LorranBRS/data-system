import { useState } from 'react';
import { Plus, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useActivePage, useStore } from '../store/store';
import { addPage, deletePage, duplicatePage } from '../store/actions';
import { useMenu } from '../ui/primitives';
import { Canvas } from './Canvas';
import { FieldsPane } from './FieldsPane';
import { VisualizationsPane } from './VisualizationsPane';
import { FiltersPane } from './FiltersPane';

export function ReportView() {
  const page = useActivePage();
  const [panes, setPanes] = useState({ filters: true, viz: true, fields: true });
  return (
    <div className="report-view">
      <div className="report-main">
        <Canvas page={page} />
        <PageTabs />
      </div>
      <div className="side-panes">
        {panes.filters ? <div className="pane-wrap w-filters"><button className="pane-collapse" title="Recolher" onClick={() => setPanes({ ...panes, filters: false })}><PanelRightClose size={14} /></button><FiltersPane /></div>
          : <button className="pane-collapsed" onClick={() => setPanes({ ...panes, filters: true })}><PanelRightOpen size={14} /><span>Filtros</span></button>}
        {panes.viz ? <div className="pane-wrap w-viz"><button className="pane-collapse" title="Recolher" onClick={() => setPanes({ ...panes, viz: false })}><PanelRightClose size={14} /></button><VisualizationsPane /></div>
          : <button className="pane-collapsed" onClick={() => setPanes({ ...panes, viz: true })}><PanelRightOpen size={14} /><span>Visualizações</span></button>}
        {panes.fields ? <div className="pane-wrap w-fields"><button className="pane-collapse" title="Recolher" onClick={() => setPanes({ ...panes, fields: false })}><PanelRightClose size={14} /></button><FieldsPane /></div>
          : <button className="pane-collapsed" onClick={() => setPanes({ ...panes, fields: true })}><PanelRightOpen size={14} /><span>Dados</span></button>}
      </div>
    </div>
  );
}

function PageTabs() {
  const pages = useStore((s) => s.project.pages);
  const activeId = useStore((s) => s.activePageId);
  const [editing, setEditing] = useState<string | null>(null);
  const menu = useMenu();
  const st = useStore.getState;
  const rename = (id: string, name: string) => st().mutate((p) => { const pg = p.pages.find((x) => x.id === id); if (pg && name.trim()) pg.name = name.trim(); });
  return (
    <div className="page-tabs">
      {pages.map((p) => (
        <div
          key={p.id}
          className={'page-tab' + (p.id === activeId ? ' active' : '')}
          onClick={() => st().setActivePage(p.id)}
          onDoubleClick={() => setEditing(p.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            menu(e, [
              { label: 'Renomear página', onClick: () => setEditing(p.id) },
              { label: 'Duplicar página', onClick: () => duplicatePage(p.id) },
              { label: 'Excluir página', danger: true, onClick: () => deletePage(p.id) },
            ]);
          }}
        >
          {editing === p.id ? (
            <input autoFocus defaultValue={p.name} onBlur={(e) => { rename(p.id, e.target.value); setEditing(null); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null); }} />
          ) : p.name}
        </div>
      ))}
      <button className="icon-btn" title="Nova página" onClick={addPage}><Plus size={15} /></button>
    </div>
  );
}
