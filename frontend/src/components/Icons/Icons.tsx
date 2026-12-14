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

export const HeartIcon = ({ size = 20, filled = false }: IconProps & { filled?: boolean }) => (
  <svg {...base(size)} fill={filled ? 'currentColor' : 'none'}>
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
  </svg>
)
