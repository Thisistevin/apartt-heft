# ESTADO — Apartt Heft

Fase: v0.1.0 + rodada 2 (cores, accent Apartt, fontes, board dentro do canvas) integrada, testada e reempacotada. Publicado: github.com/Thisistevin/apartt-heft (release v0.1.0) e tap Thisistevin/homebrew-tap; `brew install --cask thisistevin/tap/apartt-heft` testado.

| Tarefa | Escopo (arquivos) | Executor | Status |
|---|---|---|---|
| T01 | Shell do renderer: `src/renderer/src/{App.tsx,components/**,lib/**,styles/**}` | Claude sonnet | integrada |
| T02 | Editor visual (Excalidraw + board): `src/renderer/src/editors/visual/**` | Claude sonnet | integrada |
| T03 | Editor Markdown live preview: `src/renderer/src/editors/markdown/**` | Claude sonnet | integrada |
| T04 | Main: vault + GitHub: `src/main/{vault,github}.ts` | Codex | integrada |
| T06 | Shell: accent, configurações, fonte do app e por arquivo | Claude sonnet | integrada |
| T07 | Board como elemento do canvas, cores, cantos arredondados | Claude sonnet | integrada |
| T08 | Markdown: cor/fonte por trecho e bloco, ==destaque== | Claude sonnet | integrada |
| T09 | Motor do PWA: `src/mobile/engine/**`, testes, GitHub falso | Codex | integrada |
| T10 | Mac: checagem do GitHub, conflitos, aparelho no commit | Claude | integrada |
| T11 | Interface do iPhone e build do PWA | Claude | integrada |
| T05 | README, cask Homebrew, release | pai | publicado |

Contratos: `src/shared/types.ts` (arquivo + IPC), `src/renderer/src/editors/types.ts` (props dos editores).

## Verificado (2026-12-11)
- Dev (Electron real via CDP): tela inicial, abrir vault, árvore, abas, Markdown live preview, clique em [[Roteiro]] abre aba, canvas salva no JSON, board, tema claro/escuro, watcher (edição externa recarrega aba e árvore), gitInit+sync local, ghStatus detecta login.
- Empacotado: zip arm64 extraído, quarentena aplicada e removida com `xattr -cr`, assinatura ad-hoc válida, app abre via file:// com fontes e Excalidraw.

## Não verificado
- Login gh real, publicar repo e push (não executados para não criar repos sem OK).
- Arrastar e soltar real com mouse (só eventos sintéticos); build x64 em Mac Intel.

## Rodada 2 — verificado (2026-12-11)
- Dev: markdown com span azul, fonte terminal, ==destaque==, bloco verde/laranja; migração v1→v2 (board antigo virou embeddable no canvas, `board` legado removido do JSON); botão Board insere board com listas azul/amarelo/verde semitransparentes; tema claro e escuro; accent Apartt (#7a6650 / #cdbb9c) na UI e na UI do Excalidraw.
- Empacotado (file://): 2 boards renderizados, accent Apartt, fontes carregadas.
- Limitações conhecidas: board novo entra no centro da viewport (pode sobrepor outro); contorno de seleção do Excalidraw continua violeta (desenhado no canvas); exportar imagem mostra o board como placeholder; ativar edição do board exige duplo clique.

## Rodada PWA iPhone (2026-12-30): local, sem push nem hospedagem
Plano em `docs/ctx/PLANO-PWA.md`; decisões das revisões em `docs/ctx/tarefas/T10.md` e `T11.md`.

Verificado:
- Typecheck e builds (Mac e iPhone) limpos; testes 67/67 (iPhone, compartilhados e GitHub falso) e 20/20 (Mac).
- Simulador iPhone 16e, iOS 26, com o GitHub falso: portão no Safari, instalar, abrir como app, conectar, Markdown com teclado, conflito real com "Manter as duas", editar e adicionar texto no canvas, cartão digitado e não confirmado salvo ao sair do app.
- Build de produção instalada abre com o servidor fora do ar (até a tela de conectar).
- App do Mac abre em Electron com perfil vazio, sem erros.

Não verificado:
- GitHub real, nos dois lados; iPhone físico; gesto de voltar do iOS; editar offline com vault conectado e enviar depois.
- Painel de conflito do Mac dentro do Electron (só testes e navegador).
