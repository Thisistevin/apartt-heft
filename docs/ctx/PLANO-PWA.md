# Plano: Heft no iPhone (PWA) e conflitos de sync

Base: v0.1.3. Decidido com o usuário em 2026-12-30.

## Escopo da primeira versão
- PWA só para iPhone, com build separada. No Safari mostra como instalar; no computador mostra um aviso com link.
- Sem servidor e sem banco: token pessoal do GitHub (fine-grained, um repositório) guardado no aparelho.
- Cache local (IndexedDB); o GitHub é a fonte oficial.
- Markdown: edição completa. Boards: tela cheia, uma lista por vez, "Mover para…".
- Canvas: ver, editar textos existentes e adicionar texto. **Nada além disso.**
- Conflitos no Mac e no iPhone: checar ao abrir, ao voltar ao app e antes de enviar; "Manter as duas" em destaque.
- Commits dizem o aparelho (`Heft-Device`), com nome editável.

## Invariantes
1. Abrir, olhar, dar zoom ou trocar de modo no iPhone nunca altera o arquivo.
2. Nenhuma versão é descartada sem escolha do usuário. Sem force-push.
3. Escolha de conflito vale para o arquivo inteiro e só para a versão remota que o usuário viu.
4. O token só vai para `https://api.github.com`, nunca para log, URL ou mensagem de erro.
5. No Mac, o app só cria commit e envia sozinho em vaults em que o usuário ligou o envio automático
   (a pasta aberta pode ser um repositório de código). Checar e baixar com fast-forward é sempre permitido.

## Tarefas
| Tarefa | Arquivos | Executor | Revisão |
|---|---|---|---|
| T09 motor do PWA | `src/mobile/engine/**`, `tests/**`, `scripts/test.mjs`, `scripts/mock-github.mjs` | Codex | Claude |
| T10 checagem e conflitos no Mac | `src/main/**`, `src/preload/**`, `src/shared/types.ts`, `src/renderer/src/{App.tsx,components,lib,styles}`, `CanvasView.tsx` | Claude | Codex |
| T11 interface do iPhone | `src/mobile/**` (menos `engine/`), `vite.mobile.config.ts`, `src/renderer/src/editors/markdown/**` | Claude | Codex |

Contratos: `src/shared/sync.ts`, `src/mobile/engine/types.ts`, `src/shared/types.ts` (`SyncOptions`, `RemoteCheck`).
