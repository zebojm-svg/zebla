import { useEffect, useMemo, useRef, useState } from 'react'
import { geoCentroid, geoGraticule10, geoOrthographic, geoPath } from 'd3-geo'
import type { GeoPermissibleObjects } from 'd3-geo'
import { feature } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'
import world from 'world-atlas/countries-110m.json'
import { WORLD_COUNTRIES, placesOfLanguage, worldSpeakers } from '../../shared/world-languages'

type Country = { id: string; name: string; geo: GeoPermissibleObjects }

const TEXT: Record<string, Record<string, string>> = {
  de: { hint: 'Fahr mit der Maus über ein Land oder tipp darauf.', speakers: 'Weltweit etwa {n} Menschen', where: 'Wird gesprochen in', films: 'Filme auf {lang}', back: '← zurück', noData: 'Für dieses Land haben wir noch keine Angaben.', approx: 'Gerundete Richtwerte.', people: '{n} Menschen' },
  en: { hint: 'Move over a country or tap it.', speakers: 'About {n} people worldwide', where: 'Spoken in', films: 'Films in {lang}', back: '← back', noData: 'No data for this country yet.', approx: 'Rounded estimates.', people: '{n} people' },
  fr: { hint: 'Survole un pays ou touche-le.', speakers: 'Environ {n} personnes dans le monde', where: 'Parlé en', films: 'Films en {lang}', back: '← retour', noData: 'Pas encore de données pour ce pays.', approx: 'Valeurs arrondies.', people: '{n} personnes' },
  it: { hint: 'Passa sopra un paese o toccalo.', speakers: 'Circa {n} persone nel mondo', where: 'Si parla in', films: 'Film in {lang}', back: '← indietro', noData: 'Ancora nessun dato per questo paese.', approx: 'Valori arrotondati.', people: '{n} persone' },
  es: { hint: 'Pasa sobre un país o tócalo.', speakers: 'Unas {n} personas en el mundo', where: 'Se habla en', films: 'Películas en {lang}', back: '← volver', noData: 'Aún no hay datos de este país.', approx: 'Valores redondeados.', people: '{n} personas' },
}

function useText(lang: string) {
  const dict = TEXT[lang.slice(0, 2)] ?? TEXT.en
  return (key: string, vars: Record<string, string> = {}) =>
    (dict[key] ?? TEXT.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '')
}

const flagUrl = (a2: string) => `https://flagcdn.com/w80/${a2.toLowerCase()}.png`

export default function WorldGlobe({
  lang,
  filmLanguages,
  onPickLanguage,
}: {
  /** Sprache der Oberfläche, für Länder- und Sprachnamen. */
  lang: string
  /** Sprachen, für die es Filme gibt (bekommen einen Knopf). */
  filmLanguages?: Set<string>
  onPickLanguage?: (code: string) => void
}) {
  const tx = useText(lang)
  const regionNames = useMemo(() => {
    try {
      return new Intl.DisplayNames([lang], { type: 'region' })
    } catch {
      return null
    }
  }, [lang])
  const languageNames = useMemo(() => {
    try {
      return new Intl.DisplayNames([lang], { type: 'language' })
    } catch {
      return null
    }
  }, [lang])
  const compact = useMemo(() => new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 }), [lang])
  const langName = (code: string) => {
    try {
      return languageNames?.of(code) ?? code
    } catch {
      return code
    }
  }
  const countryName = (c: Country) => {
    const a2 = WORLD_COUNTRIES[c.id]?.a2
    try {
      return (a2 && regionNames?.of(a2)) || c.name
    } catch {
      return c.name
    }
  }

  const countries = useMemo<Country[]>(() => {
    const topo = world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>
    const fc = feature(topo, topo.objects.countries)
    return fc.features.map((f) => ({ id: String(f.id ?? ''), name: f.properties?.name ?? '', geo: f }))
  }, [])

  const [hover, setHover] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [language, setLanguage] = useState<string | null>(null)

  const svgRef = useRef<SVGSVGElement | null>(null)
  const pathRefs = useRef(new Map<string, SVGPathElement>())
  const gratRef = useRef<SVGPathElement | null>(null)
  const rot = useRef<[number, number]>([-10, -25])
  const target = useRef<[number, number] | null>(null)
  const paused = useRef(false)
  const drag = useRef<{ x: number; y: number; r: [number, number]; moved: boolean } | null>(null)

  useEffect(() => {
    const projection = geoOrthographic().scale(238).translate([250, 250]).clipAngle(90)
    const path = geoPath(projection)
    const graticule = geoGraticule10()
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let last = performance.now()
    let frame = 0
    const draw = (now: number) => {
      const dt = Math.min(64, now - last)
      last = now
      if (target.current) {
        const [tl, tp] = target.current
        const dl = ((tl - rot.current[0] + 540) % 360) - 180
        const dp = tp - rot.current[1]
        rot.current = [rot.current[0] + dl * 0.08, rot.current[1] + dp * 0.08]
        if (Math.abs(dl) < 0.2 && Math.abs(dp) < 0.2) target.current = null
      } else if (!paused.current && !drag.current && !reduce) {
        rot.current = [rot.current[0] + dt * 0.006, rot.current[1]]
      }
      projection.rotate(rot.current)
      for (const c of countries) {
        const el = pathRefs.current.get(c.id)
        if (el) el.setAttribute('d', path(c.geo) ?? '')
      }
      gratRef.current?.setAttribute('d', path(graticule) ?? '')
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [countries])

  const focus = (id: string) => {
    const c = countries.find((item) => item.id === id)
    if (!c) return
    const [lon, lat] = geoCentroid(c.geo)
    target.current = [-lon, Math.max(-60, Math.min(60, -lat))]
  }

  const pick = (id: string) => {
    setPicked(id)
    setLanguage(null)
    paused.current = true
    focus(id)
  }

  const shares = useMemo(() => {
    const map = new Map<string, number>()
    if (language) for (const p of placesOfLanguage(language)) map.set(p.id, p.share)
    return map
  }, [language])

  const fillOf = (id: string) => {
    if (language) {
      const share = shares.get(id)
      if (share === undefined) return '#4b5d55'
      const light = 70 - Math.min(1, share / 100) * 35
      return `hsl(42, 95%, ${light}%)`
    }
    if (id === picked) return '#ffb020'
    if (id === hover) return '#f5c542'
    return WORLD_COUNTRIES[id] ? '#3f9a6c' : '#5b6e64'
  }

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, r: rot.current, moved: false }
    target.current = null
  }
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    if (!d.moved) svgRef.current?.setPointerCapture(e.pointerId)
    d.moved = true
    rot.current = [d.r[0] + dx * 0.35, Math.max(-70, Math.min(70, d.r[1] - dy * 0.35))]
  }
  const onPointerUp = () => {
    const moved = drag.current?.moved
    drag.current = null
    if (moved) paused.current = true
  }

  const hovered = hover ? countries.find((c) => c.id === hover) : null
  const pickedCountry = picked ? countries.find((c) => c.id === picked) : null
  const pickedData = picked ? WORLD_COUNTRIES[picked] : undefined

  return (
    <div className="world-globe">
      <div className="world-globe-stage">
        <svg
          ref={svgRef}
          viewBox="0 0 500 500"
          className="world-globe-svg"
          role="img"
          aria-label="Weltkugel"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => {
            setHover(null)
            if (!picked) paused.current = false
          }}
        >
          <defs>
            <radialGradient id="globe-ocean" cx="38%" cy="32%" r="75%">
              <stop offset="0%" stopColor="#2f7fb8" />
              <stop offset="70%" stopColor="#123f66" />
              <stop offset="100%" stopColor="#0a2440" />
            </radialGradient>
            <radialGradient id="globe-shine" cx="35%" cy="28%" r="60%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.28)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </radialGradient>
          </defs>
          <circle cx="250" cy="250" r="238" fill="url(#globe-ocean)" />
          <path ref={gratRef} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={0.6} />
          {countries.map((c) => (
            <path
              key={c.id || c.name}
              ref={(el) => {
                if (el) pathRefs.current.set(c.id, el)
                else pathRefs.current.delete(c.id)
              }}
              fill={fillOf(c.id)}
              stroke="rgba(10,30,30,0.55)"
              strokeWidth={0.5}
              className="world-globe-country"
              onPointerEnter={() => {
                setHover(c.id)
                paused.current = true
              }}
              onClick={() => {
                if (!drag.current?.moved) pick(c.id)
              }}
            >
              <title>{countryName(c)}</title>
            </path>
          ))}
          <circle cx="250" cy="250" r="238" fill="url(#globe-shine)" pointerEvents="none" />
        </svg>
        {hovered && hovered.id !== picked ? (
          <div className="world-globe-tip">
            {WORLD_COUNTRIES[hovered.id] ? <img src={flagUrl(WORLD_COUNTRIES[hovered.id].a2)} alt="" /> : null}
            <strong>{countryName(hovered)}</strong>
            {WORLD_COUNTRIES[hovered.id] ? (
              <span>{WORLD_COUNTRIES[hovered.id].langs.slice(0, 3).map(([code]) => langName(code)).join(' · ')}</span>
            ) : null}
          </div>
        ) : null}
      </div>

      <aside className="world-globe-panel" aria-live="polite">
        {language ? (
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLanguage(null)}>
              {tx('back')}
            </button>
            <h3>{langName(language)}</h3>
            <p className="world-globe-big">{tx('speakers', { n: compact.format(worldSpeakers(language) * 1e6) })}</p>
            {filmLanguages?.has(language) && onPickLanguage ? (
              <button type="button" className="btn btn-primary" onClick={() => onPickLanguage(language)}>
                {tx('films', { lang: langName(language) })}
              </button>
            ) : null}
            <p className="muted world-globe-sub">{tx('where')}</p>
            <ul className="world-globe-list">
              {placesOfLanguage(language).slice(0, 12).map((p) => (
                <li key={p.id}>
                  <button type="button" className="world-globe-row" onClick={() => pick(p.id)}>
                    <img src={flagUrl(p.a2)} alt="" />
                    <span className="world-globe-row-name">
                      {regionNames?.of(p.a2) ?? p.a2}
                    </span>
                    <span className="world-globe-row-num">
                      {p.share}% · {compact.format(p.millions * 1e6)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : pickedCountry ? (
          <>
            <div className="world-globe-head">
              {pickedData ? <img src={flagUrl(pickedData.a2)} alt="" /> : null}
              <h3>{countryName(pickedCountry)}</h3>
            </div>
            {pickedData ? (
              <>
                <p className="muted world-globe-sub">{tx('people', { n: compact.format(pickedData.pop * 1e6) })}</p>
                <ul className="world-globe-list">
                  {pickedData.langs.map(([code, share]) => (
                    <li key={code}>
                      <button type="button" className="world-globe-row" onClick={() => setLanguage(code)}>
                        <span className="world-globe-row-name">{langName(code)}</span>
                        <span className="world-globe-bar" aria-hidden="true">
                          <span style={{ width: `${Math.max(3, share)}%` }} />
                        </span>
                        <span className="world-globe-row-num">{share}%</span>
                        {filmLanguages?.has(code) ? <span className="world-globe-film" title={tx('films', { lang: langName(code) })}>🎬</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted">{tx('noData')}</p>
            )}
          </>
        ) : (
          <p className="muted">{tx('hint')}</p>
        )}
        <p className="muted world-globe-note">{tx('approx')}</p>
      </aside>
    </div>
  )
}
