// Ícones em linha fina (SVG), herdam a cor do texto.
type IconProps = { size?: number }

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
})

export const NextIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M5 5.5v13l9.5-6.5L5 5.5Z" fill="currentColor" stroke="none" />
    <path d="M18.5 5.5v13" />
  </svg>
)

export const VolumeIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 9.5h3l4.5-4v13l-4.5-4H4v-5Z" />
    <path d="M15.5 9a4 4 0 0 1 0 6" />
    <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
  </svg>
)

export const ZoomIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="m15 15 4.5 4.5" />
    <path d="M10.5 8v5M8 10.5h5" />
  </svg>
)

export const ExternalIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M14 5h5v5" />
    <path d="M19 5 10.5 13.5" />
    <path d="M17 14v4a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 5 18V8.5A1.5 1.5 0 0 1 6.5 7h4" />
  </svg>
)

export const PrevIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M19 5.5v13l-9.5-6.5L19 5.5Z" fill="currentColor" stroke="none" />
    <path d="M5.5 5.5v13" />
  </svg>
)

export const PlayIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <path
      d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.5-7.2a.8.8 0 0 0 0-1.4L8.2 4.1a.8.8 0 0 0-1.2.7Z"
      fill="currentColor"
      stroke="none"
    />
  </svg>
)

export const PauseIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none" />
    <rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none" />
  </svg>
)

export const VolumeLowIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 9.5h3l4.5-4v13l-4.5-4H4v-5Z" />
    <path d="M15.5 9a4 4 0 0 1 0 6" />
  </svg>
)

export const MutedIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 9.5h3l4.5-4v13l-4.5-4H4v-5Z" />
    <path d="m16 10 4 4m0-4-4 4" />
  </svg>
)

export const PlaylistIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 6.5h11M4 11.5h11M4 16.5h6" />
    <path d="M17.5 18.5v-7l3-1" />
    <circle cx="16" cy="18.5" r="1.6" />
  </svg>
)

export const CloseIcon = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}>
    <path d="m6.5 6.5 11 11m0-11-11 11" />
  </svg>
)

export const HeartIcon = ({
  size = 20,
  filled = false,
  strokeWidth = 1.6,
}: IconProps & { filled?: boolean; strokeWidth?: number }) => (
  <svg {...base(size)} strokeWidth={strokeWidth} fill={filled ? 'currentColor' : 'none'}>
    {/* Coração de curvas suaves (desenho do conjunto de ícones Lucide, licença ISC). */}
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
  </svg>
)
