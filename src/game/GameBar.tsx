import { useState } from 'react'
import { ACHIEVEMENTS, SHOP, buy, checkAchievements, readGame, writeGame } from './gameState'
import { useGame } from './useGame'
import { Mascot } from './Mascot'
import { playAchievement, playCoin } from './sounds'

/** Ring fürs Tagesziel. */
function GoalRing({ value, goal }: { value: number; goal: number }) {
  const ratio = Math.min(1, value / Math.max(1, goal))
  const r = 15
  const c = 2 * Math.PI * r
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" className="game-ring" aria-hidden="true">
      <circle cx="19" cy="19" r={r} fill="none" stroke="#e5e7eb" strokeWidth="5" />
      <circle
        cx="19"
        cy="19"
        r={r}
        fill="none"
        stroke={ratio >= 1 ? '#22c55e' : '#f59e0b'}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${c * ratio} ${c}`}
        transform="rotate(-90 19 19)"
      />
    </svg>
  )
}

/** Leiste über dem Üben: Serie, Tagesziel, Münzen, Laden, Erfolge, Ton. */
export function GameBar({ lang }: { lang?: string }) {
  const game = useGame()
  const [open, setOpen] = useState<'shop' | 'prizes' | null>(null)
  const [msg, setMsg] = useState('')

  const purchase = (id: string) => {
    const item = SHOP.find((s) => s.id === id)
    if (!item) return
    const bought = buy(readGame(), item)
    if (!bought) {
      setMsg(game.owned.includes(id) ? 'Hast du schon.' : 'Noch nicht genug Münzen.')
      return
    }
    const { state, fresh } = checkAchievements(bought)
    writeGame(state)
    if (!state.muted) {
      playCoin()
      if (fresh.length) window.setTimeout(playAchievement, 250)
    }
    setMsg(`${item.icon} gekauft!`)
  }

  return (
    <div className="game-bar">
      <span className="game-stat" title="Tage hintereinander geübt">
        <span className={game.streak > 0 ? 'game-flame is-on' : 'game-flame'}>🔥</span> {game.streak}
      </span>
      <span className="game-stat" title={`Tagesziel: ${game.todayXp} von ${game.dailyGoal} Punkten`}>
        <GoalRing value={game.todayXp} goal={game.dailyGoal} />
        <span>
          {Math.min(game.todayXp, game.dailyGoal)}/{game.dailyGoal}
        </span>
      </span>
      <span className="game-stat" title="Punkte insgesamt">⭐ {game.xp}</span>
      <span className="game-stat" title="Münzen">🪙 {game.coins}</span>
      <span className="game-bar-spacer" />
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(open === 'shop' ? null : 'shop')}>
        🛍️ Laden
      </button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(open === 'prizes' ? null : 'prizes')}>
        🏅 {game.achievements.length}/{ACHIEVEMENTS.length}
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        title={game.muted ? 'Ton an' : 'Ton aus'}
        onClick={() => writeGame({ ...readGame(), muted: !game.muted })}
      >
        {game.muted ? '🔇' : '🔊'}
      </button>

      {open === 'shop' ? (
        <div className="game-panel">
          <div className="game-panel-head">
            <Mascot lang={lang} mood="happy" wearing={game.wearing} size={90} />
            <div>
              <strong>Laden</strong>
              <p className="muted">Münzen gibt es für richtige Antworten, fertige Runden, das Tagesziel und Erfolge.</p>
              <p>🪙 {game.coins} · 🧊 {game.freezes}</p>
            </div>
          </div>
          <ul className="game-shop">
            {SHOP.map((item) => {
              const owned = item.kind === 'wear' && game.owned.includes(item.id)
              return (
                <li key={item.id}>
                  <span className="game-shop-icon">{item.icon}</span>
                  <span className="game-shop-title">{item.title}</span>
                  {owned ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => writeGame({ ...readGame(), wearing: game.wearing === item.id ? '' : item.id })}
                    >
                      {game.wearing === item.id ? 'Ablegen' : 'Anziehen'}
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" disabled={game.coins < item.price} onClick={() => purchase(item.id)}>
                      🪙 {item.price}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          {msg ? <p className="muted">{msg}</p> : null}
        </div>
      ) : null}
      {open === 'prizes' ? (
        <div className="game-panel">
          <strong>Erfolge</strong>
          <ul className="game-prizes">
            {ACHIEVEMENTS.map((a) => {
              const done = game.achievements.includes(a.id)
              return (
                <li key={a.id} className={done ? 'is-done' : ''}>
                  <span className="game-prize-icon">{done ? a.icon : '🔒'}</span>
                  <span>
                    <strong>{a.title}</strong>
                    <br />
                    <span className="muted">{a.text}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
