// Conjunto de dados de exemplo (determinístico) para aprender e testar a ferramenta.

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PRODUCTS: [string, string, string, number][] = [
  ['Notebook Pro 14', 'Eletrônicos', 'Computadores', 6299],
  ['Notebook Air 13', 'Eletrônicos', 'Computadores', 4599],
  ['Monitor 27" 4K', 'Eletrônicos', 'Periféricos', 2199],
  ['Teclado Mecânico', 'Eletrônicos', 'Periféricos', 459],
  ['Mouse Sem Fio', 'Eletrônicos', 'Periféricos', 189],
  ['Smartphone X', 'Eletrônicos', 'Celulares', 3899],
  ['Smartphone Lite', 'Eletrônicos', 'Celulares', 1599],
  ['Fone Bluetooth', 'Eletrônicos', 'Áudio', 349],
  ['Caixa de Som', 'Eletrônicos', 'Áudio', 599],
  ['Cadeira Ergonômica', 'Móveis', 'Escritório', 1899],
  ['Mesa Regulável', 'Móveis', 'Escritório', 2499],
  ['Estante Modular', 'Móveis', 'Casa', 899],
  ['Sofá 3 Lugares', 'Móveis', 'Casa', 3299],
  ['Luminária LED', 'Casa & Decoração', 'Iluminação', 159],
  ['Tapete Sala', 'Casa & Decoração', 'Têxtil', 429],
  ['Jogo de Cama', 'Casa & Decoração', 'Têxtil', 279],
  ['Cafeteira Expresso', 'Eletroportáteis', 'Cozinha', 899],
  ['Air Fryer', 'Eletroportáteis', 'Cozinha', 549],
  ['Liquidificador', 'Eletroportáteis', 'Cozinha', 229],
  ['Aspirador Robô', 'Eletroportáteis', 'Limpeza', 1799],
];

const CITIES: [string, string, string][] = [
  ['São Paulo', 'SP', 'Sudeste'], ['Campinas', 'SP', 'Sudeste'], ['Rio de Janeiro', 'RJ', 'Sudeste'],
  ['Belo Horizonte', 'MG', 'Sudeste'], ['Vitória', 'ES', 'Sudeste'], ['Curitiba', 'PR', 'Sul'],
  ['Porto Alegre', 'RS', 'Sul'], ['Florianópolis', 'SC', 'Sul'], ['Salvador', 'BA', 'Nordeste'],
  ['Recife', 'PE', 'Nordeste'], ['Fortaleza', 'CE', 'Nordeste'], ['Natal', 'RN', 'Nordeste'],
  ['Brasília', 'DF', 'Centro-Oeste'], ['Goiânia', 'GO', 'Centro-Oeste'], ['Campo Grande', 'MS', 'Centro-Oeste'],
  ['Manaus', 'AM', 'Norte'], ['Belém', 'PA', 'Norte'], ['Palmas', 'TO', 'Norte'],
];

const FIRST = ['Ana', 'Bruno', 'Carla', 'Diego', 'Eduarda', 'Felipe', 'Gabriela', 'Henrique', 'Isabela', 'João', 'Larissa', 'Marcos', 'Natália', 'Otávio', 'Paula', 'Rafael', 'Sofia', 'Thiago', 'Vanessa', 'Wesley'];
const LAST = ['Silva', 'Santos', 'Oliveira', 'Souza', 'Lima', 'Pereira', 'Costa', 'Ferreira', 'Almeida', 'Ribeiro', 'Carvalho', 'Gomes'];
const SEGMENTS = ['Consumidor', 'Corporativo', 'Pequena Empresa'];
const CHANNELS = ['Loja Física', 'Online', 'Marketplace'];

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const toCsv = (header: string[], rows: unknown[][]) =>
  [header.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');

export function sampleTables(): Record<string, string> {
  const r = rng(42);
  const produtos = PRODUCTS.map((p, i) => [i + 1, p[0], p[1], p[2], p[3], Math.round(p[3] * (0.55 + r() * 0.2))]);
  const clientes: unknown[][] = [];
  for (let i = 1; i <= 400; i++) {
    const c = CITIES[Math.floor(r() * CITIES.length)];
    clientes.push([i, `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}`, c[0], c[1], c[2], SEGMENTS[Math.floor(r() * 3)]]);
  }
  const vendas: unknown[][] = [];
  const start = Date.UTC(2023, 0, 1);
  const days = 365 * 3;
  let id = 1;
  for (let d = 0; d < days; d++) {
    const date = new Date(start + d * 86400000);
    const month = date.getUTCMonth();
    const year = date.getUTCFullYear();
    const season = 1 + (month === 10 || month === 11 ? 0.8 : 0) + (month === 4 ? 0.3 : 0);
    const growth = 1 + (year - 2023) * 0.18;
    const n = Math.floor((8 + r() * 10) * season * growth);
    const iso = date.toISOString().slice(0, 10);
    for (let k = 0; k < n; k++) {
      const p = produtos[Math.floor(Math.pow(r(), 1.4) * produtos.length)];
      const qty = 1 + Math.floor(Math.pow(r(), 3) * 5);
      const disc = r() < 0.3 ? Math.round(r() * 20) / 100 : 0;
      const price = p[4] as number;
      const cost = p[5] as number;
      const receita = Math.round(qty * price * (1 - disc) * 100) / 100;
      vendas.push([id++, iso, p[0], 1 + Math.floor(r() * clientes.length), CHANNELS[Math.floor(Math.pow(r(), 0.8) * 3)], qty, disc, receita, qty * cost]);
    }
  }
  return {
    fVendas: toCsv(['VendaID', 'Data', 'ProdutoID', 'ClienteID', 'Canal', 'Quantidade', 'Desconto', 'Receita', 'Custo'], vendas),
    dProdutos: toCsv(['ProdutoID', 'Produto', 'Categoria', 'Subcategoria', 'PrecoUnitario', 'CustoUnitario'], produtos),
    dClientes: toCsv(['ClienteID', 'Cliente', 'Cidade', 'UF', 'Regiao', 'Segmento'], clientes),
  };
}

let cache: Record<string, string> | null = null;
export function sampleCsv(table: string): string {
  if (!cache) cache = sampleTables();
  return cache[table] ?? '';
}

export function calendarSql(startDate: string, endDate: string) {
  return `SELECT CAST(d AS DATE) AS "Data",
  year(d) AS "Ano",
  'T' || quarter(d) AS "Trimestre",
  month(d) AS "Mes",
  CASE month(d) WHEN 1 THEN 'Jan' WHEN 2 THEN 'Fev' WHEN 3 THEN 'Mar' WHEN 4 THEN 'Abr' WHEN 5 THEN 'Mai' WHEN 6 THEN 'Jun'
    WHEN 7 THEN 'Jul' WHEN 8 THEN 'Ago' WHEN 9 THEN 'Set' WHEN 10 THEN 'Out' WHEN 11 THEN 'Nov' ELSE 'Dez' END AS "NomeMes",
  strftime(d, '%Y-%m') AS "AnoMes",
  day(d) AS "Dia",
  isodow(d) AS "DiaSemana",
  CASE isodow(d) WHEN 1 THEN 'Seg' WHEN 2 THEN 'Ter' WHEN 3 THEN 'Qua' WHEN 4 THEN 'Qui' WHEN 5 THEN 'Sex' WHEN 6 THEN 'Sáb' ELSE 'Dom' END AS "NomeDiaSemana",
  isodow(d) >= 6 AS "FimDeSemana"
FROM range(DATE '${startDate}', DATE '${endDate}' + INTERVAL 1 DAY, INTERVAL 1 DAY) AS t(d)`;
}
