// ---------- Tipos centrais do Data System ----------

export type ColumnType = 'VARCHAR' | 'BIGINT' | 'DOUBLE' | 'DATE' | 'TIMESTAMP' | 'BOOLEAN';

export interface ColumnInfo {
  name: string;
  type: string; // tipo DuckDB bruto (ex.: VARCHAR, BIGINT, DATE)
}

export type FileFormat = 'csv' | 'tsv' | 'json' | 'parquet' | 'xlsx';

export type SourceDef =
  | { type: 'file'; format: FileFormat; fileName: string; blobKey: string; sheet?: string; delimiter?: string; header?: boolean; /** caminho no disco (app desktop): "Atualizar" relê o arquivo */ path?: string }
  | { type: 'url'; format: FileFormat; url: string }
  | { type: 'sql'; sql: string }
  | { type: 'manual'; columns: string[]; rows: string[][] }
  | { type: 'sample'; dataset: string; table: string };

// ---------- Etapas de transformação (estilo Power Query) ----------

export type FilterOp =
  | '=' | '<>' | '>' | '>=' | '<' | '<='
  | 'contains' | 'notContains' | 'startsWith' | 'endsWith'
  | 'isNull' | 'notNull' | 'isEmpty' | 'notEmpty';

export type AggFn = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'countDistinct' | 'median';

export type Step =
  | { id: string; kind: 'removeColumns'; columns: string[] }
  | { id: string; kind: 'keepColumns'; columns: string[] }
  | { id: string; kind: 'renameColumn'; from: string; to: string }
  | { id: string; kind: 'changeType'; column: string; to: ColumnType }
  | { id: string; kind: 'filterRows'; column: string; op: FilterOp; value: string }
  | { id: string; kind: 'sort'; column: string; dir: 'asc' | 'desc' }
  | { id: string; kind: 'removeDuplicates'; columns: string[] }
  | { id: string; kind: 'replaceValues'; column: string; find: string; replace: string }
  | { id: string; kind: 'textTransform'; column: string; fn: 'upper' | 'lower' | 'trim' | 'proper' }
  | { id: string; kind: 'fillNull'; column: string; value: string }
  | { id: string; kind: 'addColumn'; name: string; expression: string }
  | { id: string; kind: 'conditionalColumn'; name: string; rules: { column: string; op: FilterOp; value: string; result: string }[]; elseValue: string }
  | { id: string; kind: 'splitColumn'; column: string; delimiter: string; parts: number }
  | { id: string; kind: 'groupBy'; keys: string[]; aggs: { name: string; fn: AggFn; column: string }[] }
  | { id: string; kind: 'merge'; otherQueryId: string; leftKey: string; rightKey: string; joinType: 'left' | 'inner' | 'right' | 'full' | 'anti'; columns: string[] }
  | { id: string; kind: 'append'; otherQueryIds: string[] }
  | { id: string; kind: 'unpivot'; columns: string[]; attributeName: string; valueName: string }
  | { id: string; kind: 'pivot'; column: string; valueColumn: string; fn: AggFn }
  | { id: string; kind: 'keepTop'; count: number }
  | { id: string; kind: 'addIndex'; name: string; start: number }
  | { id: string; kind: 'extractDate'; column: string; part: 'year' | 'month' | 'day' | 'quarter' | 'weekday' | 'monthName' | 'yearMonth' }
  | { id: string; kind: 'customSql'; sql: string };

export type StepKind = Step['kind'];

export interface QueryDef {
  id: string;
  name: string; // também é o nome da tabela no modelo
  source: SourceDef;
  steps: Step[];
  load: boolean; // "Habilitar carga": aparece no modelo/relatório
}

// ---------- Modelo ----------

export interface Relationship {
  id: string;
  fromTable: string; // lado "muitos"
  fromColumn: string;
  toTable: string; // lado "um"
  toColumn: string;
  active: boolean;
}

export type FormatKind = 'auto' | 'number' | 'integer' | 'currency' | 'percent' | 'text';

export interface Measure {
  id: string;
  name: string;
  table: string; // tabela "casa"
  expression: string; // DAX-lite
  format: FormatKind;
  decimals: number;
  description?: string;
}

export interface ColumnSetting {
  summarize?: AggFn | 'none';
  format?: FormatKind;
  hidden?: boolean;
  sortBy?: string;
}

// ---------- Relatório ----------

export interface FieldRef {
  table: string;
  column: string;
}

export type ValueRef =
  | { kind: 'measure'; id: string }
  | { kind: 'column'; table: string; column: string; agg: AggFn };

export type FilterDef =
  | { id: string; kind: 'basic'; field: FieldRef; values: (string | number | boolean | null)[]; exclude?: boolean }
  | { id: string; kind: 'advanced'; field: FieldRef; op: FilterOp; value: string }
  | { id: string; kind: 'range'; field: FieldRef; min?: string; max?: string }
  | { id: string; kind: 'topN'; field: FieldRef; n: number; by: ValueRef; dir: 'top' | 'bottom' };

export type VisualType =
  | 'column' | 'stackedColumn' | 'percentColumn'
  | 'bar' | 'stackedBar' | 'percentBar'
  | 'line' | 'area' | 'stackedArea' | 'combo'
  | 'pie' | 'donut' | 'treemap' | 'funnel'
  | 'scatter' | 'waterfall' | 'heatmap' | 'radar'
  | 'gauge' | 'card' | 'multiCard' | 'kpi'
  | 'table' | 'matrix' | 'slicer' | 'text';

export type Role = 'axis' | 'legend' | 'values' | 'secondary' | 'tooltips' | 'rows' | 'columns' | 'target' | 'x' | 'y' | 'size' | 'details' | 'field';

export interface VisualFormat {
  title?: string;
  showTitle?: boolean;
  showLegend?: boolean;
  dataLabels?: boolean;
  smooth?: boolean;
  background?: string;
  fontSize?: number;
  sort?: 'axisAsc' | 'axisDesc' | 'valueAsc' | 'valueDesc' | 'none';
  limit?: number;
  slicerStyle?: 'list' | 'dropdown' | 'buttons' | 'range';
  text?: string;
  showTotals?: boolean;
  conditionalFormat?: boolean;
  color?: string;
}

export interface Visual {
  id: string;
  type: VisualType;
  layout: { x: number; y: number; w: number; h: number };
  fields: Partial<Record<Role, (FieldRef | ValueRef)[]>>;
  filters: FilterDef[];
  format: VisualFormat;
  // estado do segmentador (valores escolhidos)
  slicer?: { values: (string | number | boolean | null)[]; min?: string; max?: string };
  drill?: { enabled: boolean; path: (string | number | null)[] };
}

export interface Page {
  id: string;
  name: string;
  visuals: Visual[];
  filters: FilterDef[];
  background?: string;
}

export interface Bookmark {
  id: string;
  name: string;
  pageId: string;
  // snapshot dos estados de segmentadores e filtros
  state: { visuals: Record<string, Visual['slicer']>; pageFilters: FilterDef[] };
}

export interface Project {
  version: number;
  name: string;
  queries: QueryDef[];
  relationships: Relationship[];
  measures: Measure[];
  columnSettings: Record<string, ColumnSetting>; // chave: "Tabela.Coluna"
  modelLayout: Record<string, { x: number; y: number }>;
  pages: Page[];
  reportFilters: FilterDef[];
  bookmarks: Bookmark[];
  theme: string;
}

export interface CrossFilter {
  sourceVisualId: string;
  conditions: { field: FieldRef; value: string | number | boolean | null }[];
}

export type Row = Record<string, any>;

export interface QueryResult {
  columns: ColumnInfo[];
  rows: Row[];
  ms?: number;
}
