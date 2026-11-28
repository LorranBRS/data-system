// Compilação das etapas do editor de consultas (estilo Power Query) para SQL DuckDB.
import type { AggFn, ColumnInfo, FilterOp, Step, StepKind } from '../types';
import { qi, ql, qlAuto } from './sql';

export interface StepContext {
  /** nome da tabela materializada de outra consulta */
  tableOf: (queryId: string) => string | undefined;
  /** valores distintos de uma coluna (para pivot) */
  distinct: (sql: string, column: string) => Promise<string[]>;
}

export const STEP_LABELS: Record<StepKind, string> = {
  removeColumns: 'Colunas removidas',
  keepColumns: 'Colunas mantidas',
  renameColumn: 'Coluna renomeada',
  changeType: 'Tipo alterado',
  filterRows: 'Linhas filtradas',
  sort: 'Linhas classificadas',
  removeDuplicates: 'Duplicatas removidas',
  replaceValues: 'Valores substituídos',
  textTransform: 'Texto formatado',
  fillNull: 'Nulos preenchidos',
  addColumn: 'Coluna personalizada',
  conditionalColumn: 'Coluna condicional',
  splitColumn: 'Coluna dividida',
  groupBy: 'Linhas agrupadas',
  merge: 'Consultas mescladas',
  append: 'Consultas acrescentadas',
  unpivot: 'Colunas não dinamizadas',
  pivot: 'Coluna dinamizada',
  keepTop: 'Primeiras linhas mantidas',
  addIndex: 'Índice adicionado',
  extractDate: 'Parte da data extraída',
  customSql: 'SQL personalizado',
};

export function describeStep(s: Step): string {
  switch (s.kind) {
    case 'removeColumns': return `Remover ${s.columns.join(', ')}`;
    case 'keepColumns': return `Manter ${s.columns.join(', ')}`;
    case 'renameColumn': return `${s.from} → ${s.to}`;
    case 'changeType': return `${s.column} como ${s.to}`;
    case 'filterRows': return `${s.column} ${OP_LABELS[s.op]} ${needsValue(s.op) ? s.value : ''}`;
    case 'sort': return `${s.column} ${s.dir === 'asc' ? 'crescente' : 'decrescente'}`;
    case 'removeDuplicates': return s.columns.length ? s.columns.join(', ') : 'todas as colunas';
    case 'replaceValues': return `${s.column}: "${s.find}" → "${s.replace}"`;
    case 'textTransform': return `${s.column}: ${s.fn}`;
    case 'fillNull': return `${s.column} = ${s.value}`;
    case 'addColumn': return `${s.name} = ${s.expression}`;
    case 'conditionalColumn': return s.name;
    case 'splitColumn': return `${s.column} por "${s.delimiter}"`;
    case 'groupBy': return `por ${s.keys.join(', ')}`;
    case 'merge': return `${s.joinType} join em ${s.leftKey}`;
    case 'append': return `${s.otherQueryIds.length} consulta(s)`;
    case 'unpivot': return s.columns.join(', ');
    case 'pivot': return `${s.column} / ${s.valueColumn}`;
    case 'keepTop': return `${s.count} linhas`;
    case 'addIndex': return s.name;
    case 'extractDate': return `${s.column} → ${s.part}`;
    case 'customSql': return s.sql.slice(0, 40);
  }
}

export const OP_LABELS: Record<FilterOp, string> = {
  '=': 'igual a', '<>': 'diferente de', '>': 'maior que', '>=': 'maior ou igual a', '<': 'menor que', '<=': 'menor ou igual a',
  contains: 'contém', notContains: 'não contém', startsWith: 'começa com', endsWith: 'termina com',
  isNull: 'é nulo', notNull: 'não é nulo', isEmpty: 'está vazio', notEmpty: 'não está vazio',
};

export const needsValue = (op: FilterOp) => !['isNull', 'notNull', 'isEmpty', 'notEmpty'].includes(op);

export function conditionSql(column: string, op: FilterOp, value: string): string {
  return conditionOnExpr(qi(column), op, value);
}

export function conditionOnExpr(c: string, op: FilterOp, value: string): string {
  const txt = `CAST(${c} AS VARCHAR)`;
  switch (op) {
    case '=': return `${c} = ${qlAuto(value)}`;
    case '<>': return `(${c} <> ${qlAuto(value)} OR ${c} IS NULL)`;
    case '>': case '>=': case '<': case '<=': return `${c} ${op} ${qlAuto(value)}`;
    case 'contains': return `contains(lower(${txt}), lower(${ql(value)}))`;
    case 'notContains': return `NOT coalesce(contains(lower(${txt}), lower(${ql(value)})), false)`;
    case 'startsWith': return `starts_with(lower(${txt}), lower(${ql(value)}))`;
    case 'endsWith': return `ends_with(lower(${txt}), lower(${ql(value)}))`;
    case 'isNull': return `${c} IS NULL`;
    case 'notNull': return `${c} IS NOT NULL`;
    case 'isEmpty': return `(${c} IS NULL OR trim(${txt}) = '')`;
    case 'notEmpty': return `(${c} IS NOT NULL AND trim(${txt}) <> '')`;
  }
}

export function aggSql(fn: AggFn, expr: string): string {
  switch (fn) {
    case 'sum': return `sum(${expr})`;
    case 'avg': return `avg(${expr})`;
    case 'min': return `min(${expr})`;
    case 'max': return `max(${expr})`;
    case 'count': return `count(${expr})`;
    case 'countDistinct': return `count(DISTINCT ${expr})`;
    case 'median': return `median(${expr})`;
  }
}

export const AGG_LABELS: Record<AggFn, string> = {
  sum: 'Soma', avg: 'Média', min: 'Mínimo', max: 'Máximo', count: 'Contagem', countDistinct: 'Contagem (distinta)', median: 'Mediana',
};

const from = (prev: string) => `(${prev}) AS t`;

export async function compileStep(step: Step, prev: string, cols: ColumnInfo[], ctx: StepContext): Promise<string> {
  const names = cols.map((c) => c.name);
  switch (step.kind) {
    case 'removeColumns':
      if (!step.columns.length) return prev;
      return `SELECT * EXCLUDE (${step.columns.map(qi).join(', ')}) FROM ${from(prev)}`;
    case 'keepColumns':
      return `SELECT ${step.columns.map(qi).join(', ')} FROM ${from(prev)}`;
    case 'renameColumn':
      return `SELECT ${names.map((n) => (n === step.from ? `${qi(n)} AS ${qi(step.to)}` : qi(n))).join(', ')} FROM ${from(prev)}`;
    case 'changeType': {
      const conv = (n: string) => {
        if (step.to === 'DATE') return `coalesce(TRY_CAST(${qi(n)} AS DATE), TRY_CAST(try_strptime(CAST(${qi(n)} AS VARCHAR), ['%d/%m/%Y', '%d-%m-%Y', '%m/%d/%Y', '%Y/%m/%d']) AS DATE))`;
        if (step.to === 'DOUBLE') return `coalesce(TRY_CAST(${qi(n)} AS DOUBLE), TRY_CAST(replace(replace(CAST(${qi(n)} AS VARCHAR), '.', ''), ',', '.') AS DOUBLE))`;
        return `TRY_CAST(${qi(n)} AS ${step.to})`;
      };
      return `SELECT * REPLACE (${conv(step.column)} AS ${qi(step.column)}) FROM ${from(prev)}`;
    }
    case 'filterRows':
      return `SELECT * FROM ${from(prev)} WHERE ${conditionSql(step.column, step.op, step.value)}`;
    case 'sort':
      return `SELECT * FROM ${from(prev)} ORDER BY ${qi(step.column)} ${step.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST`;
    case 'removeDuplicates':
      if (!step.columns.length) return `SELECT DISTINCT * FROM ${from(prev)}`;
      return `SELECT * FROM ${from(prev)} QUALIFY row_number() OVER (PARTITION BY ${step.columns.map(qi).join(', ')}) = 1`;
    case 'replaceValues': {
      const c = qi(step.column);
      const expr = `CASE WHEN CAST(${c} AS VARCHAR) = ${ql(step.find)} THEN ${ql(step.replace)} ELSE replace(CAST(${c} AS VARCHAR), ${ql(step.find)}, ${ql(step.replace)}) END`;
      return `SELECT * REPLACE (${expr} AS ${c}) FROM ${from(prev)}`;
    }
    case 'textTransform': {
      const c = `CAST(${qi(step.column)} AS VARCHAR)`;
      const expr =
        step.fn === 'upper' ? `upper(${c})` :
        step.fn === 'lower' ? `lower(${c})` :
        step.fn === 'trim' ? `trim(${c})` :
        `array_to_string(list_transform(string_split(lower(${c}), ' '), w -> upper(w[1]) || w[2:]), ' ')`;
      return `SELECT * REPLACE (${expr} AS ${qi(step.column)}) FROM ${from(prev)}`;
    }
    case 'fillNull':
      return `SELECT * REPLACE (coalesce(${qi(step.column)}, ${qlAuto(step.value)}) AS ${qi(step.column)}) FROM ${from(prev)}`;
    case 'addColumn':
      return `SELECT *, (${step.expression}) AS ${qi(step.name)} FROM ${from(prev)}`;
    case 'conditionalColumn': {
      const whens = step.rules
        .map((r) => `WHEN ${conditionSql(r.column, r.op, r.value)} THEN ${qlAuto(r.result)}`)
        .join(' ');
      return `SELECT *, CASE ${whens} ELSE ${step.elseValue === '' ? 'NULL' : qlAuto(step.elseValue)} END AS ${qi(step.name)} FROM ${from(prev)}`;
    }
    case 'splitColumn': {
      const parts = Array.from({ length: Math.max(2, step.parts) }, (_, i) =>
        `split_part(CAST(${qi(step.column)} AS VARCHAR), ${ql(step.delimiter)}, ${i + 1}) AS ${qi(`${step.column}.${i + 1}`)}`);
      return `SELECT * EXCLUDE (${qi(step.column)}), ${parts.join(', ')} FROM ${from(prev)}`;
    }
    case 'groupBy': {
      const keys = step.keys.map(qi);
      const aggs = step.aggs.map((a) => `${aggSql(a.fn, a.column ? qi(a.column) : '*')} AS ${qi(a.name)}`);
      return `SELECT ${[...keys, ...aggs].join(', ')} FROM ${from(prev)}${keys.length ? ` GROUP BY ${keys.join(', ')}` : ''}`;
    }
    case 'merge': {
      const other = ctx.tableOf(step.otherQueryId);
      if (!other) throw new Error('Consulta para mesclar não encontrada');
      const on = `l.${qi(step.leftKey)} = r.${qi(step.rightKey)}`;
      if (step.joinType === 'anti') return `SELECT l.* FROM (${prev}) AS l ANTI JOIN ${qi(other)} AS r ON ${on}`;
      const picked = step.columns.map((c) => `r.${qi(c)} AS ${qi(names.includes(c) ? `${other}.${c}` : c)}`);
      const jt = step.joinType.toUpperCase();
      return `SELECT l.*${picked.length ? ', ' + picked.join(', ') : ''} FROM (${prev}) AS l ${jt} JOIN ${qi(other)} AS r ON ${on}`;
    }
    case 'append': {
      const parts = [`SELECT * FROM (${prev})`];
      for (const id of step.otherQueryIds) {
        const t = ctx.tableOf(id);
        if (!t) throw new Error('Consulta para acrescentar não encontrada');
        parts.push(`SELECT * FROM ${qi(t)}`);
      }
      return parts.join(' UNION ALL BY NAME ');
    }
    case 'unpivot':
      return `SELECT * FROM (UNPIVOT (${prev}) ON ${step.columns.map(qi).join(', ')} INTO NAME ${qi(step.attributeName)} VALUE ${qi(step.valueName)})`;
    case 'pivot': {
      const values = await ctx.distinct(prev, step.column);
      if (!values.length) return prev;
      const others = names.filter((n) => n !== step.column && n !== step.valueColumn).map(qi);
      const cases = values.slice(0, 200).map((v) =>
        `${aggSql(step.fn, `CASE WHEN CAST(${qi(step.column)} AS VARCHAR) = ${ql(v)} THEN ${qi(step.valueColumn)} END`)} AS ${qi(v || '(vazio)')}`);
      return `SELECT ${[...others, ...cases].join(', ')} FROM ${from(prev)}${others.length ? ` GROUP BY ${others.join(', ')}` : ''}`;
    }
    case 'keepTop':
      return `SELECT * FROM ${from(prev)} LIMIT ${Math.max(0, Math.floor(step.count))}`;
    case 'addIndex':
      return `SELECT *, (row_number() OVER () - 1 + ${Math.floor(step.start)}) AS ${qi(step.name)} FROM ${from(prev)}`;
    case 'extractDate': {
      const c = `CAST(${qi(step.column)} AS DATE)`;
      const map: Record<string, [string, string]> = {
        year: [`year(${c})`, 'Ano'],
        month: [`month(${c})`, 'Mês'],
        day: [`day(${c})`, 'Dia'],
        quarter: [`'T' || quarter(${c})`, 'Trimestre'],
        weekday: [`isodow(${c})`, 'Dia da semana'],
        monthName: [`strftime(${c}, '%m - %b')`, 'Nome do mês'],
        yearMonth: [`strftime(${c}, '%Y-%m')`, 'Ano-Mês'],
      };
      const [expr, suffix] = map[step.part];
      return `SELECT *, ${expr} AS ${qi(`${step.column} ${suffix}`)} FROM ${from(prev)}`;
    }
    case 'customSql':
      // o usuário referencia a etapa anterior como "anterior"
      return `WITH anterior AS (${prev}) ${step.sql}`;
  }
}

export function newStepId() {
  return 's' + Math.random().toString(36).slice(2, 9);
}
