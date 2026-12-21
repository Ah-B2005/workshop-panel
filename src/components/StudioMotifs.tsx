import { useId } from 'react'

/**
 * Mechanically synchronized 10-second layer-by-layer isometric 3D-printer centerpiece (`viewBox="0 0 280 185"`).
 *
 * Nested SVG rig guarantees zero desync:
 * - Closed rigid gantry frame (twin Z-axis guide rails + sleek top horizontal crossbeam)
 * - Heated 30° isometric build plate + 5 stepped geometric layers (`L1..L5`, exact `dy = -7px` offsets)
 * - Parent `<g className="printer-z-gantry">` steps upward at exact lockstep percentages with `L1..L5`
 * - Child `<g className="printer-x-carriage">` carries the nozzle + amber bead across each active layer plane
 */
/**
 * 5-layer parametric isometric turbine / twisted architectural gear layers.
 * Each tooth ring rotates slightly around its isometric axis for an unmistakable 3D-printed engineering silhouette.
 */
function buildGearPath(cx: number, cy: number, outerR: number, innerR: number, teeth: number, twistRad: number): string {
  const pts: string[] = []
  const steps = teeth * 2
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2 + twistRad
    const r = i % 2 === 0 ? outerR : innerR
    const x = cx + Math.cos(a) * r
    // 30° isometric vertical squash
    const y = cy + Math.sin(a) * (r * 0.46)
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
  }
  return `${pts.join(' ')}Z`
}

const TURBINE_LAYERS = [
  { n: 1, y: 132, outerR: 48, innerR: 38, twist: 0 },
  { n: 2, y: 125, outerR: 45, innerR: 35, twist: 0.14 },
  { n: 3, y: 118, outerR: 42, innerR: 32, twist: 0.28 },
  { n: 4, y: 111, outerR: 39, innerR: 29, twist: 0.42 },
  { n: 5, y: 104, outerR: 36, innerR: 26, twist: 0.56 },
] as const

export function HeroWireframeMotif({ variant = 'hero' }: { variant?: 'hero' | 'login' }) {
  const uid = useId().replace(/:/g, '')
  const isLogin = variant === 'login'

  return (
    <div
      aria-hidden="true"
      className={
        isLogin
          ? 'pointer-events-none relative mx-auto flex aspect-[280/185] w-full max-w-[520px] select-none items-center justify-center'
          : 'pointer-events-none relative hidden h-[170px] w-[268px] shrink-0 select-none md:flex md:items-center md:justify-center lg:h-[180px] lg:w-[294px]'
      }
    >
      <svg viewBox="0 0 280 185" fill="none" className="h-full w-full overflow-visible">
        <defs>
          <linearGradient id={`${uid}-beam`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--motif-plate-edge)" stopOpacity="0.85" />
            <stop offset="50%" stopColor="var(--motif-gantry)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--motif-plate-edge)" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id={`${uid}-scan`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--motif-accent)" stopOpacity="0" />
            <stop offset="50%" stopColor="var(--motif-accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--motif-accent)" stopOpacity="0" />
          </linearGradient>
          <clipPath id={`${uid}-zone`}>
            <rect x="44" y="34" width="192" height="128" rx="4" />
          </clipPath>
        </defs>

        {/* Ambient build-plate shadow */}
        <path d="M140 168 42 122 140 76 238 122Z" fill="var(--motif-shadow)" />

        {/* Subtle heated bed glow perimeter (brightens on hero card hover) */}
        <path
          d="M140 160 46 116 140 72 234 116Z"
          stroke="var(--motif-amber)"
          strokeWidth="2.5"
          strokeOpacity="0.45"
          className="printer-bed-glow"
        />

        {/* Twin vertical Z-axis guide rails + miniature millimeter ruler ticks */}
        <g stroke="var(--motif-rail)" strokeWidth="2.4" strokeLinecap="round">
          <path d="M56 112V31" />
          <path d="M224 112V31" />
        </g>
        <g stroke="var(--motif-stroke)" strokeWidth="0.8" strokeOpacity="0.4">
          {[42, 50, 58, 66, 74, 82, 90, 98, 106].map((ry, i) => (
            <path key={ry} d={`M${i % 2 === 0 ? 49.5 : 51.5} ${ry}H54.5M225.5 ${ry}H${i % 2 === 0 ? 230.5 : 228.5}`} />
          ))}
        </g>
        <g stroke="var(--motif-stroke)" strokeWidth="0.9" strokeDasharray="3 4" strokeOpacity="0.45">
          <path d="M56 112V31" />
          <path d="M224 112V31" />
        </g>

        {/* Closed top gantry crossbeam connecting twin Z-axis guide rails */}
        <rect
          x="52"
          y="27.5"
          width="176"
          height="6"
          rx="2.5"
          fill={`url(#${uid}-beam)`}
          fillOpacity="0.22"
          stroke="var(--motif-gantry)"
          strokeWidth="1.25"
        />
        <line x1="64" y1="30.5" x2="216" y2="30.5" stroke="var(--motif-accent)" strokeWidth="0.85" strokeOpacity="0.45" />
        {/* Machined corner brackets / tie-caps */}
        <g fill="var(--motif-plate)" stroke="var(--motif-gantry)" strokeWidth="1.2">
          <rect x="50" y="26.5" width="11" height="8" rx="2" />
          <rect x="219" y="26.5" width="11" height="8" rx="2" />
        </g>
        <g fill="var(--motif-accent)" fillOpacity="0.7">
          <circle cx="55.5" cy="30.5" r="1.2" />
          <circle cx="224.5" cy="30.5" r="1.2" />
        </g>

        {/* Subtle optical scan sheen inside build zone (login showcase stage) */}
        {isLogin && (
          <g clipPath={`url(#${uid}-zone)`}>
            <rect x="48" y="36" width="184" height="34" fill={`url(#${uid}-scan)`} className="login-scan-line" />
          </g>
        )}

        {/* 30° isometric heated build plate */}
        <path
          d="M140 154 48 112 140 70 232 112Z"
          fill="var(--motif-plate)"
          stroke="var(--motif-plate-edge)"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <path
          d="M48 112v7l92 42 92-42v-7"
          fill="var(--motif-layer-deep)"
          stroke="var(--motif-plate-edge)"
          strokeWidth="1.15"
          strokeLinejoin="round"
        />

        {/* Fine coordinate grid on plate */}
        <g stroke="var(--motif-grid)" strokeWidth="0.85">
          <path d="M71 101.5l92 42M94 91l92 42M117 80.5l92 42" />
          <path d="M209 101.5l-92 42M186 91l-92 42M163 80.5l-92 42" />
        </g>

        {/* Dynamic soft blue reflection on build plate shifting subtly as L1..L5 stack */}
        <ellipse
          cx="140"
          cy="126"
          rx="52"
          ry="19"
          fill="var(--motif-accent)"
          fillOpacity="0.11"
          className="printer-layer-1"
        />
        <ellipse
          cx="140"
          cy="122"
          rx="36"
          ry="13"
          fill="var(--motif-accent)"
          fillOpacity="0.09"
          className="printer-layer-4"
        />

        {/* Corner registration ticks */}
        <g stroke="var(--motif-stroke)" strokeWidth="1.05" strokeLinecap="round" strokeOpacity="0.55">
          <path d="M32 112h8M240 112h8M140 164v7" />
          <path d="M20 20v-8h8M260 20v-8h-8M20 165v8h8M260 165v8h-8" strokeOpacity="0.45" />
        </g>

        {/* Auto bed-leveling scan pulse across the build plate */}
        <line
          x1="78"
          y1="112"
          x2="202"
          y2="112"
          stroke="var(--motif-accent)"
          strokeWidth="1.2"
          strokeOpacity="0.6"
          className="printer-bed-scan"
        />

        {/* Subtle 5-step layer progress indicator etched along the bed rim */}
        <g transform="translate(120 158)">
          {TURBINE_LAYERS.map(({ n }, idx) => (
            <rect
              key={n}
              x={idx * 9}
              y={0}
              width={6}
              height={2.2}
              rx={1}
              fill="var(--motif-accent)"
              className={`printer-layer-${n}`}
            />
          ))}
          {TURBINE_LAYERS.map(({ n }, idx) => (
            <rect
              key={`bg-${n}`}
              x={idx * 9}
              y={0}
              width={6}
              height={2.2}
              rx={1}
              fill="var(--motif-stroke)"
              fillOpacity="0.22"
            />
          ))}
        </g>

        {/* 5 Stepped Parametric Turbine / Twisted Gear Layers (L1..L5, exact dy = -7px) */}
        {TURBINE_LAYERS.map(({ n, y, outerR, innerR, twist }) => {
          const ringTop = buildGearPath(140, y, outerR, innerR, 8, twist)
          const ringBase = buildGearPath(140, y + 6.2, outerR, innerR, 8, twist)
          const bore = `M${140 - 11} ${y}a11 5.1 0 1 0 22 0a11 5.1 0 1 0 -22 0`
          return (
            <g key={n} className={`printer-layer-${n}`} strokeLinejoin="round">
              <path
                d={ringBase}
                fill={n === 1 ? 'var(--motif-layer-deep)' : 'var(--motif-layer-side)'}
                stroke={n === 1 ? 'var(--motif-stroke)' : 'var(--motif-accent)'}
                strokeWidth="0.9"
                strokeOpacity={n === 1 ? 0.65 : 0.72}
              />
              <path
                d={ringTop}
                fill={n === 1 ? 'var(--motif-plate)' : 'var(--motif-layer-fill)'}
                stroke={n === 1 ? 'var(--motif-stroke)' : 'var(--motif-accent)'}
                strokeWidth={n === 5 ? 1.25 : 1.0}
              />
              <path
                d={bore}
                fill="var(--motif-plate)"
                fillOpacity="0.65"
                stroke={n === 5 ? 'var(--motif-accent)' : 'var(--motif-stroke)'}
                strokeWidth="0.85"
                strokeOpacity="0.7"
              />
              {/* Thermal Filament Amber edge sheen cooling to cobalt */}
              <path
                d={ringTop}
                fill="none"
                stroke="var(--motif-amber)"
                strokeWidth="1.8"
                className={`printer-thermal-${n}`}
              />
            </g>
          )
        })}

        {/* Completed part specular highlight sweep (74–90%) */}
        <path
          d="M140 118 106 104 140 90 174 104Z"
          fill="var(--motif-accent)"
          fillOpacity="0.24"
          className="printer-part-sheen"
        />

        {/* Parent Z-Gantry Bridge (steps up -7px in exact lockstep with L1..L5) */}
        <g className="printer-z-gantry">
          {/* Sleek gantry cross-rail + carriage sliders on Z rails */}
          <path d="M56 76h168" stroke="var(--motif-gantry)" strokeWidth="4.2" strokeOpacity="0.28" strokeLinecap="round" />
          <path d="M56 76h168" stroke="var(--motif-gantry)" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="52" y="72.5" width="8" height="7" rx="1.5" fill="var(--motif-plate)" stroke="var(--motif-gantry)" strokeWidth="1.2" />
          <rect x="220" y="72.5" width="8" height="7" rx="1.5" fill="var(--motif-plate)" stroke="var(--motif-gantry)" strokeWidth="1.2" />

          {/* Child X-Carriage Printhead + Nozzle + Amber Extrusion Bead */}
          <g className="printer-x-carriage">
            <rect
              x="128"
              y="66"
              width="24"
              height="20"
              rx="3.5"
              fill="var(--motif-plate)"
              stroke="var(--motif-gantry)"
              strokeWidth="1.35"
            />
            <rect x="132" y="70.5" width="16" height="3.8" rx="1.2" fill="var(--motif-accent)" fillOpacity="0.72" />
            <rect x="135" y="77.5" width="10" height="2.4" rx="1" fill="var(--motif-stroke)" fillOpacity="0.5" />
            {/* Tapered brass nozzle + active 2px warm pinpoint glow during horizontal extrusion passes */}
            <path d="M135.5 86h9l-2.6 7h-3.8l-2.6-7Z" fill="var(--motif-gantry)" />
            <path d="M138.1 93h3.8l-1.9 4.6-1.9-4.6Z" fill="var(--motif-amber)" />
            <circle cx="140" cy="99" r="2" fill="var(--motif-amber)" className="printer-bead-active" />
            <circle cx="140" cy="99" r="3.8" fill="var(--motif-amber)" fillOpacity="0.28" className="printer-bead-active" />
            {/* Molten amber bead touching active layer plane */}
            <line
              x1="140"
              y1="97.5"
              x2="140"
              y2="112"
              stroke="var(--motif-amber)"
              strokeWidth="1.2"
              strokeDasharray="2 2.5"
              className="printer-bead-active"
            />
            <circle cx="140" cy="113" r="3" fill="var(--motif-amber)" className="printer-bead-active" />
            <circle
              cx="140"
              cy="113"
              r="5.5"
              stroke="var(--motif-amber)"
              strokeWidth="1.2"
              className="printer-bead-active"
            />
          </g>
        </g>
      </svg>
    </div>
  )
}
