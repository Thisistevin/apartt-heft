# ESTADO — Apartt Heft

Fase: scaffold pronto; implementação em paralelo.

| Tarefa | Escopo (arquivos) | Executor | Status |
|---|---|---|---|
| T01 | Shell do renderer: `src/renderer/src/{App.tsx,components/**,lib/**,styles/**}` | Claude sonnet | em andamento |
| T02 | Editor visual (Excalidraw + board): `src/renderer/src/editors/visual/**` | Claude sonnet | em andamento |
| T03 | Editor Markdown live preview: `src/renderer/src/editors/markdown/**` | Claude sonnet | em andamento |
| T04 | Main: vault + GitHub: `src/main/{vault,github}.ts` | Codex | em andamento |
| T05 | README, cask Homebrew, release | pai | pendente |

Contratos: `src/shared/types.ts` (arquivo + IPC), `src/renderer/src/editors/types.ts` (props dos editores).
