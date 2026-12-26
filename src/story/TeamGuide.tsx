import { useState } from 'react'
import { TAB_MEMBER, tabHint, teamMember, type FilmTab, type TabState, type TeamMemberId } from '../../shared/film-team'

const KEY = 'zebla.teamGuide.small'

function startSmall(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Die zuständige Figur des Tabs mit einem Satz, was hier zu tun ist. Lässt sich klein machen. */
export function TeamGuide({ tab, state, memberId, hint }: { tab?: FilmTab; state?: TabState; memberId?: TeamMemberId; hint?: string }) {
  const [small, setSmall] = useState(startSmall)
  const member = teamMember(memberId ?? (tab ? TAB_MEMBER[tab] : 'daron'))
  const text = hint ?? (tab ? tabHint(tab, state) : '')
  const toggle = () => {
    const next = !small
    setSmall(next)
    try {
      window.localStorage.setItem(KEY, next ? '1' : '0')
    } catch {
      // egal
    }
  }
  if (small) {
    return (
      <button type="button" className="team-guide is-small" onClick={toggle} title={`${member.name} · ${member.role}: Hinweis zeigen`}>
        <img src={member.avatar} alt={member.name} />
      </button>
    )
  }
  return (
    <div className="team-guide" role="note">
      <img src={member.avatar} alt="" />
      <p>
        <strong>{member.name}</strong> <span className="team-guide-role">· {member.role}</span> {text}
      </p>
      <button type="button" className="btn btn-ghost btn-sm" onClick={toggle} aria-label="Hinweis klein machen" title="Hinweis klein machen">
        –
      </button>
    </div>
  )
}
