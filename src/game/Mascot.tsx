import { useId } from 'react'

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

/**
 * Zebi, das Zebra: das Maskottchen beim Üben. Es zieht sich je nach Zielsprache um
 * (Beret, Velomütze, Strohhut, Blume, Melone oder ein Schal in den Landesfarben) und trägt,
 * was man im Laden gekauft hat.
 */
export function Mascot({ lang = '', mood = 'idle', wearing = '', size = 120 }: { lang?: string; mood?: MascotMood; wearing?: string; size?: number }) {
  const uid = useId().replace(/:/g, '')
  const head = `zebi-head-${uid}`
  const body = `zebi-body-${uid}`
  const code = lang.slice(0, 2)
  const hatFromShop = wearing === 'party' || wearing === 'crown'
  const scarf = SCARF[lang] ?? SCARF[code]
  const mouth =
    mood === 'sad'
      ? 'M88 146 Q100 138 112 146'
      : mood === 'cheer'
        ? 'M86 140 Q100 158 114 140 Z'
        : 'M88 141 Q100 151 112 141'
  return (
    <svg
      className={`zebi zebi--${mood}`}
      viewBox="0 0 200 210"
      width={size}
      height={(size * 210) / 200}
      role="img"
      aria-label="Zebi"
    >
      <defs>
        <clipPath id={head}>
          <ellipse cx="100" cy="98" rx="48" ry="56" />
        </clipPath>
        <clipPath id={body}>
          <ellipse cx="100" cy="212" rx="66" ry="46" />
        </clipPath>
      </defs>
      {/* Körper */}
      <ellipse cx="100" cy="212" rx="66" ry="46" fill="#fff" stroke="#1f2937" strokeWidth="3" />
      <g clipPath={`url(#${body})`} stroke="#1f2937" strokeWidth="7" fill="none">
        <path d="M40 180 Q70 196 60 212" />
        <path d="M160 180 Q130 196 140 212" />
        <path d="M70 172 Q100 188 130 172" />
      </g>
      {/* Hals */}
      <rect x="82" y="140" width="36" height="34" fill="#fff" stroke="#1f2937" strokeWidth="3" />
      {/* Ohren */}
      <g stroke="#1f2937" strokeWidth="3">
        <ellipse cx="66" cy="46" rx="11" ry="24" fill="#fff" transform="rotate(-24 66 46)" />
        <ellipse cx="134" cy="46" rx="11" ry="24" fill="#fff" transform="rotate(24 134 46)" />
        <ellipse cx="66" cy="48" rx="5" ry="14" fill="#f9a8d4" stroke="none" transform="rotate(-24 66 48)" />
        <ellipse cx="134" cy="48" rx="5" ry="14" fill="#f9a8d4" stroke="none" transform="rotate(24 134 48)" />
      </g>
      {/* Mähne */}
      <path d="M80 48 L86 30 L92 46 L98 26 L104 46 L110 28 L116 46 L122 34 L124 52 Z" fill="#111827" />
      {/* Kopf mit Streifen */}
      <ellipse cx="100" cy="98" rx="48" ry="56" fill="#fff" stroke="#1f2937" strokeWidth="3" />
      <g clipPath={`url(#${head})`} stroke="#111827" strokeWidth="6" fill="none" strokeLinecap="round">
        <path d="M74 50 Q100 62 126 50" />
        <path d="M70 64 Q100 76 130 64" />
        <path d="M52 86 Q64 92 66 104" />
        <path d="M148 86 Q136 92 134 104" />
        <path d="M54 110 Q62 112 64 120" />
        <path d="M146 110 Q138 112 136 120" />
      </g>
      <ellipse cx="100" cy="98" rx="48" ry="56" fill="none" stroke="#1f2937" strokeWidth="3" />
      {/* Schnauze */}
      <ellipse cx="100" cy="134" rx="32" ry="22" fill="#6b7280" stroke="#1f2937" strokeWidth="3" />
      <ellipse cx="89" cy="128" rx="4" ry="5" fill="#1f2937" />
      <ellipse cx="111" cy="128" rx="4" ry="5" fill="#1f2937" />
      <path d={mouth} fill={mood === 'cheer' ? '#7f1d1d' : 'none'} stroke="#111827" strokeWidth="3" strokeLinecap="round" />
      {/* Augen */}
      {mood === 'cheer' ? (
        <g stroke="#111827" strokeWidth="4" fill="none" strokeLinecap="round">
          <path d="M72 94 Q81 84 90 94" />
          <path d="M110 94 Q119 84 128 94" />
        </g>
      ) : (
        <g>
          <circle cx="81" cy="94" r="9" fill="#111827" />
          <circle cx="119" cy="94" r="9" fill="#111827" />
          <circle cx="84" cy="91" r="3" fill="#fff" />
          <circle cx="122" cy="91" r="3" fill="#fff" />
          {mood === 'sad' ? (
            <g stroke="#111827" strokeWidth="3" strokeLinecap="round">
              <path d="M72 80 L88 84" />
              <path d="M128 80 L112 84" />
            </g>
          ) : null}
        </g>
      )}
      <circle cx="68" cy="114" r="6" fill="#fda4af" opacity="0.7" />
      <circle cx="132" cy="114" r="6" fill="#fda4af" opacity="0.7" />

      {/* Kleidung je Sprache */}
      {scarf && !['fr', 'de', 'it', 'es', 'en'].includes(code) ? (
        <g stroke="#1f2937" strokeWidth="2">
          <path d="M78 150 Q100 162 122 150 L124 162 Q100 174 76 162 Z" fill={scarf[0]} />
          <path d="M79 156 Q100 167 121 156" stroke={scarf[1]} strokeWidth="4" fill="none" />
          <path d="M108 164 L116 190 L104 188 Z" fill={scarf[2]} />
        </g>
      ) : null}
      {code === 'es' ? (
        <g>
          {[0, 72, 144, 216, 288].map((r) => (
            <ellipse key={r} cx="140" cy="62" rx="7" ry="11" fill="#dc2626" transform={`rotate(${r} 140 74)`} />
          ))}
          <circle cx="140" cy="74" r="5" fill="#facc15" />
        </g>
      ) : null}
      {!hatFromShop && code === 'fr' ? (
        <g>
          <ellipse cx="96" cy="44" rx="42" ry="14" fill="#1e3a8a" stroke="#0f172a" strokeWidth="2" transform="rotate(-8 96 44)" />
          <rect x="94" y="26" width="4" height="8" rx="2" fill="#0f172a" />
        </g>
      ) : null}
      {!hatFromShop && code === 'de' ? (
        <g stroke="#111827" strokeWidth="2">
          <path d="M60 52 Q100 14 140 52 Z" fill="#f8fafc" />
          <path d="M66 46 Q100 22 134 46" stroke="#111827" strokeWidth="4" fill="none" />
          <path d="M63 50 Q100 30 137 50" stroke="#dc2626" strokeWidth="4" fill="none" />
          <path d="M61 54 Q100 38 139 54" stroke="#facc15" strokeWidth="4" fill="none" />
          <path d="M98 52 Q122 48 146 58 Q122 60 98 56 Z" fill="#111827" />
        </g>
      ) : null}
      {!hatFromShop && code === 'it' ? (
        <g stroke="#78350f" strokeWidth="2">
          <ellipse cx="100" cy="46" rx="50" ry="10" fill="#fde68a" />
          <rect x="72" y="22" width="56" height="24" rx="4" fill="#fde68a" />
          <rect x="72" y="36" width="56" height="7" fill="#dc2626" stroke="none" />
        </g>
      ) : null}
      {!hatFromShop && code === 'en' ? (
        <g>
          <ellipse cx="100" cy="46" rx="44" ry="9" fill="#111827" />
          <path d="M70 46 Q70 14 100 14 Q130 14 130 46 Z" fill="#1f2937" />
          <rect x="70" y="38" width="60" height="5" fill="#7f1d1d" />
        </g>
      ) : null}

      {/* Gekauftes */}
      {wearing === 'glasses' ? (
        <g>
          <rect x="66" y="84" width="30" height="18" rx="6" fill="#0f172a" />
          <rect x="104" y="84" width="30" height="18" rx="6" fill="#0f172a" />
          <path d="M96 90 L104 90" stroke="#0f172a" strokeWidth="4" />
          <path d="M71 88 L80 88" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
        </g>
      ) : null}
      {wearing === 'headphones' ? (
        <g>
          <path d="M50 96 Q50 34 100 34 Q150 34 150 96" stroke="#334155" strokeWidth="8" fill="none" />
          <rect x="40" y="86" width="18" height="30" rx="8" fill="#ef4444" stroke="#7f1d1d" strokeWidth="2" />
          <rect x="142" y="86" width="18" height="30" rx="8" fill="#ef4444" stroke="#7f1d1d" strokeWidth="2" />
        </g>
      ) : null}
      {wearing === 'party' ? (
        <g>
          <path d="M80 48 L100 2 L120 48 Z" fill="#a855f7" stroke="#581c87" strokeWidth="2" />
          <path d="M88 30 L112 30 M84 40 L116 40" stroke="#facc15" strokeWidth="4" />
          <circle cx="100" cy="4" r="6" fill="#f472b6" />
        </g>
      ) : null}
      {wearing === 'crown' ? (
        <path d="M68 50 L72 20 L86 36 L100 12 L114 36 L128 20 L132 50 Z" fill="#facc15" stroke="#a16207" strokeWidth="2" />
      ) : null}
    </svg>
  )
}
