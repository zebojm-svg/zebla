import { useState } from 'react'
import { TAB_MEMBER, tabHint, teamMember, teamRole, type FilmTab, type TabState, type TeamMemberId } from '../../shared/film-team'
import { teamText, type TeamTextKey } from '../../shared/film-team-texts'
import { useI18n } from '../i18n/I18nContext'
import { teamLangFor } from './teamIntroState'

const KEY = 'zebla.teamGuide.small'

function startSmall(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Die zuständige Figur des Tabs mit einem Satz, was hier zu tun ist. Lässt sich klein machen. */
export function TeamGuide({ tab, state, memberId, hintKey }: { tab?: FilmTab; state?: TabState; memberId?: TeamMemberId; hintKey?: TeamTextKey }) {
  const [small, setSmall] = useState(startSmall)
  const { lang: uiLang } = useI18n()
  const lang = teamLangFor(uiLang)
  const member = teamMember(memberId ?? (tab ? TAB_MEMBER[tab] : 'daron'))
  const role = teamRole(member.id, lang)
  const text = hintKey ? teamText(lang, hintKey) : tab ? tabHint(tab, state, lang) : ''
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
      <button type="button" className="team-guide is-small" onClick={toggle} title={`${member.name} · ${role}: ${teamText(lang, 'ui.guideShow')}`}>
        <img src={member.avatar} alt={member.name} />
      </button>
    )
  }
  return (
    <div className="team-guide" role="note" dir={['ar', 'fa'].includes(lang) ? 'rtl' : 'ltr'}>
      <img src={member.avatar} alt="" />
      <p>
        <strong>{member.name}</strong> <span className="team-guide-role">· {role}</span> {text}
      </p>
      <button type="button" className="btn btn-ghost btn-sm" onClick={toggle} aria-label={teamText(lang, 'ui.guideSmall')} title={teamText(lang, 'ui.guideSmall')}>
        –
      </button>
    </div>
  )
}
