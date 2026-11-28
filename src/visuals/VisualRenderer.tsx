import { useState } from 'react';
import type { Page, Visual } from '../types';
import { useStore } from '../store/store';
import { ChartVisual } from './ChartVisual';
import { CardVisual, KpiVisual } from './CardVisual';
import { TableVisual } from './TableVisual';
import { MatrixVisual } from './MatrixVisual';
import { SlicerVisual } from './SlicerVisual';

export function VisualRenderer({ visual, page }: { visual: Visual; page: Page }) {
  switch (visual.type) {
    case 'card': case 'multiCard': return <CardVisual visual={visual} page={page} />;
    case 'kpi': return <KpiVisual visual={visual} page={page} />;
    case 'table': return <TableVisual visual={visual} page={page} />;
    case 'matrix': return <MatrixVisual visual={visual} page={page} />;
    case 'slicer': return <SlicerVisual visual={visual} page={page} />;
    case 'text': return <TextVisual visual={visual} page={page} />;
    default: return <ChartVisual visual={visual} page={page} />;
  }
}

function renderInline(text: string) {
  // **negrito**, *itálico*
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((p, i) =>
    p.startsWith('**') && p.endsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> :
    p.startsWith('*') && p.endsWith('*') && p.length > 2 ? <i key={i}>{p.slice(1, -1)}</i> : p);
}

function TextVisual({ visual, page }: { visual: Visual; page: Page }) {
  const [editing, setEditing] = useState(false);
  const text = visual.format.text ?? '';
  if (editing) {
    return (
      <textarea
        className="text-edit"
        autoFocus
        defaultValue={text}
        onBlur={(e) => {
          const value = e.target.value;
          useStore.getState().mutate((p) => {
            const v = p.pages.find((x) => x.id === page.id)?.visuals.find((x) => x.id === visual.id);
            if (v) v.format.text = value;
          });
          setEditing(false);
        }}
      />
    );
  }
  return (
    <div className="text-visual" style={{ fontSize: visual.format.fontSize ?? 14, color: visual.format.color }} onDoubleClick={() => setEditing(true)}>
      {text ? text.split('\n').map((line, i) => {
        if (line.startsWith('## ')) return <h3 key={i}>{renderInline(line.slice(3))}</h3>;
        if (line.startsWith('# ')) return <h2 key={i}>{renderInline(line.slice(2))}</h2>;
        if (line.startsWith('- ')) return <li key={i}>{renderInline(line.slice(2))}</li>;
        return <p key={i}>{line ? renderInline(line) : ' '}</p>;
      }) : <span className="muted">Clique duas vezes para editar o texto</span>}
    </div>
  );
}
