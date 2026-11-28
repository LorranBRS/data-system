import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { AggFn, ColumnInfo, ColumnType, FilterOp, Step, StepKind } from '../types';
import { Field, Modal } from '../ui/primitives';
import { AGG_LABELS, OP_LABELS, STEP_LABELS, needsValue, newStepId } from '../engine/steps';
import { useStore } from '../store/store';

const TYPES: { v: ColumnType; l: string }[] = [
  { v: 'VARCHAR', l: 'Texto' }, { v: 'BIGINT', l: 'Número inteiro' }, { v: 'DOUBLE', l: 'Número decimal' },
  { v: 'DATE', l: 'Data' }, { v: 'TIMESTAMP', l: 'Data/hora' }, { v: 'BOOLEAN', l: 'Verdadeiro/Falso' },
];

export function defaultStep(kind: StepKind, columns: ColumnInfo[], column?: string): Step {
  const c = column ?? columns[0]?.name ?? '';
  const id = newStepId();
  switch (kind) {
    case 'removeColumns': return { id, kind, columns: column ? [column] : [] };
    case 'keepColumns': return { id, kind, columns: columns.map((x) => x.name) };
    case 'renameColumn': return { id, kind, from: c, to: c };
    case 'changeType': return { id, kind, column: c, to: 'VARCHAR' };
    case 'filterRows': return { id, kind, column: c, op: '=', value: '' };
    case 'sort': return { id, kind, column: c, dir: 'asc' };
    case 'removeDuplicates': return { id, kind, columns: column ? [column] : [] };
    case 'replaceValues': return { id, kind, column: c, find: '', replace: '' };
    case 'textTransform': return { id, kind, column: c, fn: 'trim' };
    case 'fillNull': return { id, kind, column: c, value: '0' };
    case 'addColumn': return { id, kind, name: 'Personalizar', expression: '' };
    case 'conditionalColumn': return { id, kind, name: 'Condicional', rules: [{ column: c, op: '=', value: '', result: '' }], elseValue: '' };
    case 'splitColumn': return { id, kind, column: c, delimiter: ',', parts: 2 };
    case 'groupBy': return { id, kind, keys: column ? [column] : [], aggs: [{ name: 'Contagem', fn: 'count', column: '' }] };
    case 'merge': return { id, kind, otherQueryId: '', leftKey: c, rightKey: '', joinType: 'left', columns: [] };
    case 'append': return { id, kind, otherQueryIds: [] };
    case 'unpivot': return { id, kind, columns: column ? [column] : [], attributeName: 'Atributo', valueName: 'Valor' };
    case 'pivot': return { id, kind, column: c, valueColumn: columns[1]?.name ?? c, fn: 'sum' };
    case 'keepTop': return { id, kind, count: 100 };
    case 'addIndex': return { id, kind, name: 'Índice', start: 1 };
    case 'extractDate': return { id, kind, column: c, part: 'year' };
    case 'customSql': return { id, kind, sql: 'SELECT * FROM anterior' };
  }
}

function ColSelect({ columns, value, onChange, allowEmpty }: { columns: ColumnInfo[]; value: string; onChange: (v: string) => void; allowEmpty?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {allowEmpty !== undefined && <option value="">{allowEmpty}</option>}
      {columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
    </select>
  );
}

function ColChecks({ columns, value, onChange }: { columns: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="check-list">
      <label className="slicer-item all"><input type="checkbox" checked={value.length === columns.length} onChange={(e) => onChange(e.target.checked ? [...columns] : [])} /><span>(Selecionar todas)</span></label>
      {columns.map((c) => (
        <label key={c} className="slicer-item">
          <input type="checkbox" checked={value.includes(c)} onChange={(e) => onChange(e.target.checked ? [...value, c] : value.filter((x) => x !== c))} />
          <span>{c}</span>
        </label>
      ))}
    </div>
  );
}

function OpSelect({ value, onChange }: { value: FilterOp; onChange: (v: FilterOp) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as FilterOp)}>
      {(Object.keys(OP_LABELS) as FilterOp[]).map((o) => <option key={o} value={o}>{OP_LABELS[o]}</option>)}
    </select>
  );
}

export function StepDialog({ initial, columns, queryId, onSave, onClose }: { initial: Step; columns: ColumnInfo[]; queryId: string; onSave: (s: Step) => void; onClose: () => void }) {
  const [s, setS] = useState<Step>(initial);
  const queries = useStore((x) => x.project.queries).filter((q) => q.id !== queryId);
  const schemas = useStore((x) => x.schemas);
  const names = columns.map((c) => c.name);
  const set = (patch: Partial<Step>) => setS({ ...s, ...patch } as Step);

  const body = (() => {
    switch (s.kind) {
      case 'removeColumns': case 'keepColumns':
        return <Field label={s.kind === 'removeColumns' ? 'Colunas a remover' : 'Colunas a manter'}><ColChecks columns={names} value={s.columns} onChange={(v) => set({ columns: v })} /></Field>;
      case 'renameColumn':
        return <><Field label="Coluna"><ColSelect columns={columns} value={s.from} onChange={(v) => set({ from: v, to: v })} /></Field><Field label="Novo nome"><input autoFocus value={s.to} onChange={(e) => set({ to: e.target.value })} /></Field></>;
      case 'changeType':
        return <><Field label="Coluna"><ColSelect columns={columns} value={s.column} onChange={(v) => set({ column: v })} /></Field>
          <Field label="Novo tipo" hint="Valores que não puderem ser convertidos viram nulos. Datas em dd/mm/aaaa são reconhecidas."><select value={s.to} onChange={(e) => set({ to: e.target.value as ColumnType })}>{TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select></Field></>;
      case 'filterRows':
        return <><Field label="Coluna"><ColSelect columns={columns} value={s.column} onChange={(v) => set({ column: v })} /></Field>
          <Field label="Manter linhas em que"><OpSelect value={s.op} onChange={(v) => set({ op: v })} /></Field>
          {needsValue(s.op) && <Field label="Valor"><input autoFocus value={s.value} onChange={(e) => set({ value: e.target.value })} /></Field>}</>;
      case 'sort':
        return <><Field label="Coluna"><ColSelect columns={columns} value={s.column} onChange={(v) => set({ column: v })} /></Field>
          <Field label="Ordem"><select value={s.dir} onChange={(e) => set({ dir: e.target.value as any })}><option value="asc">Crescente</option><option value="desc">Decrescente</option></select></Field></>;
      case 'removeDuplicates':
        return <Field label="Considerar as colunas" hint="Nenhuma selecionada = linhas totalmente iguais"><ColChecks columns={names} value={s.columns} onChange={(v) => set({ columns: v })} /></Field>;
      case 'replaceValues':
        return <><Field label="Coluna"><ColSelect columns={columns} value={s.column} onChange={(v) => set({ column: v })} /></Field>
          <Field label="Valor a ser localizado"><input autoFocus value={s.find} onChange={(e) => set({ find: e.target.value })} /></Field>
          <Field label="Substituir por"><input value={s.replace} onChange={(e) => set({ replace: e.target.value })} /></Field></>;
      case 'textTransform':
        return <><Field label="Coluna"><ColSelect columns={columns} value={s.column} onChange={(v) => set({ column: v })} /></Field>
          <Field label="Formato"><select value={s.fn} onChange={(e) => set({ fn: e.target.value as any })}><option value="trim">Aparar (remover espaços)</option><option value="upper">MAIÚSCULAS</option><option value="lower">minúsculas</option><option value="proper">Colocar Cada Palavra Em Maiúscula</option></select></Field></>;
      case 'fillNull':
        return <><Field label="Coluna"><ColSelect columns={columns} value={s.column} onChange={(v) => set({ column: v })} /></Field><Field label="Substituir nulos por"><input value={s.value} onChange={(e) => set({ value: e.target.value })} /></Field></>;
      case 'addColumn':
        return <><Field label="Nome da nova coluna"><input value={s.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Fórmula (SQL)" hint={<>Exemplos: <code>"Receita" - "Custo"</code> · <code>upper("Cidade")</code> · <code>year("Data")</code> · <code>CASE WHEN "Qtd" &gt; 10 THEN 'Alto' ELSE 'Baixo' END</code></>}>
            <textarea autoFocus rows={4} className="mono" value={s.expression} onChange={(e) => set({ expression: e.target.value })} />
          </Field>
          <div className="chips">{names.map((n) => <button key={n} className="chip" onClick={() => set({ expression: s.expression + `"${n}"` })}>{n}</button>)}</div></>;
      case 'conditionalColumn':
        return <><Field label="Nome da nova coluna"><input value={s.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          {s.rules.map((r, i) => (
            <div key={i} className="rule-row">
              <span className="muted">{i === 0 ? 'Se' : 'Senão se'}</span>
              <ColSelect columns={columns} value={r.column} onChange={(v) => set({ rules: s.rules.map((x, j) => (j === i ? { ...x, column: v } : x)) })} />
              <OpSelect value={r.op} onChange={(v) => set({ rules: s.rules.map((x, j) => (j === i ? { ...x, op: v } : x)) })} />
              <input placeholder="valor" value={r.value} onChange={(e) => set({ rules: s.rules.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
              <span className="muted">então</span>
              <input placeholder="resultado" value={r.result} onChange={(e) => set({ rules: s.rules.map((x, j) => (j === i ? { ...x, result: e.target.value } : x)) })} />
              <button className="icon-btn" onClick={() => set({ rules: s.rules.filter((_, j) => j !== i) })}><Trash2 size={13} /></button>
            </div>
          ))}
          <button className="btn sm" onClick={() => set({ rules: [...s.rules, { column: names[0], op: '=', value: '', result: '' }] })}><Plus size={13} /> Adicionar cláusula</button>
          <Field label="Senão"><input value={s.elseValue} onChange={(e) => set({ elseValue: e.target.value })} /></Field></>;
      case 'splitColumn':
        return <><Field label="Coluna"><ColSelect columns={columns} value={s.column} onChange={(v) => set({ column: v })} /></Field>
          <Field label="Delimitador"><input value={s.delimiter} onChange={(e) => set({ delimiter: e.target.value })} /></Field>
          <Field label="Número de colunas"><input type="number" min={2} max={20} value={s.parts} onChange={(e) => set({ parts: Number(e.target.value) })} /></Field></>;
      case 'groupBy':
        return <><Field label="Agrupar por"><ColChecks columns={names} value={s.keys} onChange={(v) => set({ keys: v })} /></Field>
          <div className="field-label">Agregações</div>
          {s.aggs.map((a, i) => (
            <div key={i} className="rule-row">
              <input placeholder="Nome" value={a.name} onChange={(e) => set({ aggs: s.aggs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
              <select value={a.fn} onChange={(e) => set({ aggs: s.aggs.map((x, j) => (j === i ? { ...x, fn: e.target.value as AggFn } : x)) })}>
                {(Object.keys(AGG_LABELS) as AggFn[]).map((f) => <option key={f} value={f}>{AGG_LABELS[f]}</option>)}
              </select>
              <ColSelect columns={columns} value={a.column} allowEmpty={a.fn === 'count' ? '(linhas)' : undefined} onChange={(v) => set({ aggs: s.aggs.map((x, j) => (j === i ? { ...x, column: v } : x)) })} />
              <button className="icon-btn" onClick={() => set({ aggs: s.aggs.filter((_, j) => j !== i) })}><Trash2 size={13} /></button>
            </div>
          ))}
          <button className="btn sm" onClick={() => set({ aggs: [...s.aggs, { name: 'Soma', fn: 'sum', column: names[0] }] })}><Plus size={13} /> Adicionar agregação</button></>;
      case 'merge': {
        const other = queries.find((q) => q.id === s.otherQueryId);
        const otherCols = other ? schemas[other.name] ?? [] : [];
        return <>
          <Field label="Mesclar com a consulta"><select value={s.otherQueryId} onChange={(e) => set({ otherQueryId: e.target.value, rightKey: '', columns: [] })}><option value="">Escolha…</option>{queries.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></Field>
          <div className="row gap">
            <Field label="Coluna desta consulta"><ColSelect columns={columns} value={s.leftKey} onChange={(v) => set({ leftKey: v })} /></Field>
            <Field label="Coluna da outra consulta"><ColSelect columns={otherCols} value={s.rightKey} allowEmpty="Escolha…" onChange={(v) => set({ rightKey: v })} /></Field>
          </div>
          <Field label="Tipo de junção"><select value={s.joinType} onChange={(e) => set({ joinType: e.target.value as any })}>
            <option value="left">Externa esquerda (todas desta, correspondentes da outra)</option>
            <option value="inner">Interna (só correspondentes)</option>
            <option value="right">Externa direita</option>
            <option value="full">Externa completa</option>
            <option value="anti">Anti esquerda (só sem correspondência)</option>
          </select></Field>
          {s.joinType !== 'anti' && otherCols.length > 0 && <Field label="Colunas para expandir"><ColChecks columns={otherCols.map((c) => c.name)} value={s.columns} onChange={(v) => set({ columns: v })} /></Field>}
          {other && !otherCols.length && <div className="muted">Atualize os dados para ver as colunas de {other.name}.</div>}
        </>;
      }
      case 'append':
        return <Field label="Acrescentar as linhas de" hint="As colunas são combinadas pelo nome."><ColChecks columns={queries.map((q) => q.name)} value={queries.filter((q) => s.otherQueryIds.includes(q.id)).map((q) => q.name)} onChange={(v) => set({ otherQueryIds: queries.filter((q) => v.includes(q.name)).map((q) => q.id) })} /></Field>;
      case 'unpivot':
        return <><Field label="Colunas a transformar em linhas"><ColChecks columns={names} value={s.columns} onChange={(v) => set({ columns: v })} /></Field>
          <div className="row gap"><Field label="Nome do atributo"><input value={s.attributeName} onChange={(e) => set({ attributeName: e.target.value })} /></Field><Field label="Nome do valor"><input value={s.valueName} onChange={(e) => set({ valueName: e.target.value })} /></Field></div></>;
      case 'pivot':
        return <><Field label="Coluna cujos valores viram colunas"><ColSelect columns={columns} value={s.column} onChange={(v) => set({ column: v })} /></Field>
          <Field label="Coluna de valores"><ColSelect columns={columns} value={s.valueColumn} onChange={(v) => set({ valueColumn: v })} /></Field>
          <Field label="Função de agregação"><select value={s.fn} onChange={(e) => set({ fn: e.target.value as AggFn })}>{(Object.keys(AGG_LABELS) as AggFn[]).map((f) => <option key={f} value={f}>{AGG_LABELS[f]}</option>)}</select></Field></>;
      case 'keepTop':
        return <Field label="Número de linhas"><input type="number" min={0} value={s.count} onChange={(e) => set({ count: Number(e.target.value) })} /></Field>;
      case 'addIndex':
        return <div className="row gap"><Field label="Nome"><input value={s.name} onChange={(e) => set({ name: e.target.value })} /></Field><Field label="Começar em"><input type="number" value={s.start} onChange={(e) => set({ start: Number(e.target.value) })} /></Field></div>;
      case 'extractDate':
        return <><Field label="Coluna de data"><ColSelect columns={columns} value={s.column} onChange={(v) => set({ column: v })} /></Field>
          <Field label="Extrair"><select value={s.part} onChange={(e) => set({ part: e.target.value as any })}>
            <option value="year">Ano</option><option value="quarter">Trimestre</option><option value="month">Mês (número)</option><option value="monthName">Nome do mês</option>
            <option value="yearMonth">Ano-Mês</option><option value="day">Dia</option><option value="weekday">Dia da semana</option>
          </select></Field></>;
      case 'customSql':
        return <Field label="SQL (DuckDB)" hint={<>A etapa anterior está disponível como a tabela <code>anterior</code>. Outras consultas podem ser usadas pelo nome entre aspas duplas.</>}>
          <textarea autoFocus rows={8} className="mono" value={s.sql} onChange={(e) => set({ sql: e.target.value })} />
        </Field>;
    }
  })();

  const valid = (() => {
    switch (s.kind) {
      case 'renameColumn': return !!s.to.trim() && (s.to === s.from || !names.includes(s.to));
      case 'addColumn': return !!s.name.trim() && !!s.expression.trim();
      case 'conditionalColumn': return !!s.name.trim() && s.rules.length > 0;
      case 'merge': return !!s.otherQueryId && !!s.rightKey;
      case 'append': return s.otherQueryIds.length > 0;
      case 'unpivot': return s.columns.length > 0;
      case 'groupBy': return s.aggs.every((a) => a.name.trim() && (a.column || a.fn === 'count'));
      case 'keepColumns': return s.columns.length > 0;
      default: return true;
    }
  })();

  return (
    <Modal title={STEP_LABELS[s.kind]} onClose={onClose} width={s.kind === 'conditionalColumn' || s.kind === 'groupBy' ? 720 : 520} footer={<>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn primary" disabled={!valid} onClick={() => { onSave(s); onClose(); }}>OK</button>
    </>}>
      <div className="form">{body}</div>
    </Modal>
  );
}
