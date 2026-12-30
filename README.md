<p align="center">
  <img src="build/icon.png" width="128" alt="Apartt Heft" />
</p>

<h1 align="center">Apartt Heft</h1>

<p align="center">
  Sketches desenhados à mão, boards estilo kanban e notas em Markdown,<br/>
  tudo salvo como JSON numa pasta sua, com sync pelo GitHub.
</p>

<p align="center">
  <a href="#instalação">Instalação</a> ·
  <a href="#como-funciona">Como funciona</a> ·
  <a href="#formato-dos-arquivos">Formato</a> ·
  <a href="#desenvolvimento">Desenvolvimento</a> ·
  <a href="#licença">Licença</a>
</p>

---

**Heft** (do alemão, "caderno") é um app desktop open source da Apartt para pensar no papel, só que no computador. Sem conta, sem servidor, sem banco de dados: você abre uma pasta (um *vault*, como no Obsidian) e cada sketch vira um arquivo `.heft.json` legível dentro dela. Se quiser, essa pasta vira um repositório no seu GitHub e o botão **Sincronizar** faz o resto.

## Recursos

- **Vault em pasta** — abra qualquer pasta ou crie uma nova. Subpastas aparecem na barra lateral; criar, renomear, mover (arrastar) e excluir (vai para a Lixeira).
- **Abas como no navegador** — cada sketch abre numa aba; reordene arrastando, `⌘T` nova, `⌘W` fecha, `⌃Tab` alterna. As abas abertas voltam quando você reabre o app.
- **Dois modos por sketch** (`⌘E` alterna), no mesmo arquivo:
  - **Visual** — quadro infinito com estética desenhada à mão (formas, setas, texto, imagens, exportar PNG/SVG), feito com a biblioteca open source [Excalidraw](https://github.com/excalidraw/excalidraw). **Boards kanban são elementos do canvas**: insira quantos quiser, mova, redimensione e dê zoom junto com o resto do desenho. Listas e cartões com cantos arredondados, arrastar e soltar, etiquetas, descrição e marcar como feito.
  - **Markdown** — você escreve Markdown e ele já aparece formatado enquanto digita (títulos, negrito, listas, tarefas clicáveis, citações, código, tabelas, imagens). Os marcadores reaparecem só na linha em que está o cursor.
- **Tabelas como grade** — no Markdown, tabelas aparecem formatadas (cabeçalho, bordas, alinhamento das colunas). Clique nela para editar o texto; ao sair, volta a grade.
- **Cores em tudo** — uma paleta padrão (cinza, vermelho, rosa, uva, violeta, azul, ciano, verde-água, verde, amarelo, laranja) com preenchimento semitransparente, como no Excalidraw:
  - no canvas, pelo painel de estilo de cada elemento;
  - no board, por lista e por cartão;
  - no Markdown, selecione um trecho e escolha a cor na barra flutuante (ou pinte o bloco inteiro).
- **Fontes misturáveis** — À mão (Excalifont), Comum (Nunito) e Terminal (Comic Shanns). Cada arquivo tem sua fonte padrão, e dá para trocar a fonte de um texto do canvas, de um board, de um cartão ou de um trecho do Markdown.
- **Temas** — claro/escuro (`⌘⇧L`) e cores de destaque da interface (Apartt — bege-marrom, o padrão —, Violeta, Azul, Verde-água, Verde, Laranja, Rosa, Grafite), além da fonte padrão do app (à mão ou comum), na engrenagem da barra de abas.
- **Links entre sketches** — escreva `[[Nome do sketch]]` (ou `[[Nome|apelido]]`) no Markdown, nos cartões do board ou como link de um elemento do canvas. Clique para abrir; se ainda não existir, o sketch é criado. Ao digitar `[[` aparecem sugestões do vault.
- **Sync com GitHub nativo** — usa o [GitHub CLI](https://cli.github.com) (`gh`): o app verifica se ele existe, oferece instalar via Homebrew e faz o login pelo navegador. Depois você pode:
  - clonar um repositório seu como vault;
  - publicar o vault atual como repositório novo (privado por padrão);
  - sincronizar (`⌘⇧S`): commit, junção com o que veio do GitHub e `push`. O app confere o GitHub ao abrir e ao voltar para ele. Se o mesmo arquivo mudou em dois aparelhos, você escolhe: manter as duas versões, a deste Mac ou a do GitHub.
- **Arquivos `.md` comuns** — jogue qualquer `.md` no vault: ele aparece na árvore (com a etiqueta `md`) e abre no editor Markdown, com links `[[...]]`, cores e destaques. Ele é gravado como Markdown puro, então não vira canvas. O **Aa** escolhe a fonte de cada `.md`; essa escolha fica nas preferências do app (não vai no arquivo nem no sync).
- **`AGENTS.md` para agentes de IA** — todo vault novo ganha um `AGENTS.md` que ensina Codex, Claude, Cursor e outros agentes a escrever notas, sketches, desenhos e boards no formato do Heft. Se o vault já tiver um `AGENTS.md`, o app não mexe nele. O `AGENTS.md` não aparece na árvore do app (edite-o em outro editor).
- **Sem login, sem banco** — preferências e abas ficam no `localStorage` do app; seus dados ficam só nos arquivos.

## Instalação

### Homebrew (macOS)

```bash
brew install --cask thisistevin/tap/apartt-heft
```

O app ainda não é assinado/notarizado pela Apple. O cask roda `xattr -cr` no `Apartt Heft.app` depois de instalar, para o macOS não bloquear a abertura. Se você baixou o `.zip`/`.dmg` manualmente pela página de [Releases](https://github.com/Thisistevin/apartt-heft/releases), rode uma vez:

```bash
xattr -cr "/Applications/Apartt Heft.app"
```

Atualizar e remover:

```bash
brew upgrade --cask apartt-heft
```

```bash
brew uninstall --cask --zap apartt-heft
```

### A partir do código

Requer Node.js 20+.

```bash
git clone https://github.com/Thisistevin/apartt-heft.git && cd apartt-heft && npm install && npm run dev
```

## Heft no iPhone (PWA)

Uma versão web instalável, só para iPhone e iPad, que abre os vaults que já estão no GitHub. Não há servidor nem conta do Heft: o aparelho fala direto com a API do GitHub.

- **O que dá para fazer:** ler e editar notas Markdown, usar os boards em tela cheia (uma lista por vez) e, no canvas, ver o desenho, editar os textos que existem e adicionar texto. Desenhar continua no Mac.
- **Offline:** o que já foi baixado abre e pode ser editado sem internet; o envio acontece quando a conexão volta.
- **Conflitos:** as mesmas três escolhas do Mac, com o nome do aparelho que mudou o arquivo. Cada commit registra o aparelho (`Heft-Device`).

### Instalar

1. No Safari, abra o endereço onde o Heft foi publicado, toque em **Compartilhar** (no iOS 26, dentro de **•••**) e em **Adicionar à Tela de Início**.
2. Abra pelo ícone e siga os passos para criar um [token fine-grained](https://github.com/settings/personal-access-tokens/new) do GitHub, só com o repositório do vault e **Contents: Read and write**.
3. Cole o token no app. Ele fica guardado apenas naquele aparelho; para cortar o acesso, revogue-o no GitHub.

### Publicar

`npm run mobile:build` gera uma pasta estática em `out/mobile`, que serve em qualquer hospedagem HTTPS. Use um domínio só do Heft: outros sites no mesmo domínio poderiam ler o token.

## Como funciona

1. Ao abrir, escolha **Abrir pasta**, **Criar vault** ou **Conectar GitHub** (para clonar um repositório existente).
2. Crie sketches pelo `+` das abas ou pela barra lateral. Cada um começa no modo Visual; troque para Markdown no cabeçalho do editor, onde também fica a fonte do arquivo (Aa).
3. No canvas, use o botão **Board** para inserir um kanban dentro do desenho.
4. Tudo é salvo automaticamente no disco, meio segundo depois de cada alteração.
5. Para versionar: clique no status do Git no rodapé da barra lateral. Se a pasta ainda não for um repositório, o app oferece **Publicar no GitHub**; se já for, **Sincronizar**.

### Atalhos

| Ação | macOS | Windows/Linux |
|---|---|---|
| Novo sketch / nova aba | `⌘N` / `⌘T` | `Ctrl+N` / `Ctrl+T` |
| Nova pasta | `⌘⇧N` | `Ctrl+Shift+N` |
| Fechar aba | `⌘W` | `Ctrl+W` |
| Próxima / anterior aba | `⌃Tab` / `⌃⇧Tab` | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| Alternar Visual / Markdown | `⌘E` | `Ctrl+E` |
| Mostrar/ocultar barra lateral | `⌘\` | `Ctrl+\` |
| Tema claro/escuro | `⌘⇧L` | `Ctrl+Shift+L` |
| Abrir pasta | `⌘O` | `Ctrl+O` |
| Sincronizar com GitHub | `⌘⇧S` | `Ctrl+Shift+S` |

## Formato dos arquivos

Cada sketch é um arquivo `Nome.heft.json` (UTF‑8, indentado, bom para diffs no Git). O nome do arquivo é o título usado nos `[[links]]`.

```json
{
  "type": "apartt-heft",
  "version": 2,
  "id": "6f1c…",
  "mode": "visual",
  "font": "hand",
  "markdown": "# Ideias\nVer também [[Roteiro]] e <span data-color=\"blue\">isto em azul</span>",
  "canvas": {
    "elements": [{ "type": "embeddable", "link": "heft-board://b1", "x": 0, "y": 0, "width": 900, "height": 420 }],
    "appState": { "viewBackgroundColor": "#ffffff" },
    "files": {}
  },
  "boards": {
    "b1": {
      "title": "Lançamento",
      "lists": [
        { "id": "…", "title": "A fazer", "color": "blue", "cards": [{ "id": "…", "title": "Ler [[Pesquisa]]", "color": "yellow" }] }
      ]
    }
  },
  "createdAt": "2026-12-11T12:00:00.000Z",
  "updatedAt": "2026-12-11T12:05:00.000Z"
}
```

- `canvas` guarda a cena no formato do Excalidraw (elementos, parte do estado da tela e imagens embutidas). Cada board é um elemento `embeddable` cujo `link` é `heft-board://<id>`, e o conteúdo dele fica em `boards[id]`.
- `font` é a fonte padrão do arquivo (`hand`, `sans` ou `mono`); sem ela vale a do app. Cores usam as chaves da paleta (`src/shared/palette.ts`).
- No Markdown, cor e fonte de trechos usam HTML inline (`<span data-color="…" data-font="…">`), que continua legível no GitHub.
- Canvas e Markdown convivem no mesmo arquivo: trocar de modo não apaga nada. Arquivos da versão 1 (board separado) são migrados automaticamente.
- Pastas e arquivos que começam com `.` (como `.git`) não aparecem na barra lateral.

## Desenvolvimento

```bash
npm install
```

```bash
npm run dev
```

| Script | O que faz |
|---|---|
| `npm run dev` | App em modo desenvolvimento com hot reload |
| `npm run typecheck` | Checagem de tipos (main + renderer) |
| `npm run build` | Compila para `out/` |
| `npm test` | Testes de sync e da versão do iPhone |
| `npm run mobile:dev` | Versão do iPhone em desenvolvimento (`?dev` abre no computador) |
| `npm run mobile:mock` | GitHub falso em `localhost:8787`, para testar sem token real |
| `npm run mobile:build` | Gera a versão do iPhone em `out/mobile` |
| `npm run dist` | Gera `.zip` e `.dmg` (arm64 e x64) em `dist/` |
| `npm run icons` | Regera os ícones a partir do "A" da Apartt (requer Python + Pillow) |

### Estrutura

```
src/
  shared/types.ts        contrato: formato do arquivo + API entre processos
  shared/palette.ts      paleta de cores, temas de destaque e fontes
  main/                  processo principal (janela, menu, vault no disco, git/gh)
  preload/               ponte segura window.heft
  renderer/src/
    App.tsx, components/ shell: tela inicial, sidebar, abas, sync
    editors/visual/      canvas (Excalidraw) com boards kanban embutidos
    editors/markdown/    editor CodeMirror 6 com live preview e [[links]]
  mobile/                versão do iPhone: engine/ (sync pela API do GitHub) e interface
packaging/homebrew/      cask do Homebrew
scripts/                 ícones e release
```

Tecnologias: Electron, electron-vite, React 19, TypeScript, Excalidraw, Rough.js, CodeMirror 6.

### Publicar uma versão

1. Atualize `version` no `package.json`.
2. Rode `scripts/release.sh`. Ele gera os builds, cria o GitHub Release com os `.zip`/`.dmg` e atualiza `Casks/apartt-heft.rb` no tap [`Thisistevin/homebrew-tap`](https://github.com/Thisistevin/homebrew-tap) com a versão e os `sha256` corretos.

## Contribuindo

Issues e pull requests são bem-vindos. Antes de abrir um PR, rode `npm run typecheck` e `npm run build`. Mudanças no formato `.heft.json` precisam continuar lendo arquivos antigos (`parseDocument` em `src/shared/types.ts`).

## Licença

[MIT](LICENSE) © Apartt. O editor de canvas usa o [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT). "Apartt" e o logotipo "A" são marcas da Apartt.
