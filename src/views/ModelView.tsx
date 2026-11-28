import { useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, LayoutGrid, Network, Plus, Sparkles, Trash2, ArrowLeftRight } from 'lucide-react';
import type { Relationship } from '../types';
import { uid, useStore } from '../store/store';
import { query } from '../engine/duckdb';
import { col, qi } from '../engine/sql';
import { columnIcon } from '../report/FieldsPane';
import { Field, Toggle } from '../ui/primitives';

const CARD_W = 230;
const ROW_H = 22;
const HEAD_H = 32;
const MAX_ROWS = 14;
const REL_MIME = 'application/x-ds-col';

const cardHeight = (n: number) => HEAD_H + Math.min(n, MAX_ROWS) * ROW_H + 10;

/** Verifica se uma coluna é única (lado "um") */
async function isUnique(table: string, column: string) {
  const r = await query(`SELECT count(*) AS n, count(DISTINCT ${col(table, column)}) AS d FROM ${qi(table)}`);
  return Number(r.rows[0].n) === Number(r.rows[0].d);
}

export async function createRelationship(a: { table: string; column: string }, b: { table: string; column: string }) {
  const st = useStore.getState();
  if (a.table === b.table) { st.toast('Escolha colunas de tabelas diferentes', 'error'); return; }
  const [ua, ub] = await Promise.all([isUnique(a.table, a.column), isUnique(b.table, b.column)]);
  let from = a, to = b;
  if (ua && !ub) { from = b; to = a; }
  if (!ua && !ub) st.toast('Nenhuma das colunas tem valores únicos: relacionamento muitos-para-muitos pode gerar resultados inesperados.', 'error');
  const exists = st.project.relationships.some((r) => r.fromTable === from.table && r.fromColumn === from.column && r.toTable === to.table && r.toColumn === to.column);
  if (exists) { st.toast('Esse relacionamento já existe'); return; }
  // já existe caminho ativo entre as tabelas? então o novo fica inativo (como no Power BI)
  const activeBetween = st.project.relationships.some((r) => r.active && ((r.fromTable === from.table && r.toTable === to.table) || (r.fromTable === to.table && r.toTable === from.table)));
  st.mutate((p) => {
    p.relationships.push({ id: uid('r'), fromTable: from.table, fromColumn: from.column, toTable: to.table, toColumn: to.column, active: !activeBetween });
  });
  st.toast(`Relacionamento criado: ${from.table}[${from.column}] (*) → ${to.table}[${to.column}] (1)`, 'success');
}

export async function autoDetectRelationships() {
  const st = useStore.getState();
  const tables = st.project.queries.filter((q) => q.load && st.schemas[q.name]).map((q) => q.name);
  let created = 0;
  for (const a of tables) {
    for (const b of tables) {
      if (a >= b) continue;
      for (const ca of st.schemas[a]) {
        const cb = st.schemas[b].find((x) => x.name.toLowerCase() === ca.name.toLowerCase());
        if (!cb) continue;
        const rels = useStore.getState().project.relationships;
        if (rels.some((r) => (r.fromTable === a && r.toTable === b) || (r.fromTable === b && r.toTable === a))) continue;
        const [ua, ub] = await Promise.all([isUnique(a, ca.name), isUnique(b, cb.name)]);
        if (ua === ub) continue; // precisa ser 1:N
        const [from, to] = ua ? [{ t: b, c: cb.name }, { t: a, c: ca.name }] : [{ t: a, c: ca.name }, { t: b, c: cb.name }];
        st.mutate((p) => { p.relationships.push({ id: uid('r'), fromTable: from.t, fromColumn: from.c, toTable: to.t, toColumn: to.c, active: true }); });
        created++;
      }
    }
  }
  st.toast(created ? `${created} relacionamento(s) detectado(s)` : 'Nenhum relacionamento novo encontrado', created ? 'success' : 'info');
}

export function ModelView() {
  const project = useStore((s) => s.project);
  const schemas = useStore((s) => s.schemas);
  const st = useStore.getState;
  const tables = project.queries.filter((q) => q.load && schemas[q.name]).map((q) => q.name);
  const [selRel, setSelRel] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ table: string; dx: number; dy: number; x: number; y: number } | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);

  const positions = useMemo(() => {
    const pos: Record<string, { x: number; y: number }> = {};
    tables.forEach((t, i) => {
      pos[t] = project.modelLayout[t] ?? { x: 40 + (i % 4) * (CARD_W + 90), y: 40 + Math.floor(i / 4) * 360 };
    });
    if (drag) pos[drag.table] = { x: drag.x, y: drag.y };
    return pos;
  }, [tables.join('|'), project.modelLayout, drag]);

  useEffect(() => {
    if (!drag) return;
    const move = (e: MouseEvent) => {
      const r = areaRef.current!.getBoundingClientRect();
      setDrag((d) => d && { ...d, x: Math.max(0, e.clientX - r.left + areaRef.current!.scrollLeft - d.dx), y: Math.max(0, e.clientY - r.top + areaRef.current!.scrollTop - d.dy) });
    };
    const up = () => {
      setDrag((d) => {
        if (d) st().mutate((p) => { p.modelLayout[d.table] = { x: Math.round(d.x), y: Math.round(d.y) }; });
        return null;
      });
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  }, [!!drag]);

  const arrange = () => {
    // fatos (lado muitos) no centro, dimensões ao redor
    const facts = tables.filter((t) => project.relationships.some((r) => r.fromTable === t));
    const dims = tables.filter((t) => !facts.includes(t));
    st().mutate((p) => {
      facts.forEach((t, i) => { p.modelLayout[t] = { x: 420 + i * (CARD_W + 80), y: 300 }; });
      dims.forEach((t, i) => {
        const angle = (i / Math.max(1, dims.length)) * Math.PI * 2 - Math.PI / 2;
        p.modelLayout[t] = { x: Math.round(420 + Math.cos(angle) * 380), y: Math.round(300 + Math.sin(angle) * 260) };
      });
    });
  };

  const rel = project.relationships.find((r) => r.id === selRel);
  const width = Math.max(1200, ...Object.values(positions).map((p) => p.x + CARD_W + 60));
  const height = Math.max(800, ...tables.map((t) => positions[t].y + cardHeight(schemas[t].length) + 60));

  if (!tables.length) {
    return <div className="empty-view"><Network size={44} strokeWidth={1.2} /><h2>Exibição de modelo</h2><p>Carregue tabelas para criar relacionamentos entre elas.</p><button className="btn primary" onClick={() => st().openDialog('getData')}>Obter dados</button></div>;
  }

  return (
    <div className="model-view">
      <div className="data-toolbar">
        <button className="btn sm" onClick={() => st().openDialog('relationship', {})}><Plus size={14} /> Novo relacionamento</button>
        <button className="btn sm" onClick={autoDetectRelationships}><Sparkles size={14} /> Detectar automaticamente</button>
        <button className="btn sm" onClick={arrange}><LayoutGrid size={14} /> Organizar</button>
        <button className="btn sm" onClick={() => st().openDialog('measure', {})}><Calculator size={14} /> Nova medida</button>
        <span className="muted small">Arraste uma coluna sobre a coluna correspondente de outra tabela para criar um relacionamento.</span>
      </div>
      <div className="model-body">
        <div className="model-area" ref={areaRef} onMouseDown={(e) => { if (e.target === e.currentTarget) setSelRel(null); }}>
          <svg className="model-lines" width={width} height={height}>
            {project.relationships.map((r) => {
              const a = positions[r.fromTable], b = positions[r.toTable];
              if (!a || !b) return null;
              const ha = cardHeight(schemas[r.fromTable]?.length ?? 0), hb = cardHeight(schemas[r.toTable]?.length ?? 0);
              const ca = { x: a.x + CARD_W / 2, y: a.y + ha / 2 }, cb = { x: b.x + CARD_W / 2, y: b.y + hb / 2 };
              const pa = clip(ca, cb, CARD_W / 2, ha / 2), pb = clip(cb, ca, CARD_W / 2, hb / 2);
              const sel = r.id === selRel;
              const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
              return (
                <g key={r.id} className={'rel' + (sel ? ' sel' : '') + (r.active ? '' : ' inactive')} onClick={() => setSelRel(r.id)}>
                  <line x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="rel-hit" />
                  <line x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="rel-line" />
                  <text x={pa.x + (pb.x - pa.x) * 0.08} y={pa.y + (pb.y - pa.y) * 0.08 - 6} className="rel-card">*</text>
                  <text x={pb.x + (pa.x - pb.x) * 0.08} y={pb.y + (pa.y - pb.y) * 0.08 - 6} className="rel-card">1</text>
                  <circle cx={mid.x} cy={mid.y} r={9} className="rel-mid" />
                  <path d={arrowPath(mid, pa, pb)} className="rel-arrow" />
                </g>
              );
            })}
          </svg>
          {tables.map((t) => (
            <ModelCard key={t} table={t} pos={positions[t]} onStartDrag={(e) => {
              const r = areaRef.current!.getBoundingClientRect();
              setDrag({ table: t, dx: e.clientX - r.left + areaRef.current!.scrollLeft - positions[t].x, dy: e.clientY - r.top + areaRef.current!.scrollTop - positions[t].y, x: positions[t].x, y: positions[t].y });
            }} highlight={rel ? [rel.fromTable === t ? rel.fromColumn : '', rel.toTable === t ? rel.toColumn : ''] : []} />
          ))}
          <div style={{ width, height }} />
        </div>
        <div className="model-side">
          <div className="pq-side-title">{rel ? 'Relacionamento' : 'Relacionamentos'}</div>
          {rel ? <RelationshipEditor rel={rel} onDeleted={() => setSelRel(null)} /> : (
            <div className="rel-list">
              {!project.relationships.length && <div className="muted pad-sm">Nenhum relacionamento. Use “Detectar automaticamente”.</div>}
              {project.relationships.map((r) => (
                <div key={r.id} className={'rel-item' + (r.active ? '' : ' inactive')} onClick={() => setSelRel(r.id)}>
                  <div>{r.fromTable}[{r.fromColumn}]</div>
                  <div className="muted small">* → 1 &nbsp;{r.toTable}[{r.toColumn}]{r.active ? '' : ' (inativo)'}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ModelCard({ table, pos, onStartDrag, highlight }: { table: string; pos: { x: number; y: number }; onStartDrag: (e: React.MouseEvent) => void; highlight: string[] }) {
  const cols = useStore((s) => s.schemas[table]) ?? [];
  const measures = useStore((s) => s.project.measures).filter((m) => m.table === table);
  const [over, setOver] = useState<string | null>(null);
  return (
    <div className="model-card" style={{ left: pos.x, top: pos.y, width: CARD_W }}>
      <div className="model-card-head" onMouseDown={(e) => { e.preventDefault(); onStartDrag(e); }}>{table}</div>
      <div className="model-card-body" style={{ maxHeight: MAX_ROWS * ROW_H }}>
        {measures.map((m) => <div key={m.id} className="model-col measure"><Calculator size={12} /> {m.name}</div>)}
        {cols.map((c) => (
          <div
            key={c.name}
            className={'model-col' + (highlight.includes(c.name) ? ' hl' : '') + (over === c.name ? ' over' : '')}
            draggable
            onDragStart={(e) => { e.dataTransfer.setData(REL_MIME, JSON.stringify({ table, column: c.name })); e.dataTransfer.effectAllowed = 'link'; }}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(REL_MIME)) { e.preventDefault(); setOver(c.name); } }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault(); setOver(null);
              const src = JSON.parse(e.dataTransfer.getData(REL_MIME) || 'null');
              if (src) createRelationship(src, { table, column: c.name });
            }}
          >
            {columnIcon(c.type, c.name)} <span>{c.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RelationshipEditor({ rel, onDeleted }: { rel: Relationship; onDeleted: () => void }) {
  const schemas = useStore((s) => s.schemas);
  const tables = useStore((s) => s.project.queries).filter((q) => q.load && schemas[q.name]).map((q) => q.name);
  const st = useStore.getState;
  const set = (patch: Partial<Relationship>) => st().mutate((p) => { const r = p.relationships.find((x) => x.id === rel.id); if (r) Object.assign(r, patch); });
  return (
    <div className="pad-sm form">
      <Field label="Tabela (lado muitos *)">
        <select value={rel.fromTable} onChange={(e) => set({ fromTable: e.target.value, fromColumn: schemas[e.target.value][0].name })}>{tables.map((t) => <option key={t}>{t}</option>)}</select>
      </Field>
      <Field label="Coluna"><select value={rel.fromColumn} onChange={(e) => set({ fromColumn: e.target.value })}>{schemas[rel.fromTable]?.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
      <Field label="Tabela (lado um 1)">
        <select value={rel.toTable} onChange={(e) => set({ toTable: e.target.value, toColumn: schemas[e.target.value][0].name })}>{tables.map((t) => <option key={t}>{t}</option>)}</select>
      </Field>
      <Field label="Coluna"><select value={rel.toColumn} onChange={(e) => set({ toColumn: e.target.value })}>{schemas[rel.toTable]?.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
      <Toggle label="Relacionamento ativo" checked={rel.active} onChange={(v) => set({ active: v })} />
      <div className="row gap">
        <button className="btn sm" onClick={() => set({ fromTable: rel.toTable, fromColumn: rel.toColumn, toTable: rel.fromTable, toColumn: rel.fromColumn })}><ArrowLeftRight size={13} /> Inverter</button>
        <button className="btn sm danger" onClick={() => { st().mutate((p) => { p.relationships = p.relationships.filter((x) => x.id !== rel.id); }); onDeleted(); }}><Trash2 size={13} /> Excluir</button>
      </div>
      <div className="hint-box">A direção de filtro é do lado <b>1</b> para o lado <b>*</b>: filtrar {rel.toTable} filtra {rel.fromTable}.</div>
    </div>
  );
}

function clip(c: { x: number; y: number }, to: { x: number; y: number }, hw: number, hh: number) {
  const dx = to.x - c.x, dy = to.y - c.y;
  if (!dx && !dy) return c;
  const s = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
  return { x: c.x + dx * Math.min(1, s), y: c.y + dy * Math.min(1, s) };
}

function arrowPath(mid: { x: number; y: number }, from: { x: number; y: number }, to: { x: number; y: number }) {
  // seta apontando do lado 1 (to) para o lado * (from) = direção do filtro
  const ang = Math.atan2(from.y - to.y, from.x - to.x);
  const s = 5;
  const p = (a: number, r: number) => `${mid.x + Math.cos(a) * r},${mid.y + Math.sin(a) * r}`;
  return `M${p(ang + Math.PI * 0.75, s)} L${p(ang, s)} L${p(ang - Math.PI * 0.75, s)}`;
}
