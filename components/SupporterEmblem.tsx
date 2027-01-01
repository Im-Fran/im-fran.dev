// Two hands (the avatar's colors and black shirt) holding Im-Fran's hexagon with a yellow heart:
// thumbs in front, three fingers behind it, under the lower edges.
const FINGERS = 'M132 390 174 356M144 420l56-44M156 448l68-48'

const fingers = (
  <>
    {FINGERS.split(/(?=M)/).map((d) => (
      <g key={d} fill="none">
        <path d={d} stroke="#f0506a" strokeWidth="46" />
        <path d={d} stroke="#fde8c4" strokeWidth="30" />
      </g>
    ))}
  </>
)

const thumb = (
  <>
    <path
      d="M70 444c-12-52-8-114 14-154 14-24 48-16 48 12-2 32 2 52 24 60 34 14 50 46 30 82z"
      fill="#fde8c4"
      stroke="#f0506a"
      strokeWidth="8"
    />
    <path d="M132 302c-4 38 2 64 18 86" fill="none" stroke="#f0506a" strokeWidth="7" />
    <path d="M28 530 66 436c44-16 90-10 126 4l-26 90z" fill="#23242b" stroke="#0b0c10" strokeWidth="8" />
  </>
)

const MIRROR = 'matrix(-1 0 0 1 512 0)'

export function SupporterEmblem({ className = 'emblem' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 512 512" aria-hidden="true" strokeLinejoin="round" strokeLinecap="round">
      <g>{fingers}</g>
      <g transform={MIRROR}>{fingers}</g>
      <polygon points="256,30 409,118 409,294 256,382 103,294 103,118" fill="#0f232d" stroke="#35d0ba" strokeWidth="22" />
      <path
        d="M256 300c-40-28-88-64-88-116 0-32 24-54 52-54 16 0 29 9 36 23 7-14 20-23 36-23 28 0 52 22 52 54 0 52-48 88-88 116z"
        fill="#ffd666"
        stroke="#f2a93b"
        strokeWidth="10"
      />
      <path d="M194 184c0-16 12-29 27-30" fill="none" stroke="#fff3c9" strokeWidth="12" />
      <g>{thumb}</g>
      <g transform={MIRROR}>{thumb}</g>
    </svg>
  )
}
