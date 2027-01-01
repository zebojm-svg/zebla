import { useId, type ReactNode } from 'react'

export type MascotMood = 'idle' | 'happy' | 'sad' | 'cheer'

/** Schalfarben je Zielsprache (Flaggenfarben), für Sprachen ohne eigenen Hut. */
const SCARF: Record<string, string[]> = {
  fa: ['#239f40', '#ffffff', '#da0000'],
  'fa-AF': ['#000000', '#d32011', '#007a36'],
  tr: ['#e30a17', '#ffffff', '#e30a17'],
  ru: ['#ffffff', '#0039a6', '#d52b1e'],
  uk: ['#0057b7', '#ffd700', '#0057b7'],
  ko: ['#ffffff', '#cd2e3a', '#0047a0'],
  ar: ['#007a3d', '#ffffff', '#000000'],
  so: ['#4189dd', '#ffffff', '#4189dd'],
  ti: ['#4189dd', '#e4002b', '#12ad2b'],
  pt: ['#006600', '#ff0000', '#ffcc00'],
  nl: ['#ae1c28', '#ffffff', '#21468b'],
  pl: ['#ffffff', '#dc143c', '#ffffff'],
  ja: ['#ffffff', '#bc002d', '#ffffff'],
  zh: ['#de2910', '#ffde00', '#de2910'],
}

/** Augen im Bild: Mitte und Farbe des Fells rundherum. */
const EYES = [
  [432, '#d2d3ce'],
  [599, '#f0f1ed'],
] as const

/**
 * Zebi, das Zebra: dieselbe Knetfigur wie in ZeboTools, drei Bildteile, bewegt mit CSS.
 * Es zieht sich je nach Zielsprache um (Beret, Velomütze, Strohhut, Blume, Melone oder ein Schal
 * in den Landesfarben) und trägt, was man im Laden gekauft hat. Koordinaten gehören zum Bild (1024 × 1024).
 */
export function Mascot({ lang = '', mood = 'idle', wearing = '', size = 120 }: { lang?: string; mood?: MascotMood; wearing?: string; size?: number }) {
  const uid = useId().replace(/[^\w-]/g, '')
  const shade = `zebi-licht-${uid}`
  const muzzle = `zebi-maul-${uid}`
  const code = lang.slice(0, 2)
  const hatFromShop = wearing === 'party' || wearing === 'crown'
  const hat = hatFromShop ? '' : code
  const scarf = ['fr', 'de', 'it', 'es', 'en'].includes(code) ? undefined : (SCARF[lang] ?? SCARF[code])
  // Klein sieht man nur Kopf und Schultern, sonst wäre das Gesicht winzig.
  const bust = size < 80
  /** Eine Form wie aus Knete: Farbe, Licht von oben links, Schatten unten. */
  const clay = (shape: (fill: string) => ReactNode, fill: string) => (
    <>
      {shape(fill)}
      {shape(`url(#${shade})`)}
    </>
  )
  const path = (d: string, fill: string) => clay((f) => <path d={d} fill={f} />, fill)

  return (
    <svg
      className={`zebi zebi--${mood}${bust ? ' zebi--bust' : ''}`}
      viewBox={bust ? '237 58 560 588' : '132 40 768 908'}
      width={size}
      height={(size * 210) / 200}
      role="img"
      aria-label="Zebi"
    >
      <defs>
        <linearGradient id={shade} x1="0.2" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.38" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#0b1020" stopOpacity="0.34" />
        </linearGradient>
        <radialGradient id={muzzle}>
          <stop offset="0.7" stopColor="#4c4d51" />
          <stop offset="1" stopColor="#4c4d51" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="zebi__ganz">
        {bust ? null : (
          <>
            <image className="zebi__schweif" href="/zebi/schweif.webp" width="1024" height="1024" />
            <image className="zebi__arm" href="/zebi/arm.webp" width="1024" height="1024" />
          </>
        )}
        <image href="/zebi/koerper.webp" width="1024" height="1024" />

        {/* Gesicht */}
        {mood === 'cheer' ? (
          <g>
            {EYES.map(([x, fur]) => (
              <g key={x}>
                <ellipse cx={x} cy="379" rx="27" ry="37" fill={fur} />
                <path d={`M${x - 24} 390q24 -36 48 0`} fill="none" stroke="#2f3033" strokeWidth="11" strokeLinecap="round" />
              </g>
            ))}
            <path d="M468 502Q517 520 566 502Q560 562 517 562T468 502Z" fill="#5c1420" />
            <path d="M492 548Q517 528 542 548Q530 561 517 561T492 548Z" fill="#e8788a" />
          </g>
        ) : (
          <g className="zebi__lider">
            {EYES.map(([x, fur]) => (
              <g key={x}>
                <ellipse cx={x} cy="379" rx="25" ry="35" fill={fur} />
                <path d={`M${x - 20} 382q20 16 40 0`} fill="none" stroke="#2f3033" strokeWidth="8" strokeLinecap="round" />
              </g>
            ))}
          </g>
        )}
        {mood === 'sad' ? (
          <g fill="none" strokeLinecap="round">
            <ellipse cx="517" cy="515" rx="62" ry="30" fill={`url(#${muzzle})`} />
            <path d="M482 530Q517 502 552 530" stroke="#141518" strokeWidth="8" />
            <path d="M398 332L446 314M634 332L586 314" stroke="#3c3d41" strokeWidth="11" />
          </g>
        ) : null}

        {/* Kleidung je Sprache */}
        {scarf ? (
          <g>
            {path('M560 628L622 606L648 752L584 764Z', scarf[2])}
            <path d="M574 690L636 678M579 720L642 708" stroke={scarf[1]} strokeWidth="13" />
            {path('M374 566Q517 628 660 566Q680 594 664 626Q517 706 370 626Q354 594 374 566Z', scarf[0])}
            <path d="M366 598Q517 668 668 598" stroke={scarf[1]} strokeWidth="19" fill="none" />
            {path('M548 610Q590 590 618 606Q634 634 612 658Q578 668 556 654Q538 634 548 610Z', scarf[0])}
          </g>
        ) : null}
        {code === 'es' ? (
          <g>
            {[0, 72, 144, 216, 288].map((r) => (
              <g key={r} transform={`rotate(${r} 660 262)`}>
                {clay((f) => <ellipse cx="660" cy="222" rx="29" ry="40" fill={f} />, '#dc2626')}
              </g>
            ))}
            {clay((f) => <circle cx="660" cy="262" r="21" fill={f} />, '#facc15')}
          </g>
        ) : null}
        {hat === 'fr' ? (
          <g transform="rotate(-7 517 200)">
            {path('M508 104Q506 84 518 80Q530 84 527 106Z', '#172554')}
            {path('M330 196Q334 104 517 100Q716 102 716 190Q714 236 640 240Q517 262 398 244Q332 238 330 196Z', '#1e3a8a')}
            {path('M394 232Q517 262 642 230L644 250Q517 282 394 252Z', '#172554')}
          </g>
        ) : null}
        {hat === 'de' ? (
          <g>
            {path('M352 262Q356 104 517 102Q678 104 682 262Q517 214 352 262Z', '#f8fafc')}
            <g fill="none" strokeWidth="17">
              <path d="M446 116Q410 166 404 240" stroke="#111827" />
              <path d="M517 103V232" stroke="#dc2626" />
              <path d="M588 116Q624 166 630 240" stroke="#facc15" />
            </g>
            {path('M352 262Q517 212 682 262Q664 300 517 276T352 262Z', '#1f2937')}
          </g>
        ) : null}
        {hat === 'it' ? (
          <g>
            {clay((f) => <ellipse cx="517" cy="238" rx="226" ry="40" fill={f} />, '#f3d27a')}
            {path('M400 232Q398 104 446 98Q517 84 588 98Q636 104 634 232Q517 262 400 232Z', '#f7dc8c')}
            {path('M399 190Q517 220 635 190L634 232Q517 262 400 232Z', '#dc2626')}
          </g>
        ) : null}
        {hat === 'en' ? (
          <g>
            {clay((f) => <ellipse cx="517" cy="238" rx="196" ry="34" fill={f} />, '#1f2937')}
            {path('M390 232Q384 92 517 90Q650 92 644 232Q517 260 390 232Z', '#2b3442')}
            {path('M388 200Q517 228 646 200L644 232Q517 260 390 232Z', '#7f1d1d')}
          </g>
        ) : null}

        {/* Gekauftes */}
        {wearing === 'glasses' ? (
          <g>
            <path d="M340 366L380 372M694 366L654 372M482 368Q517 352 552 368" stroke="#0f172a" strokeWidth="13" fill="none" />
            {clay((f) => <rect x="372" y="338" width="116" height="82" rx="32" fill={f} />, '#111a2e')}
            {clay((f) => <rect x="546" y="338" width="116" height="82" rx="32" fill={f} />, '#111a2e')}
            <path d="M394 362L424 356M568 362L598 356" stroke="#cbd5e1" strokeWidth="9" strokeLinecap="round" opacity="0.8" />
          </g>
        ) : null}
        {wearing === 'headphones' ? (
          <g>
            <path d="M334 380Q316 176 517 172Q718 176 700 380" stroke="#334155" strokeWidth="30" fill="none" strokeLinecap="round" />
            <path d="M346 320Q356 190 517 182" stroke="#94a3b8" strokeWidth="7" fill="none" strokeLinecap="round" opacity="0.7" />
            {clay((f) => <rect x="296" y="330" width="66" height="122" rx="32" fill={f} />, '#ef4444')}
            {clay((f) => <rect x="672" y="330" width="66" height="122" rx="32" fill={f} />, '#ef4444')}
          </g>
        ) : null}
        {wearing === 'party' ? (
          <g>
            {path('M424 246Q517 282 610 246L530 66Q517 52 504 66Z', '#a855f7')}
            <path d="M478 126Q517 142 556 126M452 184Q517 208 582 184" stroke="#facc15" strokeWidth="17" fill="none" />
            {clay((f) => <circle cx="517" cy="66" r="25" fill={f} />, '#f472b6')}
          </g>
        ) : null}
        {wearing === 'crown' ? (
          <g>
            {path('M392 250L376 128Q378 116 390 126L450 176L506 84Q517 72 528 84L584 176L644 126Q656 116 658 128L642 250Q517 282 392 250Z', '#facc15')}
            {[434, 517, 600].map((x) => (
              <g key={x}>{clay((f) => <circle cx={x} cy={x === 517 ? 232 : 224} r="14" fill={f} />, x === 517 ? '#dc2626' : '#2563eb')}</g>
            ))}
          </g>
        ) : null}
      </g>
    </svg>
  )
}
