# Contribuindo com o Data System

Obrigado pelo interesse! Este guia ajuda você a começar.

## Ambiente

```bash
npm install
npm run dev
```

Antes de abrir um pull request:

```bash
npm run typecheck
npm test
npm run build
```

## Onde mexer

| Quero…                               | Arquivo(s)                                        |
|--------------------------------------|---------------------------------------------------|
| Adicionar uma função DAX             | `src/engine/dax.ts` (função `genCall`) + teste em `src/engine/engine.test.ts` |
| Adicionar uma etapa de transformação | `src/types.ts` (`Step`), `src/engine/steps.ts`, `src/transform/StepDialog.tsx` |
| Adicionar um tipo de visual          | `src/visuals/defs.ts`, `src/visuals/chartOption.ts` (gráficos) ou um componente novo em `src/visuals/`, e `src/ui/VisualIcon.tsx` |
| Adicionar uma fonte de dados         | `src/types.ts` (`SourceDef`), `src/engine/sources.ts`, `src/dialogs/GetDataDialog.tsx` |
| Mudar a aparência                    | `src/styles.css`, `src/lib/themes.ts`             |

## Convenções

- TypeScript estrito; código em inglês e interface em português (pt-BR).
- Todo SQL gerado deve usar `qi()` para identificadores e `ql()` para literais (`src/engine/sql.ts`).
- Mantenha o processamento no navegador: nenhum dado do usuário deve sair da máquina sem uma ação explícita.
- Commits pequenos e descritivos.
