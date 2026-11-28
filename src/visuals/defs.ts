import type { Role, VisualType } from '../types';

export interface RoleDef {
  role: Role;
  label: string;
  kind: 'dim' | 'value' | 'any';
  max?: number;
}

export interface VisualDef {
  type: VisualType;
  label: string;
  group: 'Barras e colunas' | 'Linhas e áreas' | 'Partes do todo' | 'Outros gráficos' | 'Indicadores' | 'Tabelas' | 'Interação';
  roles: RoleDef[];
  size: { w: number; h: number };
}

const axisRoles = (axisLabel = 'Eixo X'): RoleDef[] => [
  { role: 'axis', label: axisLabel, kind: 'dim' },
  { role: 'legend', label: 'Legenda', kind: 'dim', max: 1 },
  { role: 'values', label: 'Valores', kind: 'value' },
  { role: 'tooltips', label: 'Dicas de ferramenta', kind: 'value' },
];

export const VISUALS: VisualDef[] = [
  { type: 'column', label: 'Colunas agrupadas', group: 'Barras e colunas', roles: axisRoles(), size: { w: 8, h: 12 } },
  { type: 'stackedColumn', label: 'Colunas empilhadas', group: 'Barras e colunas', roles: axisRoles(), size: { w: 8, h: 12 } },
  { type: 'percentColumn', label: 'Colunas 100%', group: 'Barras e colunas', roles: axisRoles(), size: { w: 8, h: 12 } },
  { type: 'bar', label: 'Barras agrupadas', group: 'Barras e colunas', roles: axisRoles('Eixo Y'), size: { w: 8, h: 12 } },
  { type: 'stackedBar', label: 'Barras empilhadas', group: 'Barras e colunas', roles: axisRoles('Eixo Y'), size: { w: 8, h: 12 } },
  { type: 'percentBar', label: 'Barras 100%', group: 'Barras e colunas', roles: axisRoles('Eixo Y'), size: { w: 8, h: 12 } },
  { type: 'line', label: 'Linhas', group: 'Linhas e áreas', roles: axisRoles(), size: { w: 10, h: 12 } },
  { type: 'area', label: 'Área', group: 'Linhas e áreas', roles: axisRoles(), size: { w: 10, h: 12 } },
  { type: 'stackedArea', label: 'Área empilhada', group: 'Linhas e áreas', roles: axisRoles(), size: { w: 10, h: 12 } },
  {
    type: 'combo', label: 'Colunas e linhas', group: 'Linhas e áreas', size: { w: 10, h: 12 },
    roles: [
      { role: 'axis', label: 'Eixo X', kind: 'dim' },
      { role: 'values', label: 'Colunas', kind: 'value' },
      { role: 'secondary', label: 'Linhas (eixo secundário)', kind: 'value' },
      { role: 'tooltips', label: 'Dicas de ferramenta', kind: 'value' },
    ],
  },
  { type: 'pie', label: 'Pizza', group: 'Partes do todo', roles: [{ role: 'legend', label: 'Legenda', kind: 'dim' }, { role: 'values', label: 'Valores', kind: 'value', max: 1 }, { role: 'tooltips', label: 'Dicas de ferramenta', kind: 'value' }], size: { w: 7, h: 12 } },
  { type: 'donut', label: 'Rosca', group: 'Partes do todo', roles: [{ role: 'legend', label: 'Legenda', kind: 'dim' }, { role: 'values', label: 'Valores', kind: 'value', max: 1 }, { role: 'tooltips', label: 'Dicas de ferramenta', kind: 'value' }], size: { w: 7, h: 12 } },
  { type: 'treemap', label: 'Mapa de árvore', group: 'Partes do todo', roles: [{ role: 'axis', label: 'Categoria', kind: 'dim' }, { role: 'values', label: 'Valores', kind: 'value', max: 1 }], size: { w: 9, h: 12 } },
  { type: 'funnel', label: 'Funil', group: 'Partes do todo', roles: [{ role: 'axis', label: 'Categoria', kind: 'dim' }, { role: 'values', label: 'Valores', kind: 'value', max: 1 }], size: { w: 7, h: 12 } },
  {
    type: 'scatter', label: 'Dispersão', group: 'Outros gráficos', size: { w: 9, h: 13 },
    roles: [
      { role: 'details', label: 'Detalhes', kind: 'dim', max: 1 },
      { role: 'legend', label: 'Legenda', kind: 'dim', max: 1 },
      { role: 'x', label: 'Eixo X', kind: 'value', max: 1 },
      { role: 'y', label: 'Eixo Y', kind: 'value', max: 1 },
      { role: 'size', label: 'Tamanho', kind: 'value', max: 1 },
    ],
  },
  { type: 'waterfall', label: 'Cascata', group: 'Outros gráficos', roles: [{ role: 'axis', label: 'Categoria', kind: 'dim' }, { role: 'values', label: 'Valor', kind: 'value', max: 1 }], size: { w: 10, h: 12 } },
  {
    type: 'heatmap', label: 'Mapa de calor', group: 'Outros gráficos', size: { w: 10, h: 13 },
    roles: [
      { role: 'columns', label: 'Eixo X', kind: 'dim', max: 1 },
      { role: 'rows', label: 'Eixo Y', kind: 'dim', max: 1 },
      { role: 'values', label: 'Valor', kind: 'value', max: 1 },
    ],
  },
  { type: 'radar', label: 'Radar', group: 'Outros gráficos', roles: [{ role: 'axis', label: 'Categoria', kind: 'dim', max: 1 }, { role: 'values', label: 'Valores', kind: 'value' }], size: { w: 8, h: 13 } },
  { type: 'gauge', label: 'Medidor', group: 'Indicadores', roles: [{ role: 'values', label: 'Valor', kind: 'value', max: 1 }, { role: 'target', label: 'Meta / máximo', kind: 'value', max: 1 }], size: { w: 6, h: 10 } },
  { type: 'card', label: 'Cartão', group: 'Indicadores', roles: [{ role: 'values', label: 'Campo', kind: 'value', max: 1 }], size: { w: 5, h: 6 } },
  { type: 'multiCard', label: 'Cartão de várias linhas', group: 'Indicadores', roles: [{ role: 'values', label: 'Campos', kind: 'value' }], size: { w: 12, h: 6 } },
  {
    type: 'kpi', label: 'KPI', group: 'Indicadores', size: { w: 6, h: 9 },
    roles: [
      { role: 'values', label: 'Valor', kind: 'value', max: 1 },
      { role: 'target', label: 'Meta', kind: 'value', max: 1 },
      { role: 'axis', label: 'Tendência (eixo)', kind: 'dim', max: 1 },
    ],
  },
  { type: 'table', label: 'Tabela', group: 'Tabelas', roles: [{ role: 'values', label: 'Colunas', kind: 'any' }], size: { w: 10, h: 14 } },
  {
    type: 'matrix', label: 'Matriz', group: 'Tabelas', size: { w: 12, h: 14 },
    roles: [
      { role: 'rows', label: 'Linhas', kind: 'dim' },
      { role: 'columns', label: 'Colunas', kind: 'dim', max: 1 },
      { role: 'values', label: 'Valores', kind: 'value' },
    ],
  },
  { type: 'slicer', label: 'Segmentação de dados', group: 'Interação', roles: [{ role: 'field', label: 'Campo', kind: 'dim', max: 1 }], size: { w: 5, h: 10 } },
  { type: 'text', label: 'Caixa de texto', group: 'Interação', roles: [], size: { w: 8, h: 4 } },
];

export const visualDef = (t: VisualType) => VISUALS.find((v) => v.type === t)!;

export const CHART_TYPES: VisualType[] = [
  'column', 'stackedColumn', 'percentColumn', 'bar', 'stackedBar', 'percentBar', 'line', 'area', 'stackedArea', 'combo',
  'pie', 'donut', 'treemap', 'funnel', 'scatter', 'waterfall', 'heatmap', 'radar', 'gauge',
];

export const supportsDrill = (t: VisualType) =>
  ['column', 'stackedColumn', 'percentColumn', 'bar', 'stackedBar', 'percentBar', 'line', 'area', 'stackedArea', 'combo', 'pie', 'donut', 'treemap', 'funnel', 'waterfall'].includes(t);
