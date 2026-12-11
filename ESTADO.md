# ESTADO — Apartt Heft

Fase: v0.1.0 integrada, testada no app real e empacotada (zip/dmg arm64+x64). Falta publicar (GitHub + tap).

| Tarefa | Escopo (arquivos) | Executor | Status |
|---|---|---|---|
| T01 | Shell do renderer: `src/renderer/src/{App.tsx,components/**,lib/**,styles/**}` | Claude sonnet | integrada |
| T02 | Editor visual (Excalidraw + board): `src/renderer/src/editors/visual/**` | Claude sonnet | integrada |
| T03 | Editor Markdown live preview: `src/renderer/src/editors/markdown/**` | Claude sonnet | integrada |
| T04 | Main: vault + GitHub: `src/main/{vault,github}.ts` | Codex | integrada |
| T05 | README, cask Homebrew, release | pai | pronto, aguardando OK para publicar |

Contratos: `src/shared/types.ts` (arquivo + IPC), `src/renderer/src/editors/types.ts` (props dos editores).

## Verificado (2026-12-11)
- Dev (Electron real via CDP): tela inicial, abrir vault, árvore, abas, Markdown live preview, clique em [[Roteiro]] abre aba, canvas salva no JSON, board, tema claro/escuro, watcher (edição externa recarrega aba e árvore), gitInit+sync local, ghStatus detecta login.
- Empacotado: zip arm64 extraído, quarentena aplicada e removida com `xattr -cr`, assinatura ad-hoc válida, app abre via file:// com fontes e Excalidraw.

## Não verificado
- Login gh real, publicar repo e push (não executados para não criar repos sem OK).
- Arrastar e soltar real com mouse (só eventos sintéticos); build x64 em Mac Intel.
