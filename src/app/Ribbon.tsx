import { useEffect, useRef, useState } from 'react';
import {
  BarChart3, Calculator, CalendarDays, ClipboardPaste, Database, FilePlus2, FolderOpen, HelpCircle, Keyboard, Network, Palette, Plus,
  Printer, Redo2, RefreshCw, Save, Sparkles, Type, Undo2, Wand2, Code2, Github, Sigma, Table2, Filter,
} from 'lucide-react';
import { useStore } from '../store/store';
import { addPage, addVisual } from '../store/actions';
import { openProjectDesktop, readProjectFile, saveProject } from '../store/projectFile';
import { isDesktop } from '../platform/desktop';
import { THEMES } from '../lib/themes';
import { useMenu } from '../ui/primitives';
import { VISUALS } from '../visuals/defs';
import { VisualIcon } from '../ui/VisualIcon';
import { autoDetectRelationships } from '../views/ModelView';

type Tab = 'home' | 'insert' | 'modeling' | 'view' | 'help';

export function Ribbon() {
  const [tab, setTab] = useState<Tab>('home');
  const project = useStore((s) => s.project);
  const refreshing = useStore((s) => s.refreshing);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const st = useStore.getState;
  const fileInput = useRef<HTMLInputElement>(null);
  const menu = useMenu();
  const [editingName, setEditingName] = useState(false);

  const openProject = () => { if (isDesktop) openProjectDesktop(); else fileInput.current?.click(); };
  useEffect(() => {
    window.addEventListener('ds:open-project', openProject);
    return () => window.removeEventListener('ds:open-project', openProject);
  }, []);

  const open = async (f: File) => {
    try {
      const p = await readProjectFile(f);
      await st().setProject(p);
      st().toast(`Projeto "${p.name}" aberto`, 'success');
    } catch (e: any) { st().toast('Não foi possível abrir: ' + (e?.message ?? e), 'error'); }
  };

  const B = ({ icon, label, onClick, disabled, title }: { icon: React.ReactNode; label: string; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; disabled?: boolean; title?: string }) => (
    <button className="rb-btn" onClick={onClick} disabled={disabled} title={title ?? label}>{icon}<span>{label}</span></button>
  );
  const Group = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="rb-group"><div className="rb-items">{children}</div><div className="rb-label">{label}</div></div>
  );

  return (
    <header className="ribbon">
      <div className="titlebar">
        <div className="brand"><svg width="20" height="20" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#fff" opacity=".18" /><rect x="7" y="17" width="4" height="8" rx="1" fill="#fff" /><rect x="14" y="11" width="4" height="14" rx="1" fill="#fff" /><rect x="21" y="6" width="4" height="19" rx="1" fill="#ffd23f" /></svg>Data System</div>
        <div className="qa">
          <button className="icon-btn light" title="Salvar (Ctrl+S)" onClick={() => saveProject()}><Save size={15} /></button>
          <button className="icon-btn light" title="Desfazer (Ctrl+Z)" disabled={!canUndo} onClick={() => st().undo()}><Undo2 size={15} /></button>
          <button className="icon-btn light" title="Refazer (Ctrl+Y)" disabled={!canRedo} onClick={() => st().redo()}><Redo2 size={15} /></button>
        </div>
        <div className="doc-name">
          {editingName ? (
            <input autoFocus defaultValue={project.name} onBlur={(e) => { const v = e.target.value.trim(); if (v) st().mutate((p) => { p.name = v; }); setEditingName(false); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          ) : <span onClick={() => setEditingName(true)} title="Clique para renomear">{project.name}</span>}
        </div>
        <div className="titlebar-right">
          {refreshing && <span className="busy"><RefreshCw size={13} className="spin" /> Atualizando dados…</span>}
        </div>
      </div>
      <div className="rb-tabs">
        <button className="rb-file" onClick={(e) => menu(e.currentTarget.getBoundingClientRect(), [
          { label: 'Novo relatório', icon: <FilePlus2 size={14} />, onClick: () => st().openDialog('newProject') },
          { label: 'Abrir projeto (.dsproj)…  Ctrl+O', icon: <FolderOpen size={14} />, onClick: openProject },
          { label: isDesktop ? 'Salvar  Ctrl+S' : 'Salvar em arquivo (.dsproj)  Ctrl+S', icon: <Save size={14} />, onClick: () => saveProject() },
          ...(isDesktop ? [{ label: 'Salvar como…  Ctrl+Shift+S', onClick: () => saveProject({ saveAs: true }) }] : []),
          { separator: true },
          { label: 'Abrir projeto de exemplo', icon: <Sparkles size={14} />, onClick: () => st().openDialog('loadSample') },
          { label: 'Exportar para PDF / imprimir', icon: <Printer size={14} />, onClick: () => { st().setView('report'); setTimeout(() => window.print(), 300); } },
        ])}>Arquivo</button>
        {([['home', 'Página Inicial'], ['insert', 'Inserir'], ['modeling', 'Modelagem'], ['view', 'Exibir'], ['help', 'Ajuda']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      <div className="rb-body">
        {tab === 'home' && (
          <>
            <Group label="Área de transferência">
              <B icon={<Undo2 size={20} />} label="Desfazer" disabled={!canUndo} onClick={() => st().undo()} />
              <B icon={<Redo2 size={20} />} label="Refazer" disabled={!canRedo} onClick={() => st().redo()} />
            </Group>
            <Group label="Dados">
              <B icon={<Database size={22} />} label="Obter dados" onClick={() => st().openDialog('getData')} />
              <B icon={<Keyboard size={20} />} label="Inserir dados" onClick={() => st().openDialog('getData', { tab: 'manual' })} />
              <B icon={<Sparkles size={20} />} label="Exemplo" onClick={() => st().openDialog('loadSample')} />
            </Group>
            <Group label="Consultas">
              <B icon={<Wand2 size={20} />} label="Transformar dados" onClick={() => st().setView('transform')} />
              <B icon={<RefreshCw size={20} className={refreshing ? 'spin' : ''} />} label="Atualizar" disabled={refreshing} onClick={() => st().refresh()} />
            </Group>
            <Group label="Inserir">
              <B icon={<BarChart3 size={20} />} label="Novo visual" onClick={(e) => menu(e.currentTarget.getBoundingClientRect(), VISUALS.map((v) => ({ label: v.label, icon: <VisualIcon type={v.type} size={16} />, onClick: () => { st().setView('report'); addVisual(v.type); } })))} />
              <B icon={<Type size={20} />} label="Caixa de texto" onClick={() => { st().setView('report'); addVisual('text'); }} />
              <B icon={<Plus size={20} />} label="Nova página" onClick={() => { st().setView('report'); addPage(); }} />
            </Group>
            <Group label="Cálculos">
              <B icon={<Calculator size={20} />} label="Nova medida" onClick={() => st().openDialog('measure', {})} />
            </Group>
          </>
        )}
        {tab === 'insert' && (
          <>
            <Group label="Páginas"><B icon={<Plus size={20} />} label="Nova página" onClick={() => { st().setView('report'); addPage(); }} /></Group>
            <Group label="Visuais">
              {VISUALS.filter((v) => v.type !== 'text').map((v) => (
                <button key={v.type} className="rb-btn sm" title={v.label} onClick={() => { st().setView('report'); addVisual(v.type); }}><VisualIcon type={v.type} size={20} /></button>
              ))}
            </Group>
            <Group label="Elementos"><B icon={<Type size={20} />} label="Caixa de texto" onClick={() => { st().setView('report'); addVisual('text'); }} /></Group>
          </>
        )}
        {tab === 'modeling' && (
          <>
            <Group label="Relacionamentos">
              <B icon={<Network size={20} />} label="Gerenciar" onClick={() => st().setView('model')} />
              <B icon={<Sparkles size={20} />} label="Detectar" onClick={() => autoDetectRelationships()} />
            </Group>
            <Group label="Cálculos">
              <B icon={<Calculator size={20} />} label="Nova medida" onClick={() => st().openDialog('measure', {})} />
              <B icon={<Sigma size={20} />} label="Nova coluna" title="Adicione uma coluna personalizada no Editor de Consultas" onClick={() => st().setView('transform')} />
              <B icon={<Code2 size={20} />} label="Nova tabela (SQL)" onClick={() => st().openDialog('getData', { tab: 'sql' })} />
            </Group>
            <Group label="Datas">
              <B icon={<CalendarDays size={20} />} label="Tabela de calendário" onClick={() => st().openDialog('getData', { tab: 'calendar' })} />
            </Group>
          </>
        )}
        {tab === 'view' && (
          <>
            <Group label="Temas">
              {THEMES.map((t) => (
                <button key={t.id} className={'theme-swatch' + (project.theme === t.id ? ' on' : '')} title={t.name} onClick={() => st().mutate((p) => { p.theme = t.id; })}>
                  <span style={{ background: t.canvas }}>{t.palette.slice(0, 4).map((c) => <i key={c} style={{ background: c }} />)}</span>
                  <em>{t.name}</em>
                </button>
              ))}
            </Group>
            <Group label="Exibições">
              <B icon={<BarChart3 size={20} />} label="Relatório" onClick={() => st().setView('report')} />
              <B icon={<Table2 size={20} />} label="Dados" onClick={() => st().setView('data')} />
              <B icon={<Network size={20} />} label="Modelo" onClick={() => st().setView('model')} />
              <B icon={<Code2 size={20} />} label="SQL" onClick={() => st().setView('sql')} />
            </Group>
            <Group label="Interação">
              <B icon={<Filter size={20} />} label="Limpar filtros cruzados" onClick={() => useStore.setState({ crossFilters: {} })} />
              <B icon={<Palette size={20} />} label="Fundo da página" onClick={() => {
                const input = document.createElement('input');
                input.type = 'color';
                input.onchange = () => st().mutate((p) => { const pg = p.pages.find((x) => x.id === st().activePageId); if (pg) pg.background = input.value; });
                input.click();
              }} />
            </Group>
            <Group label="Exportar"><B icon={<Printer size={20} />} label="PDF / Imprimir" onClick={() => { st().setView('report'); setTimeout(() => window.print(), 300); }} /></Group>
          </>
        )}
        {tab === 'help' && (
          <>
            <Group label="Aprender">
              <B icon={<HelpCircle size={20} />} label="Guia rápido" onClick={() => st().openDialog('help')} />
              <B icon={<Sparkles size={20} />} label="Projeto de exemplo" onClick={() => st().openDialog('loadSample')} />
            </Group>
            <Group label="Comunidade">
              <B icon={<Github size={20} />} label="Código-fonte" onClick={() => window.open('https://github.com/LorranBRS/data-system', '_blank', 'noopener')} />
              <B icon={<ClipboardPaste size={20} />} label="Sobre" onClick={() => st().toast('Data System v0.1 · BI open source no navegador · DuckDB + ECharts + React', 'info')} />
            </Group>
          </>
        )}
      </div>
      <input ref={fileInput} type="file" accept=".dsproj,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = ''; }} />
    </header>
  );
}
