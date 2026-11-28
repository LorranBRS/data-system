import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormatKind, Measure } from '../types';
import { uid, useStore } from '../store/store';
import { Field, Modal } from '../ui/primitives';
import { compileMeasure, DAX_FUNCTIONS } from '../engine/dax';
import { buildQuery, daxContext } from '../engine/queryBuilder';
import { useModel } from '../visuals/useVisualData';
import { query } from '../engine/duckdb';
import { cleanError } from '../engine/pipeline';
import { formatValue } from '../lib/format';

const TEMPLATES: { label: string; expr: (t: string, c: string) => string }[] = [
  { label: 'Soma', expr: (t, c) => `SUM(${t}[${c}])` },
  { label: 'Média', expr: (t, c) => `AVERAGE(${t}[${c}])` },
  { label: 'Contagem distinta', expr: (t, c) => `DISTINCTCOUNT(${t}[${c}])` },
  { label: 'Contar linhas', expr: (t) => `COUNTROWS(${t})` },
  { label: 'Filtrado (CALCULATE)', expr: (t, c) => `CALCULATE(SUM(${t}[${c}]), ${t}[Coluna] = "Valor")` },
  { label: 'Divisão segura', expr: () => `DIVIDE([Medida A], [Medida B])` },
  { label: 'Condicional', expr: () => `IF([Medida] > 1000, "Alto", "Baixo")` },
];

const ref = (t: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(t) ? t : `'${t}'`);

export function MeasureDialog({ payload, onClose }: { payload: { id?: string; table?: string; column?: string }; onClose: () => void }) {
  const project = useStore((s) => s.project);
  const schemas = useStore((s) => s.schemas);
  const model = useModel();
  const existing = payload.id ? project.measures.find((m) => m.id === payload.id) : undefined;
  const tables = project.queries.filter((q) => q.load && schemas[q.name]).map((q) => q.name);
  const defTable = existing?.table ?? payload.table ?? tables[0] ?? '';
  const [name, setName] = useState(existing?.name ?? (payload.column ? `Total ${payload.column}` : 'Nova medida'));
  const [table, setTable] = useState(defTable);
  const [expr, setExpr] = useState(existing?.expression ?? (payload.column ? `SUM(${ref(defTable)}[${payload.column}])` : ''));
  const [format, setFormat] = useState<FormatKind>(existing?.format ?? 'auto');
  const [decimals, setDecimals] = useState(existing?.decimals ?? 2);
  const [preview, setPreview] = useState<{ value?: any; error?: string } | null>(null);
  const [fieldQ, setFieldQ] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const newId = useMemo(() => uid('m'), []);
  const id = existing?.id ?? newId;

  const compiled = useMemo(() => {
    if (!expr.trim()) return { error: '' };
    try {
      const others = project.measures.filter((m) => m.id !== id);
      const ctx = { ...daxContext(model), measures: [...others, { id, name, table, expression: expr, format, decimals }] };
      return { sql: compileMeasure({ id, name, expression: expr }, ctx).sql };
    } catch (e: any) { return { error: e.message }; }
  }, [expr, name, project.measures, model]);

  // prévia do valor total
  useEffect(() => {
    if (!('sql' in compiled)) { setPreview(compiled.error ? { error: compiled.error } : null); return; }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const others = project.measures.filter((m) => m.id !== id);
        const temp: Measure = { id, name, table, expression: expr, format, decimals };
        const q = buildQuery({ ...model, measures: [...others, temp] }, { dims: [], values: [{ kind: 'measure', id }], filters: [] });
        const r = await query(q.sql);
        if (alive) setPreview({ value: r.rows[0]?.v0 });
      } catch (e) { if (alive) setPreview({ error: cleanError(e) }); }
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [compiled, format, decimals]);

  const nameTaken = project.measures.some((m) => m.id !== id && m.name.toLowerCase() === name.trim().toLowerCase());
  const insert = (text: string) => {
    const el = ta.current;
    if (!el) { setExpr(expr + text); return; }
    const s = el.selectionStart, e = el.selectionEnd;
    setExpr(expr.slice(0, s) + text + expr.slice(e));
    setTimeout(() => { el.focus(); el.selectionStart = el.selectionEnd = s + text.length; }, 0);
  };

  const save = () => {
    const st = useStore.getState();
    st.mutate((p) => {
      const m: Measure = { id, name: name.trim(), table, expression: expr, format, decimals };
      const i = p.measures.findIndex((x) => x.id === id);
      if (i >= 0) p.measures[i] = m; else p.measures.push(m);
    });
    st.toast(existing ? 'Medida atualizada' : 'Medida criada', 'success');
    onClose();
  };

  return (
    <Modal title={existing ? 'Editar medida' : 'Nova medida'} onClose={onClose} width={900} footer={<>
      <span className="grow muted small">Linguagem: DAX (subconjunto). Funções suportadas listadas abaixo.</span>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn primary" disabled={!name.trim() || nameTaken || !('sql' in compiled)} onClick={save}>Salvar</button>
    </>}>
      <div className="measure-dialog">
        <div className="form">
          <div className="row gap">
            <Field label="Nome"><input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Tabela inicial"><select value={table} onChange={(e) => setTable(e.target.value)}>{tables.map((t) => <option key={t}>{t}</option>)}</select></Field>
          </div>
          {nameTaken && <div className="error-text">Já existe uma medida com esse nome.</div>}
          <Field label={<>Fórmula <span className="muted">{name} =</span></>}>
            <textarea ref={ta} rows={6} className="mono dax-editor" spellCheck={false} value={expr} placeholder="SUM(Tabela[Coluna])" onChange={(e) => setExpr(e.target.value)} />
          </Field>
          <div className={'measure-preview' + (preview?.error ? ' error' : '')}>
            {preview?.error ? <>⚠ {preview.error}</> : preview ? <>Valor total: <b>{formatValue(preview.value, format, decimals)}</b></> : <span className="muted">Digite uma fórmula…</span>}
          </div>
          <div className="row gap">
            <Field label="Formato">
              <select value={format} onChange={(e) => setFormat(e.target.value as FormatKind)}>
                <option value="auto">Automático</option><option value="number">Número decimal</option><option value="integer">Número inteiro</option><option value="currency">Moeda (R$)</option><option value="percent">Porcentagem</option>
              </select>
            </Field>
            <Field label="Casas decimais"><input type="number" min={0} max={6} value={decimals} onChange={(e) => setDecimals(Number(e.target.value))} /></Field>
          </div>
          <div className="field-label">Modelos rápidos</div>
          <div className="chips">
            {TEMPLATES.map((t) => {
              const firstNum = schemas[table]?.find((c) => /INT|DOUBLE|DECIMAL/.test(c.type))?.name ?? 'Coluna';
              return <button key={t.label} className="chip" onClick={() => setExpr(t.expr(ref(table), payload.column ?? firstNum))}>{t.label}</button>;
            })}
          </div>
          <div className="field-label">Funções</div>
          <div className="chips small">{DAX_FUNCTIONS.map((f) => <button key={f} className="chip" onClick={() => insert(f + '(')}>{f}</button>)}</div>
        </div>
        <div className="measure-fields">
          <div className="field-label">Campos (clique para inserir)</div>
          <input placeholder="Pesquisar" value={fieldQ} onChange={(e) => setFieldQ(e.target.value)} />
          <div className="measure-field-list">
            {project.measures.filter((m) => m.id !== id && (!fieldQ || m.name.toLowerCase().includes(fieldQ.toLowerCase()))).map((m) => (
              <div key={m.id} className="mf-item measure" onClick={() => insert(`[${m.name}]`)}>[{m.name}]</div>
            ))}
            {tables.map((t) => (
              <div key={t}>
                <div className="mf-table" onClick={() => insert(ref(t))}>{t}</div>
                {schemas[t].filter((c) => !fieldQ || c.name.toLowerCase().includes(fieldQ.toLowerCase())).map((c) => (
                  <div key={c.name} className="mf-item" onClick={() => insert(`${ref(t)}[${c.name}]`)}>{c.name}</div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
