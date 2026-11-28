# Data System

**Business Intelligence open source que roda no navegador.** Importe, transforme, modele e visualize dados com a essência do Power BI, sem instalar nada, sem servidor e sem enviar seus dados para lugar nenhum.

**▶ Experimente agora no navegador: https://lorranbrs.github.io/data-system/** (clique em "Usar dados de exemplo")

![Data System — app desktop com o projeto de exemplo](docs/desktop.png)

> Status: **v0.1 (alpha)**. As funções principais já funcionam de ponta a ponta. Veja o [roadmap](#roadmap).

## Por que o Data System?

- **Gratuito e aberto**: para quem quer estudar ou trabalhar com dados usando uma ferramenta profissional.
- **Privado por padrão**: todo o processamento acontece no seu computador, com [DuckDB](https://duckdb.org) compilado para WebAssembly.
- **Rápido**: motor analítico colunar que lida com milhões de linhas direto no navegador.
- **Familiar**: fluxo *Obter dados → Transformar → Modelar → Medidas → Relatório*, igual ao das ferramentas de BI do mercado.

## Funcionalidades

### Obter dados
- Arquivos **CSV/TXT/TSV**, **Excel** (.xlsx/.xls/.ods, com escolha de planilhas), **JSON/NDJSON** e **Parquet**
- **Web (URL)** para arquivos públicos
- **Inserir dados** manualmente (com colar do Excel)
- **Consulta SQL** sobre outras tabelas
- **Tabela de calendário** automática
- **Projeto de exemplo** com 3 anos de vendas (esquema estrela, 9 medidas e 2 páginas)

### Editor de Consultas (estilo Power Query)
Etapas aplicadas com prévia, perfil de qualidade das colunas, edição, reordenação e exclusão de etapas:
escolher ou remover colunas, renomear, alterar tipo (com reconhecimento de datas dd/mm/aaaa e números com vírgula), filtrar linhas, classificar, remover duplicatas, substituir valores, preencher nulos, formatar texto, dividir coluna, extrair partes de data, coluna personalizada, coluna condicional, coluna de índice, agrupar por, dinamizar e não dinamizar, mesclar consultas (left, inner, right, full e anti), acrescentar consultas e **SQL personalizado**. Também dá para duplicar ou referenciar consultas e desabilitar a carga.

### Modelo
- Diagrama com **relacionamentos** criados ao arrastar uma coluna até outra
- Cardinalidade (1:N) detectada pela unicidade dos valores; relacionamentos ativos e inativos
- **Detecção automática** de relacionamentos
- Propriedades de coluna: formato, resumo padrão, **classificar por coluna** e ocultar

### Medidas (DAX)
Subconjunto da linguagem DAX compilado para SQL, com prévia do valor ao vivo:
`SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, COUNTBLANK, DISTINCTCOUNT, MEDIAN, COUNTROWS, SUMX, AVERAGEX, MINX, MAXX, COUNTX, CALCULATE, FILTER, DIVIDE, IF, SWITCH, AND, OR, NOT, ABS, ROUND, INT, SQRT, POWER, BLANK, ISBLANK, COALESCE, SELECTEDVALUE, HASONEVALUE, UPPER, LOWER, LEN, LEFT, RIGHT, CONCATENATE`. A linguagem também aceita referências entre medidas.

```dax
Margem % = DIVIDE([Lucro], [Receita Total])
Receita Online = CALCULATE([Receita Total], fVendas[Canal] = "Online")
```

### Relatório
- **26 visuais**:
  - colunas e barras (agrupadas, empilhadas e 100%)
  - linhas, área, área empilhada e colunas + linhas
  - pizza, rosca, mapa de árvore e funil
  - dispersão, cascata, mapa de calor e radar
  - medidor, cartão, cartão de várias linhas e KPI
  - tabela, matriz, segmentação de dados e caixa de texto
- **Filtragem cruzada** ao clicar nos visuais, **drill-down** em hierarquias e modo de foco
- **Segmentações** em lista, menu suspenso, botões ou intervalo
- **Painel de filtros** por visual, por página e para todo o relatório (básico, avançado e intervalo)
- Várias **páginas**, **temas** (inclusive escuro e acessível), formatação e Top N
- **Ver dados / SQL** de cada visual, exportar **CSV**, imagem **PNG** e **PDF**
- Desfazer e refazer, atalhos de teclado e salvamento automático

### Extras de outras ferramentas
- **Exibição SQL** (como Metabase e Databricks): editor com histórico, executar trecho selecionado, salvar como tabela
- **Perfil de coluna** (como pandas-profiling): estatísticas, histograma e valores mais frequentes
- **Projeto em arquivo** `.dsproj`, com os dados embutidos, para compartilhar

## Como rodar

Requisitos: [Node.js](https://nodejs.org) 18 ou mais recente.

```bash
npm install
npm run dev        # http://localhost:5173
```

Outros comandos:

```bash
npm test           # testes unitários (DAX e construtor de consultas)
npm run build      # build de produção em dist/ (site estático)
```

O build é um site 100% estático: pode ser hospedado no GitHub Pages, Netlify, Vercel ou em qualquer servidor de arquivos.

## App desktop (Windows, macOS, Linux)

O mesmo código vira um aplicativo instalável com [Tauri 2](https://tauri.app). Comparado ao navegador, ele oferece:

- **Atualizar relê os arquivos do disco**: as fontes importadas guardam o caminho original, como no Power BI Desktop
- **Salvar / Salvar como** direto no arquivo `.dsproj` (Ctrl+S / Ctrl+Shift+S) e abrir com Ctrl+O
- **Duplo clique em um `.dsproj`** abre o projeto (associação de arquivo criada pelo instalador)
- Diálogos nativos de arquivos e uma janela própria, sem barra de endereço

Requisitos extras: [Rust](https://rustup.rs) e, no Windows, o Visual Studio Build Tools com "Desenvolvimento para desktop com C++" (o WebView2 já vem no Windows 10/11).

```bash
npm run desktop          # abre o app em modo de desenvolvimento
npm run desktop:build    # gera os instaladores em src-tauri/target/release/bundle/
```

No Windows são gerados um instalador `.exe` (NSIS) e um `.msi`.

## Arquitetura

```
src/
  engine/       motor de dados
    duckdb.ts       DuckDB-WASM (consulta, conversão Arrow → JS)
    sources.ts      leitura de CSV/Excel/JSON/Parquet/URL
    steps.ts        etapas do editor de consultas → SQL
    pipeline.ts     execução e materialização das consultas
    dax.ts          parser e compilador DAX → SQL
    queryBuilder.ts SQL de cada visual (joins por relacionamentos, filtros, ordenação)
  store/        estado (zustand + immer), desfazer/refazer, persistência (IndexedDB)
  report/       tela de relatório: tela, painéis de filtros, visualizações e campos
  visuals/      visuais (ECharts, tabela, matriz, cartões, segmentação)
  transform/    editor de consultas
  views/        exibições de dados, modelo e SQL
  dialogs/      obter dados, medidas, relacionamentos…
  platform/     integração com o app desktop (diálogos e arquivos nativos)
src-tauri/      app desktop (Rust + Tauri 2): leitura/gravação de arquivos, instaladores
```

**Tecnologias:** React 18, TypeScript, Vite, DuckDB-WASM, Apache ECharts, react-grid-layout, SheetJS, zustand e immer.

## Roadmap

- [x] Versão desktop (Tauri) com acesso direto a arquivos locais
- [ ] Pasta de arquivos como fonte (combinar todos os CSV/Excel de uma pasta)
- [ ] Conectores: PostgreSQL, MySQL, SQL Server, Google Sheets e APIs REST
- [ ] Inteligência de tempo no DAX (`TOTALYTD`, `SAMEPERIODLASTYEAR`, `DATEADD`) e `ALL`/`REMOVEFILTERS`
- [ ] Colunas calculadas em DAX e tabelas calculadas
- [ ] Mapas (coroplético e de pontos)
- [ ] Indicadores (bookmarks), tooltips personalizados e drill-through
- [ ] Segurança em nível de linha (RLS)
- [ ] Assistente de IA para gerar medidas e visuais em linguagem natural
- [ ] Notebook Python (Pyodide) integrado
- [ ] Internacionalização (inglês e espanhol)
- [ ] Publicação e compartilhamento de relatórios

## Contribuindo

Contribuições são bem-vindas! Veja [CONTRIBUTING.md](CONTRIBUTING.md).

## Licença

[MIT](LICENSE)
