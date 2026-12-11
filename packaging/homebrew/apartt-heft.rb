# Cask do Apartt Heft. Fonte da verdade; scripts/release.sh copia este arquivo
# (com versão e sha256 preenchidos) para o tap github.com/Thisistevin/homebrew-tap.
cask "apartt-heft" do
  arch arm: "arm64", intel: "x64"

  version "__VERSION__"
  sha256 arm:   "__SHA_ARM64__",
         intel: "__SHA_X64__"

  url "https://github.com/Thisistevin/apartt-heft/releases/download/v#{version}/Apartt-Heft-#{version}-#{arch}.zip"
  name "Apartt Heft"
  desc "Sketches desenhados à mão, boards kanban e notas Markdown num vault local"
  homepage "https://github.com/Thisistevin/apartt-heft"

  depends_on macos: ">= :big_sur"

  app "Apartt Heft.app"

  # O app é open source e não é assinado/notarizado pela Apple.
  # Removemos os atributos estendidos (quarentena) para o Gatekeeper não bloquear a abertura.
  postflight do
    system_command "/usr/bin/xattr",
                   args:         ["-cr", "#{appdir}/Apartt Heft.app"],
                   must_succeed: false
  end

  zap trash: [
    "~/Library/Application Support/Apartt Heft",
    "~/Library/Preferences/com.apartt.heft.plist",
    "~/Library/Saved Application State/com.apartt.heft.savedState",
  ]
end
