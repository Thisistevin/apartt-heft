#!/usr/bin/env bash
# Publica uma versão: build -> GitHub Release -> atualiza o cask no tap Homebrew.
# Uso: scripts/release.sh            (usa a versão do package.json)
# Requer: gh autenticado, macOS, Node.
set -euo pipefail

REPO="Thisistevin/apartt-heft"
TAP_REPO="Thisistevin/homebrew-tap"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

VERSION="$(node -p "require('./package.json').version")"
TAG="v$VERSION"
ZIP_ARM="dist/Apartt-Heft-$VERSION-arm64.zip"
ZIP_X64="dist/Apartt-Heft-$VERSION-x64.zip"

echo "==> Build $TAG"
npm run dist

for f in "$ZIP_ARM" "$ZIP_X64"; do
  [ -f "$f" ] || { echo "Faltando: $f"; exit 1; }
done

SHA_ARM="$(shasum -a 256 "$ZIP_ARM" | cut -d' ' -f1)"
SHA_X64="$(shasum -a 256 "$ZIP_X64" | cut -d' ' -f1)"

echo "==> GitHub Release $TAG"
if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  gh release upload "$TAG" --repo "$REPO" --clobber "$ZIP_ARM" "$ZIP_X64" dist/*.dmg
else
  gh release create "$TAG" --repo "$REPO" --title "Apartt Heft $VERSION" \
    --notes "Instale com: \`brew install --cask thisistevin/tap/apartt-heft\`" \
    "$ZIP_ARM" "$ZIP_X64" dist/*.dmg
fi

echo "==> Cask"
CASK="$(sed -e "s/__VERSION__/$VERSION/" -e "s/__SHA_ARM64__/$SHA_ARM/" -e "s/__SHA_X64__/$SHA_X64/" \
  packaging/homebrew/apartt-heft.rb | grep -v '^# ')"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
if ! gh repo view "$TAP_REPO" >/dev/null 2>&1; then
  gh repo create "$TAP_REPO" --public --description "Homebrew tap da Apartt"
fi
gh repo clone "$TAP_REPO" "$TMP/tap" -- --quiet
mkdir -p "$TMP/tap/Casks"
printf '%s\n' "$CASK" > "$TMP/tap/Casks/apartt-heft.rb"
if [ ! -f "$TMP/tap/README.md" ]; then
  printf '# Homebrew tap da Apartt\n\n```sh\nbrew install --cask thisistevin/tap/apartt-heft\n```\n' > "$TMP/tap/README.md"
fi
git -C "$TMP/tap" add -A
git -C "$TMP/tap" commit -qm "apartt-heft $VERSION" || echo "(cask sem mudanças)"
git -C "$TMP/tap" push -q origin HEAD

echo "==> Pronto: brew install --cask thisistevin/tap/apartt-heft"
