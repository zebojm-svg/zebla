import { useNavigate } from 'react-router-dom'
import { LanguageFlag } from '../components/LanguageFlag'
import { useI18n } from '../i18n/I18nContext'
import { languageLabel, type Dialog } from '../types'
import { filmLanguageAxes, playPath } from './playLanguages'

/** Tabelle: oben die Sprache zum Lernen, links die eigene Sprache. Ein Klick spielt den Film in diesem Paar ab. */
export function PlayLanguagePicker({ dialog, onClose }: { dialog: Dialog; onClose: () => void }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { targets, sources } = filmLanguageAxes(dialog)
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal play-lang-modal" onClick={(e) => e.stopPropagation()}>
        <h2>{t('play.pickTitle')}</h2>
        <p className="muted">{t('play.pickHint')}</p>
        <div className="play-lang-scroll">
          <table className="play-lang-table">
            <thead>
              <tr>
                <th scope="col" className="play-lang-corner">
                  <span>{t('play.learn')} →</span>
                  <span>{t('play.with')} ↓</span>
                </th>
                {targets.map((target) => (
                  <th key={target} scope="col">
                    <LanguageFlag code={target} /> {languageLabel(target)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sources.map((source) => (
                <tr key={source}>
                  <th scope="row">
                    <LanguageFlag code={source} /> {languageLabel(source)}
                  </th>
                  {targets.map((target) => (
                    <td key={target}>
                      {target === source ? (
                        <span className="play-lang-none" aria-hidden>
                          –
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm play-lang-cell"
                          title={`${languageLabel(target)} · ${languageLabel(source)}`}
                          onClick={() => navigate(playPath(dialog, target, source))}
                        >
                          ▶
                        </button>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
        </div>
      </div>
    </div>
  )
}
