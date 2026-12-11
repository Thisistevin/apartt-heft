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
  - **Visual**
    - **Canvas** — quadro infinito com estética desenhada à mão (formas, setas, texto, imagens, exportar PNG/SVG), feito com a biblioteca open source [Excalidraw](https://github.com/excalidraw/excalidraw).
    - **Board** — listas e cartões estilo kanban com traço à mão: arraste cartões entre listas, etiquetas coloridas, descrição, marcar como feito.
  - **Markdown** — você escreve Markdown e ele já aparece formatado enquanto digita (títulos, negrito, listas, tarefas clicáveis, citações, código, tabelas, imagens). Os marcadores reaparecem só na linha em que está o cursor.
- **Links entre sketches** — escreva `[[Nome do sketch]]` (ou `[[Nome|apelido]]`) no Markdown, nos cartões do board ou como link de um elemento do canvas. Clique para abrir; se ainda não existir, o sketch é criado. Ao digitar `[[` aparecem sugestões do vault.
- **Sync com GitHub nativo** — usa o [GitHub CLI](https://cli.github.com) (`gh`): o app verifica se ele existe, oferece instalar via Homebrew e faz o login pelo navegador. Depois você pode:
  - clonar um repositório seu como vault;
  - publicar o vault atual como repositório novo (privado por padrão);
  - sincronizar (`⌘⇧S`): commit + `pull --rebase` + `push`. Em caso de conflito nada é perdido; o app avisa.
- **Claro e escuro** (`⌘⇧L`), seguindo o sistema por padrão.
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

## Como funciona

1. Ao abrir, escolha **Abrir pasta**, **Criar vault** ou **Conectar GitHub** (para clonar um repositório existente).
2. Crie sketches pelo `+` das abas ou pela barra lateral. Cada um começa no modo Visual; troque para Markdown no cabeçalho do editor.
3. Tudo é salvo automaticamente no disco, meio segundo depois de cada alteração.
4. Para versionar: clique no status do Git no rodapé da barra lateral. Se a pasta ainda não for um repositório, o app oferece **Publicar no GitHub**; se já for, **Sincronizar**.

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
  "version": 1,
  "id": "6f1c…",
  "mode": "visual",
  "visualView": "canvas",
  "markdown": "# Ideias\nVer também [[Roadmap]]",
  "canvas": { "elements": [], "appState": { "viewBackgroundColor": "#ffffff" }, "files": {} },
  "board": {
    "lists": [
      { "id": "…", "title": "A fazer", "cards": [{ "id": "…", "title": "Ler [[Pesquisa]]", "labels": ["#e03131"] }] }
    ]
  },
  "createdAt": "2026-12-11T12:00:00.000Z",
  "updatedAt": "2026-12-11T12:05:00.000Z"
}
```

- `canvas` guarda a cena no formato do Excalidraw (elementos, parte do estado da tela e imagens embutidas).
- Os três conteúdos (canvas, board e markdown) convivem no mesmo arquivo: trocar de modo não apaga nada.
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
| `npm run dist` | Gera `.zip` e `.dmg` (arm64 e x64) em `dist/` |
| `npm run icons` | Regera os ícones a partir do "A" da Apartt (requer Python + Pillow) |

### Estrutura

```
src/
  shared/types.ts        contrato: formato do arquivo + API entre processos
  main/                  processo principal (janela, menu, vault no disco, git/gh)
  preload/               ponte segura window.heft
  renderer/src/
    App.tsx, components/ shell: tela inicial, sidebar, abas, sync
    editors/visual/      canvas (Excalidraw) + board kanban (roughjs)
    editors/markdown/    editor CodeMirror 6 com live preview e [[links]]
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
