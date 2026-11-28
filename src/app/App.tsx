import { useEffect } from 'react';
import { BarChart3, Code2, Network, Table2, Wand2 } from 'lucide-react';
import { useStore, type View } from '../store/store';
import { Ribbon } from './Ribbon';
import { ReportView } from '../report/ReportView';
import { TransformView } from '../transform/TransformView';
import { DataView } from '../views/DataView';
import { ModelView } from '../views/ModelView';
import { SqlView } from '../views/SqlView';
import { Dialogs } from '../dialogs/Dialogs';
import { MenuProvider } from '../ui/primitives';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { deleteVisual, duplicateVisual } from '../store/actions';
import { saveProject } from '../store/projectFile';
import { fileName, setWindowTitle } from '../platform/desktop';

const NAV: { id: View; label: string; icon: React.ReactNode }[] = [
  { id: 'report', label: 'Relatório', icon: <BarChart3 size={20} /> },
  { id: 'data', label: 'Dados', icon: <Table2 size={20} /> },
  { id: 'model', label: 'Modelo', icon: <Network size={20} /> },
  { id: 'transform', label: 'Transformar', icon: <Wand2 size={20} /> },
  { id: 'sql', label: 'SQL', icon: <Code2 size={20} /> },
];

export function App() {
  const view = useStore((s) => s.view);
  const loaded = useStore((s) => s.loaded);
  const engineError = useStore((s) => s.engineError);
  const toasts = useStore((s) => s.toasts);

  const projectName = useStore((s) => s.project.name);
  const projectPath = useStore((s) => s.projectPath);

  useEffect(() => { useStore.getState().init(); }, []);
  useEffect(() => {
    setWindowTitle(`${projectName}${projectPath ? ` (${fileName(projectPath)})` : ''} · Data System`);
  }, [projectName, projectPath]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      const st = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject({ saveAs: e.shiftKey }); return; }
      if (mod && e.key.toLowerCase() === 'o' && !typing) { e.preventDefault(); window.dispatchEvent(new Event('ds:open-project')); return; }
      if (typing || st.dialog) return;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); st.undo(); }
      else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); st.redo(); }
      else if (st.view === 'report' && st.selectedVisualId && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); deleteVisual(st.selectedVisualId); }
      else if (st.view === 'report' && st.selectedVisualId && mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateVisual(st.selectedVisualId); }
      else if (e.key === 'Escape') { st.setFocusVisual(null); st.selectVisual(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (engineError) {
    return (
      <div className="boot">
        <h2>Não foi possível iniciar o motor de dados</h2>
        <p>O DuckDB (WebAssembly) não carregou neste navegador. Use uma versão recente do Chrome, Edge ou Firefox.</p>
        <pre>{engineError}</pre>
      </div>
    );
  }
  if (!loaded) {
    return (
      <div className="boot">
        <div className="boot-logo"><span /><span /><span /></div>
        <h2>Data System</h2>
        <p className="muted">Iniciando o motor analítico…</p>
      </div>
    );
  }

  return (
    <MenuProvider>
      <div className="app">
        <Ribbon />
        <div className="workspace">
          <nav className="left-nav">
            {NAV.map((n) => (
              <button key={n.id} className={view === n.id ? 'on' : ''} title={n.label} onClick={() => useStore.getState().setView(n.id)}>
                {n.icon}<span>{n.label}</span>
              </button>
            ))}
          </nav>
          <main className="main">
            <ErrorBoundary resetKey={view} label={NAV.find((n) => n.id === view)?.label}>
              {view === 'report' && <ReportView />}
              {view === 'data' && <DataView />}
              {view === 'model' && <ModelView />}
              {view === 'transform' && <TransformView />}
              {view === 'sql' && <SqlView />}
            </ErrorBoundary>
          </main>
        </div>
        <Dialogs />
        <div className="toasts">
          {toasts.map((t) => <div key={t.id} className={'toast ' + t.kind}>{t.text}</div>)}
        </div>
      </div>
    </MenuProvider>
  );
}
