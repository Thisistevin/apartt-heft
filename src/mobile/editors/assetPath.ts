// Deve ser importado ANTES do Excalidraw. O caminho precisa ser absoluto: com './' o Excalidraw
// procura as fontes na raiz do domínio, e a PWA pode estar publicada numa subpasta.
window.EXCALIDRAW_ASSET_PATH = new URL('./', window.location.href).href

export {}
