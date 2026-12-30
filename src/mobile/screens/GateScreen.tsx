import { IconShare } from '../ui/Icons'
import type { Gate } from '../gate'

const DOWNLOAD = 'https://github.com/Thisistevin/apartt-heft/releases/latest'

/** Telas para quem não está no app instalado. */
export default function GateScreen({ kind }: { kind: Gate }): React.JSX.Element {
  return (
    <main className="hm-app hm-page hm-gate">
      <img className="hm-logo" src="./icons/icon-192.png" alt="" width="88" height="88" />
      <h1>Heft</h1>
      {kind === 'install' ? (
        <>
          <p>No iPhone, o Heft funciona como app, direto da Tela de Início.</p>
          <ol className="hm-steps">
            <li>
              <span>
                Toque em <strong>Compartilhar</strong> <IconShare /> na barra do Safari. Se não aparecer, toque antes em
                <strong> •••</strong>.
              </span>
            </li>
            <li>
              <span>
                Escolha <strong>Adicionar à Tela de Início</strong> e mantenha “Abrir como app web” ligado.
              </span>
            </li>
            <li>
              <span>Abra o Heft pelo ícone novo e conecte o GitHub.</span>
            </li>
          </ol>
          <p className="hm-muted">Conecte só depois de instalar: o app guarda os dados separados do Safari.</p>
        </>
      ) : (
        <>
          <p>Esta versão do Heft é só para iPhone. No computador, use o app de desktop, que abre o vault direto da pasta.</p>
          <a className="hm-btn primary" href={DOWNLOAD} target="_blank" rel="noopener noreferrer">
            Baixar o Heft para desktop
          </a>
        </>
      )}
    </main>
  )
}
