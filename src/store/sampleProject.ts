import type { Measure, Project, Visual } from '../types';
import { calendarSql } from '../engine/sample';
import { uid } from './store';

export function sampleProject(): Project {
  const q = (name: string, table: string) => ({ id: uid('q'), name, load: true, steps: [], source: { type: 'sample' as const, dataset: 'vendas', table } });
  const fVendas = q('fVendas', 'fVendas');
  const dProdutos = q('dProdutos', 'dProdutos');
  const dClientes = q('dClientes', 'dClientes');
  const calendario = { id: uid('q'), name: 'dCalendario', load: true, steps: [], source: { type: 'sql' as const, sql: calendarSql('2023-01-01', '2025-12-31') } };

  const m = (name: string, expression: string, format: Measure['format'], decimals = 2): Measure => ({ id: uid('m'), name, table: 'fVendas', expression, format, decimals });
  const receita = m('Receita Total', 'SUM(fVendas[Receita])', 'currency');
  const custo = m('Custo Total', 'SUM(fVendas[Custo])', 'currency');
  const lucro = m('Lucro', '[Receita Total] - [Custo Total]', 'currency');
  const margem = m('Margem %', 'DIVIDE([Lucro], [Receita Total])', 'percent', 1);
  const pedidos = m('Qtd Vendas', 'COUNTROWS(fVendas)', 'integer', 0);
  const ticket = m('Ticket Médio', 'DIVIDE([Receita Total], [Qtd Vendas])', 'currency');
  const online = m('Receita Online', 'CALCULATE([Receita Total], fVendas[Canal] = "Online")', 'currency');
  const meta = m('Meta de Receita', 'DISTINCTCOUNT(dCalendario[Ano]) * 30000000', 'currency', 0);
  const clientes = m('Clientes Ativos', 'DISTINCTCOUNT(fVendas[ClienteID])', 'integer', 0);

  const mv = (x: Measure) => ({ kind: 'measure' as const, id: x.id });
  const f = (table: string, column: string) => ({ table, column });
  let n = 0;
  const v = (type: Visual['type'], layout: Visual['layout'], fields: Visual['fields'], format: Visual['format'] = {}): Visual => ({ id: 'v' + (++n) + uid(), type, layout, fields, filters: [], format });

  const page1: Visual[] = [
    v('text', { x: 0, y: 0, w: 10, h: 3 }, {}, { text: '# Painel de Vendas\nDados de exemplo · 2023–2025', showTitle: false }),
    v('slicer', { x: 10, y: 0, w: 7, h: 3 }, { field: [f('dCalendario', 'Ano')] }, { slicerStyle: 'buttons', showTitle: false }),
    v('slicer', { x: 17, y: 0, w: 7, h: 3 }, { field: [f('fVendas', 'Canal')] }, { slicerStyle: 'dropdown', showTitle: false }),
    v('card', { x: 0, y: 3, w: 5, h: 5 }, { values: [mv(receita)] }),
    v('card', { x: 5, y: 3, w: 5, h: 5 }, { values: [mv(lucro)] }),
    v('card', { x: 10, y: 3, w: 4, h: 5 }, { values: [mv(margem)] }),
    v('card', { x: 14, y: 3, w: 5, h: 5 }, { values: [mv(pedidos)] }),
    v('card', { x: 19, y: 3, w: 5, h: 5 }, { values: [mv(ticket)] }),
    v('combo', { x: 0, y: 8, w: 14, h: 12 }, { axis: [f('dCalendario', 'AnoMes')], values: [mv(receita)], secondary: [mv(margem)] }, { title: 'Receita e Margem por Mês' }),
    v('donut', { x: 14, y: 8, w: 10, h: 12 }, { legend: [f('dProdutos', 'Categoria'), f('dProdutos', 'Subcategoria'), f('dProdutos', 'Produto')], values: [mv(receita)] }, { title: 'Receita por Categoria (drill-down)' }),
    v('bar', { x: 0, y: 20, w: 8, h: 13 }, { axis: [f('dClientes', 'Regiao'), f('dClientes', 'UF'), f('dClientes', 'Cidade')], values: [mv(receita)] }, { dataLabels: true }),
    v('stackedColumn', { x: 8, y: 20, w: 8, h: 13 }, { axis: [f('dCalendario', 'Trimestre')], legend: [f('fVendas', 'Canal')], values: [mv(receita)] }),
    v('gauge', { x: 16, y: 20, w: 8, h: 13 }, { values: [mv(receita)], target: [mv(meta)] }, { title: 'Receita vs. Meta' }),
  ];

  const page2: Visual[] = [
    v('slicer', { x: 0, y: 0, w: 5, h: 15 }, { field: [f('dProdutos', 'Categoria')] }),
    v('matrix', { x: 5, y: 0, w: 12, h: 15 }, { rows: [f('dProdutos', 'Categoria'), f('dProdutos', 'Produto')], columns: [f('dCalendario', 'Ano')], values: [mv(receita)] }, { title: 'Receita por Categoria e Ano' }),
    v('kpi', { x: 17, y: 0, w: 7, h: 7 }, { values: [mv(online)], target: [mv(receita)], axis: [f('dCalendario', 'AnoMes')] }, { title: 'Receita Online vs. Total' }),
    v('treemap', { x: 17, y: 7, w: 7, h: 8 }, { axis: [f('dProdutos', 'Subcategoria')], values: [mv(lucro)] }),
    v('scatter', { x: 0, y: 15, w: 9, h: 13 }, { details: [f('dProdutos', 'Produto')], legend: [f('dProdutos', 'Categoria')], x: [mv(receita)], y: [mv(margem)], size: [mv(pedidos)] }, { title: 'Receita x Margem por Produto' }),
    v('heatmap', { x: 9, y: 15, w: 8, h: 13 }, { columns: [f('dCalendario', 'NomeMes')], rows: [f('dCalendario', 'NomeDiaSemana')], values: [mv(pedidos)] }, { title: 'Vendas por Mês e Dia da Semana' }),
    v('table', { x: 17, y: 15, w: 7, h: 13 }, { values: [f('dClientes', 'Segmento'), mv(clientes), mv(receita)] }, { conditionalFormat: true }),
  ];

  return {
    version: 1,
    name: 'Painel de Vendas (exemplo)',
    queries: [fVendas, dProdutos, dClientes, calendario],
    relationships: [
      { id: uid('r'), fromTable: 'fVendas', fromColumn: 'ProdutoID', toTable: 'dProdutos', toColumn: 'ProdutoID', active: true },
      { id: uid('r'), fromTable: 'fVendas', fromColumn: 'ClienteID', toTable: 'dClientes', toColumn: 'ClienteID', active: true },
      { id: uid('r'), fromTable: 'fVendas', fromColumn: 'Data', toTable: 'dCalendario', toColumn: 'Data', active: true },
    ],
    measures: [receita, custo, lucro, margem, pedidos, ticket, online, meta, clientes],
    columnSettings: {
      'dCalendario.NomeMes': { sortBy: 'Mes' },
      'dCalendario.NomeDiaSemana': { sortBy: 'DiaSemana' },
      'dCalendario.Ano': { summarize: 'none' },
      'dCalendario.Mes': { summarize: 'none' },
      'dCalendario.Dia': { summarize: 'none' },
      'fVendas.Receita': { format: 'currency' },
      'fVendas.Custo': { format: 'currency' },
      'fVendas.Desconto': { format: 'percent', summarize: 'avg' },
      'dProdutos.PrecoUnitario': { format: 'currency', summarize: 'avg' },
    },
    modelLayout: {
      fVendas: { x: 420, y: 260 },
      dProdutos: { x: 60, y: 40 },
      dClientes: { x: 780, y: 40 },
      dCalendario: { x: 60, y: 420 },
    },
    pages: [
      { id: uid('p'), name: 'Visão geral', visuals: page1, filters: [] },
      { id: uid('p'), name: 'Produtos e clientes', visuals: page2, filters: [] },
    ],
    reportFilters: [],
    bookmarks: [],
    theme: 'padrao',
  };
}
