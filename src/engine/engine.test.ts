import { describe, expect, it } from 'vitest';
import { compileMeasure, parse } from './dax';
import { buildQuery, type ModelInfo } from './queryBuilder';
import type { Measure } from '../types';

const model: ModelInfo = {
  tables: {
    fVendas: [{ name: 'Receita', type: 'DOUBLE' }, { name: 'Custo', type: 'DOUBLE' }, { name: 'Canal', type: 'VARCHAR' }, { name: 'ProdutoID', type: 'BIGINT' }],
    dProdutos: [{ name: 'ProdutoID', type: 'BIGINT' }, { name: 'Categoria', type: 'VARCHAR' }],
    'Minha Tabela': [{ name: 'Valor', type: 'DOUBLE' }],
  },
  relationships: [{ id: 'r1', fromTable: 'fVendas', fromColumn: 'ProdutoID', toTable: 'dProdutos', toColumn: 'ProdutoID', active: true }],
  measures: [],
  columnSettings: {},
};

const m = (name: string, expression: string): Measure => ({ id: name, name, table: 'fVendas', expression, format: 'auto', decimals: 2 });

const ctx = (measures: Measure[] = []) => ({
  measures,
  resolveTable: (n: string) => Object.keys(model.tables).find((t) => t.toLowerCase() === n.toLowerCase()),
  columnsOf: (t: string) => model.tables[t]?.map((c) => c.name),
});

describe('DAX-lite', () => {
  it('compila SUM simples', () => {
    const r = compileMeasure(m('R', 'SUM(fVendas[Receita])'), ctx());
    expect(r.sql).toBe('sum("fVendas"."Receita")');
    expect([...r.tables]).toEqual(['fVendas']);
  });

  it('expande referências a outras medidas', () => {
    const ms = [m('Receita', 'SUM(fVendas[Receita])'), m('Custo', 'SUM(fVendas[Custo])')];
    const r = compileMeasure(m('Lucro', '[Receita] - [Custo]'), ctx(ms));
    expect(r.sql).toBe('((sum("fVendas"."Receita")) - (sum("fVendas"."Custo")))');
  });

  it('CALCULATE aplica FILTER nas agregações', () => {
    const r = compileMeasure(m('X', 'CALCULATE(SUM(fVendas[Receita]), fVendas[Canal] = "Online")'), ctx());
    expect(r.sql).toBe(`sum("fVendas"."Receita") FILTER (WHERE (("fVendas"."Canal" = 'Online')))`);
  });

  it('DIVIDE evita divisão por zero', () => {
    const r = compileMeasure(m('X', 'DIVIDE(SUM(fVendas[Receita]), SUM(fVendas[Custo]), 0)'), ctx());
    expect(r.sql).toContain('nullif(sum("fVendas"."Custo"), 0)');
    expect(r.sql.startsWith('coalesce(')).toBe(true);
  });

  it('aceita nomes de tabela com espaço entre aspas simples', () => {
    const r = compileMeasure(m('X', "SUM('Minha Tabela'[Valor])"), ctx());
    expect(r.sql).toBe('sum("Minha Tabela"."Valor")');
  });

  it('detecta referência circular', () => {
    const ms = [m('A', '[B] + 1'), m('B', '[A] + 1')];
    expect(() => compileMeasure(ms[0], ctx(ms))).toThrow(/circular/);
  });

  it('erro amigável para coluna inexistente', () => {
    expect(() => compileMeasure(m('X', 'SUM(fVendas[Nada])'), ctx())).toThrow(/Coluna não encontrada/);
  });

  it('SWITCH(TRUE(), ...) e IN', () => {
    const r = compileMeasure(m('X', 'SWITCH(TRUE(), SUM(fVendas[Receita]) > 10, "alto", "baixo")'), ctx());
    expect(r.sql).toContain('CASE WHEN');
    expect(() => parse('fVendas[Canal] IN {"A", "B"}')).not.toThrow();
  });
});

describe('Construtor de consultas', () => {
  it('junta a tabela fato com a dimensão e agrupa', () => {
    const q = buildQuery({ ...model, measures: [m('Receita', 'SUM(fVendas[Receita])')] }, {
      dims: [{ table: 'dProdutos', column: 'Categoria' }],
      values: [{ kind: 'measure', id: 'Receita' }],
      filters: [],
    });
    expect(q.sql).toContain('FROM "fVendas"');
    expect(q.sql).toContain('LEFT JOIN "dProdutos" ON "fVendas"."ProdutoID" = "dProdutos"."ProdutoID"');
    expect(q.sql).toContain('GROUP BY "dProdutos"."Categoria"');
  });

  it('aplica filtros básicos e filtro cruzado', () => {
    const q = buildQuery(model, {
      dims: [{ table: 'fVendas', column: 'Canal' }],
      values: [{ kind: 'column', table: 'fVendas', column: 'Receita', agg: 'sum' }],
      filters: [{ id: 'f', kind: 'basic', field: { table: 'dProdutos', column: 'Categoria' }, values: ['A', null] }],
      cross: [{ field: { table: 'fVendas', column: 'Canal' }, value: 'Online' }],
    });
    expect(q.sql).toContain(`"dProdutos"."Categoria" IN ('A') OR "dProdutos"."Categoria" IS NULL`);
    expect(q.sql).toContain(`"fVendas"."Canal" = 'Online'`);
  });

  it('falha com mensagem clara quando não há relacionamento', () => {
    expect(() => buildQuery(model, {
      dims: [{ table: 'Minha Tabela', column: 'Valor' }],
      values: [{ kind: 'column', table: 'fVendas', column: 'Receita', agg: 'sum' }],
      filters: [],
    })).toThrow(/relacionamento/);
  });
});
