// Ícones que só o PWA usa; os demais vêm de @renderer/components/Icons.
function Svg({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export const IconBack = (): React.JSX.Element => (
  <Svg>
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </Svg>
)
export const IconMore = (): React.JSX.Element => (
  <Svg>
    <circle cx="5" cy="12" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
  </Svg>
)
export const IconShare = (): React.JSX.Element => (
  <Svg>
    <path d="M12 15V3.5M8 7l4-3.8L16 7M7 10.5H5.5v10h13v-10H17" />
  </Svg>
)
export const IconLink = (): React.JSX.Element => (
  <Svg>
    <path d="M6 4H4v16h2M18 4h2v16h-2M10 4H8v16h2M14 4h2v16h-2" />
  </Svg>
)
export const IconList = (): React.JSX.Element => (
  <Svg>
    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
  </Svg>
)
export const IconTask = (): React.JSX.Element => (
  <Svg>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="m8.5 12 2.5 2.5 5-5.5" />
  </Svg>
)
