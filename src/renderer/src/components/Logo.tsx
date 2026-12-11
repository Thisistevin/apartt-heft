import logoSvg from '../assets/logo.svg?raw'

export default function Logo({ size = 64 }: { size?: number }): React.JSX.Element {
  return (
    <span
      className="logo"
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: logoSvg }}
    />
  )
}
