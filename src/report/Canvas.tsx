import { useLayoutEffect, useRef, useState } from 'react';
import GridLayout, { type Layout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import type { Page } from '../types';
import { useStore } from '../store/store';
import { addFieldSmart, type DragField } from '../store/actions';
import { themeById } from '../lib/themes';
import { VisualContainer } from './VisualContainer';
import { BarChart3, FileUp, Sparkles } from 'lucide-react';

export const DRAG_MIME = 'application/x-ds-field';

export function Canvas({ page }: { page: Page }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const themeId = useStore((s) => s.project.theme);
  const focusId = useStore((s) => s.focusVisualId);
  const hasData = useStore((s) => s.project.queries.length > 0);
  const theme = themeById(themeId);

  useLayoutEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    setWidth(Math.max(400, el.clientWidth));
    const ro = new ResizeObserver(() => setWidth(Math.max(400, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const focusVisual = focusId ? page.visuals.find((v) => v.id === focusId) : null;

  const onLayout = (layout: Layout[]) => {
    const st = useStore.getState();
    const changed = layout.some((l) => {
      const v = page.visuals.find((x) => x.id === l.i);
      return v && (v.layout.x !== l.x || v.layout.y !== l.y || v.layout.w !== l.w || v.layout.h !== l.h);
    });
    if (!changed) return;
    st.mutate((p) => {
      const pg = p.pages.find((x) => x.id === page.id);
      if (!pg) return;
      for (const l of layout) {
        const v = pg.visuals.find((x) => x.id === l.i);
        if (v) v.layout = { x: l.x, y: l.y, w: l.w, h: l.h };
      }
    });
  };

  return (
    <div
      className="canvas-scroll"
      ref={ref}
      style={{ background: theme.canvas }}
      onMouseDown={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('react-grid-layout')) { useStore.getState().selectVisual(null); } }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) e.preventDefault(); }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData(DRAG_MIME);
        if (!raw) return;
        e.preventDefault();
        useStore.getState().selectVisual(null);
        addFieldSmart(JSON.parse(raw) as DragField);
      }}
    >
      <div className="canvas" style={{ background: page.background ?? 'transparent' }}>
        {focusVisual ? (
          <div className="focus-wrap"><VisualContainer visual={focusVisual} page={page} focus /></div>
        ) : width > 0 && (
          <GridLayout
            className="layout"
            width={width}
            cols={24}
            rowHeight={20}
            margin={[10, 10]}
            containerPadding={[12, 30]}
            compactType={null}
            preventCollision={false}
            layout={page.visuals.map((v) => ({ i: v.id, ...v.layout, minW: 2, minH: 2 }))}
            onDragStop={onLayout}
            onResizeStop={onLayout}
            draggableHandle=".visual-drag"
            draggableCancel="button,input,textarea,select"
            resizeHandles={['se', 'e', 's']}
          >
            {page.visuals.map((v) => (
              <div key={v.id}><VisualContainer visual={v} page={page} /></div>
            ))}
          </GridLayout>
        )}
        {!page.visuals.length && !focusVisual && <EmptyCanvas hasData={hasData} />}
      </div>
    </div>
  );
}

function EmptyCanvas({ hasData }: { hasData: boolean }) {
  const st = useStore.getState;
  return (
    <div className="empty-canvas">
      <BarChart3 size={44} strokeWidth={1.2} />
      {hasData ? (
        <>
          <h2>Crie visuais com seus dados</h2>
          <p>Escolha um visual no painel <b>Visualizações</b> e arraste campos do painel <b>Dados</b>, ou clique em um campo para criá-lo automaticamente.</p>
        </>
      ) : (
        <>
          <h2>Adicione dados ao seu relatório</h2>
          <p>Depois de carregados, seus dados aparecerão no painel <b>Dados</b>.</p>
          <div className="empty-actions">
            <button className="btn primary" onClick={() => st().openDialog('getData')}><FileUp size={16} /> Importar dados</button>
            <button className="btn" onClick={() => st().openDialog('loadSample')}><Sparkles size={16} /> Usar dados de exemplo</button>
          </div>
        </>
      )}
    </div>
  );
}
