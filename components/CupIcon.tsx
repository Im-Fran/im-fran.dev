import type { CoffeeSize } from '../shared/coffee'

const SCALE = { small: 0.68, medium: 0.84, large: 1 }

// The site's hexagon with a coffee-colored facet, used on the cup sleeve and the bag label.
function Mark({ y }: { y: number }) {
  return (
    <g transform={`translate(20 ${y})`}>
      <polygon points="0,-5.5 5,-2.75 5,2.75 0,5.5 -5,2.75 -5,-2.75" fill="#17323f" />
      <polygon points="0,-3 2.8,-1.5 0,0 -2.8,-1.5" fill="#ffd666" />
    </g>
  )
}

// Take-away cups that grow with the amount, and a bag of beans for the biggest ones.
export function CoffeeIcon({ size }: { size: CoffeeSize }) {
  return (
    <svg className="cup" width="40" height="48" viewBox="0 0 40 48" aria-hidden="true">
      {size === 'bag' ? (
        <>
          <path d="M8 9h24l4 33a4 4 0 0 1-4 4.5H8A4 4 0 0 1 4 42z" fill="#f2a93b" />
          <path d="M9 1h22l1 8H8z" fill="#ffd666" />
          <path d="M8 9h24" stroke="#c97b1a" strokeWidth="2.5" />
          <rect x="10" y="16" width="20" height="18" rx="4" fill="#f4fbfa" />
          <Mark y={25} />
          <g fill="#17323f">
            <ellipse cx="14" cy="40" rx="2.4" ry="3.2" transform="rotate(35 14 40)" />
            <ellipse cx="26" cy="40" rx="2.4" ry="3.2" transform="rotate(-35 26 40)" />
          </g>
          <path d="M12.5 42l3-4M24.5 38l3 4" stroke="#f2a93b" strokeWidth="1" />
        </>
      ) : (
        // Scaled from the bottom centre so every cup stands on the same line.
        <g transform={`translate(20 46) scale(${SCALE[size]}) translate(-20 -46)`}>
          <path d="M7 12h26l-3.2 31a3 3 0 0 1-3 2.7H13.2a3 3 0 0 1-3-2.7z" fill="#f4fbfa" />
          <rect x="4" y="8" width="32" height="6" rx="2" fill="#35d0ba" />
          <path d="M9 3.5A2.5 2.5 0 0 1 11.5 1h17A2.5 2.5 0 0 1 31 3.5L32 8H8z" fill="#35d0ba" />
          <path d="M8.4 22h23.2l-1.4 14H9.8z" fill="#f2a93b" />
          <Mark y={29} />
        </g>
      )}
    </svg>
  )
}
