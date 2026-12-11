// Conteúdo do AGENTS.md criado em cada vault novo. Ensina agentes de IA (Codex, Claude,
// Cursor...) a escrever notas e sketches que o Apartt Heft abre sem perder nada.
// Mantenha em sincronia com o formato em src/shared/types.ts e src/shared/palette.ts.

export const AGENTS_FILE = 'AGENTS.md'

export const AGENTS_GUIDE = `# AGENTS.md — como escrever neste vault do Apartt Heft

Esta pasta é um **vault do [Apartt Heft](https://github.com/Thisistevin/apartt-heft)**: um app local de
sketches desenhados à mão, boards kanban e notas Markdown. Não há banco de dados: **cada arquivo da
pasta é a fonte da verdade**. Se você é um agente de IA, siga este guia para criar e editar arquivos
que o Heft abre sem erro. O app recarrega sozinho quando um arquivo muda no disco.

## Tipos de arquivo

| Extensão | O que é | Abre como |
|---|---|---|
| \`*.md\` | Nota em Markdown puro | Só no editor Markdown (sem canvas) |
| \`*.heft.json\` | Sketch do Heft (JSON) | Modo Visual (canvas + boards) **ou** Markdown |

- O **nome do arquivo é o título**: \`Projetos/Roteiro.heft.json\` aparece como "Roteiro" na pasta "Projetos".
- Outros arquivos (imagens, PDFs...) ficam na pasta, mas não aparecem na árvore do app.
- Pastas são pastas normais. Não mexa em \`.git/\`.
- Para uma nota de texto simples, prefira \`.md\`. Use \`.heft.json\` quando precisar de desenho ou board.

## Links entre arquivos

Use \`[[Título]]\` (sem extensão) para citar outro arquivo do vault: \`[[Roteiro]]\`,
\`[[Projetos/Roteiro]]\`, \`[[Roteiro|texto do link]]\`. A busca ignora maiúsculas. Clicar num link para
um arquivo que não existe cria um sketch novo com esse nome. No canvas, ponha o link no campo
\`link\` do elemento: \`"link": "[[Roteiro]]"\`.

## Markdown (em \`.md\` e no campo \`markdown\` dos sketches)

Markdown comum (GFM: títulos, listas, \`- [ ]\` tarefas, tabelas, código). Extras do Heft:

- \`==texto==\` → destaque.
- \`<span data-color="blue">texto</span>\` → cor de um trecho (numa linha só).
- \`<span data-font="mono">texto</span>\` → fonte de um trecho; combine: \`data-color="red" data-font="hand"\`.
- Cor de um bloco inteiro (parágrafo ou título): comentário no **fim da linha**: \`## Metas <!-- color:green -->\`.

Cores válidas (\`ColorKey\`): \`gray red pink grape violet blue cyan teal green yellow orange\`.
Fontes válidas (\`FontKey\`): \`hand\` (à mão), \`sans\` (comum), \`mono\` (terminal).

## Formato \`.heft.json\` (versão 2)

JSON com indentação de 2 espaços e \`\\n\` no fim. Esqueleto mínimo válido:

\`\`\`json
{
  "type": "apartt-heft",
  "version": 2,
  "id": "3f1c2a9e-5b7d-4c11-9a0e-2d6f8b4e7c10",
  "mode": "visual",
  "markdown": "",
  "canvas": { "elements": [], "appState": {}, "files": {} },
  "boards": {},
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
\`\`\`

| Campo | Regra |
|---|---|
| \`type\`, \`version\` | Sempre \`"apartt-heft"\` e \`2\`. |
| \`id\` | UUID v4 novo para cada arquivo. Não copie de outro arquivo. |
| \`mode\` | \`"visual"\` (abre no canvas) ou \`"markdown"\` (abre no texto). Os dois conteúdos coexistem. |
| \`font\` | Opcional: \`"hand"\`, \`"sans"\` ou \`"mono"\`. Ausente = padrão do app. |
| \`markdown\` | Texto Markdown do modo Markdown (string com \`\\n\`). |
| \`canvas\` | Cena do Excalidraw: \`elements\`, \`appState\`, \`files\`. |
| \`boards\` | Boards kanban, por id (veja abaixo). |
| \`createdAt\`, \`updatedAt\` | ISO 8601. Atualize \`updatedAt\` ao editar. |

Ao editar um arquivo existente: **leia, altere só o que precisa e preserve os outros campos**,
inclusive os que você não conhece.

## Canvas (elementos do Excalidraw)

\`canvas.elements\` é a lista de elementos do Excalidraw. O app completa os campos que faltarem ao
abrir, então um elemento pode ser curto. Cada um precisa de \`id\` único (string), \`type\`, \`x\`, \`y\`,
\`width\` e \`height\`. Tipos: \`rectangle\`, \`ellipse\`, \`diamond\`, \`text\`, \`arrow\`, \`line\`, \`freedraw\`.

\`\`\`json
{
  "id": "caixa-1", "type": "rectangle",
  "x": 0, "y": 0, "width": 240, "height": 120,
  "strokeColor": "#1c7ed6", "backgroundColor": "rgba(28, 126, 214, 0.16)",
  "fillStyle": "solid", "strokeWidth": 2, "roughness": 1,
  "roundness": { "type": 3 }
}
\`\`\`

\`\`\`json
{
  "id": "titulo-1", "type": "text",
  "x": 20, "y": 40, "width": 200, "height": 25,
  "text": "Ideia principal", "originalText": "Ideia principal",
  "fontSize": 20, "fontFamily": 5, "textAlign": "left", "verticalAlign": "top",
  "strokeColor": "#1e1e1e", "link": "[[Roteiro]]"
}
\`\`\`

- **Fontes do canvas** (\`fontFamily\`): \`5\` = à mão, \`6\` = comum, \`8\` = terminal.
- **Cores**: traço sólido com a cor base; preenchimento semitransparente (alfa 0.16) da mesma cor.

| Cor | Base | Preenchimento |
|---|---|---|
| gray | \`#868e96\` | \`rgba(134, 142, 150, 0.16)\` |
| red | \`#e03131\` | \`rgba(224, 49, 49, 0.16)\` |
| pink | \`#d6336c\` | \`rgba(214, 51, 108, 0.16)\` |
| grape | \`#ae3ec9\` | \`rgba(174, 62, 201, 0.16)\` |
| violet | \`#7048e8\` | \`rgba(112, 72, 232, 0.16)\` |
| blue | \`#1c7ed6\` | \`rgba(28, 126, 214, 0.16)\` |
| cyan | \`#1098ad\` | \`rgba(16, 152, 173, 0.16)\` |
| teal | \`#0ca678\` | \`rgba(12, 166, 120, 0.16)\` |
| green | \`#37b24d\` | \`rgba(55, 178, 77, 0.16)\` |
| yellow | \`#f59f00\` | \`rgba(245, 159, 0, 0.16)\` |
| orange | \`#f76707\` | \`rgba(247, 103, 7, 0.16)\` |

- Texto dentro de uma forma: no texto, \`"containerId": "<id da forma>"\`; na forma,
  \`"boundElements": [{ "type": "text", "id": "<id do texto>" }]\`.
- Seta ligando formas: \`"type": "arrow"\`, \`"points": [[0, 0], [dx, dy]]\`, e opcionalmente
  \`"startBinding": { "elementId": "caixa-1", "focus": 0, "gap": 4 }\` / \`"endBinding"\`.
- Deixe uns 40 px de espaço entre elementos para não sobrepor.

## Boards (kanban dentro do canvas)

Um board é um quadro de listas e cartões que vive **dentro do canvas**. Os dados ficam em \`boards\`:

\`\`\`json
"boards": {
  "b-roadmap": {
    "title": "Roadmap",
    "font": "hand",
    "lists": [
      { "id": "l-1", "title": "A fazer", "color": "blue", "cards": [
        { "id": "c-1", "title": "Escrever o roteiro", "description": "Markdown aqui", "color": "yellow",
          "labels": ["#e03131"], "done": false, "font": "sans" }
      ]},
      { "id": "l-2", "title": "Fazendo", "color": "yellow", "cards": [] },
      { "id": "l-3", "title": "Feito", "color": "green", "cards": [] }
    ]
  }
}
\`\`\`

- Ids de board, lista e cartão: strings únicas no arquivo.
- \`color\` (lista e cartão) usa os nomes de cor acima; \`labels\` são cores hex livres.
- **Posicionar no canvas**: o jeito mais simples é só adicionar o board em \`boards\`. Ao abrir, o
  Heft cria o elemento dele abaixo do conteúdo existente. Para escolher a posição, adicione também
  um elemento \`embeddable\` com \`link\` = \`heft-board://<id do board>\`:

\`\`\`json
{
  "id": "el-roadmap", "type": "embeddable",
  "x": 0, "y": 200, "width": 960, "height": 560,
  "link": "heft-board://b-roadmap",
  "strokeColor": "transparent", "backgroundColor": "transparent",
  "roundness": { "type": 3, "value": 18 }
}
\`\`\`

- Um board só aparece se tiver dados em \`boards\`; um elemento apagado (\`"isDeleted": true\`) faz o
  app descartar os dados do board ao salvar.

## Checklist antes de terminar

1. O JSON é válido (\`node -e "JSON.parse(require('fs').readFileSync(process.argv[1]))" arquivo.heft.json\`).
2. \`type\`, \`version\`, \`id\` (UUID novo), \`mode\`, \`markdown\`, \`canvas\` e \`boards\` presentes.
3. Ids únicos dentro do arquivo; links \`[[...]]\` apontam para títulos que existem (ou serão criados).
4. Nada fora do vault foi alterado; \`.git/\` intocado. Sincronizar com o GitHub é o botão de sync do app.

> Este arquivo foi criado pelo Apartt Heft ao criar o vault. Ele não aparece na árvore do app.
> Pode editar à vontade: o app não o sobrescreve.
`
