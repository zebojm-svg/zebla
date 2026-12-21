import type { CameraShot } from '../../shared/film-kamera-regie'
import type { MessageKey } from '../i18n/messages'

/** Kamera einer Zeile in Worten, z. B. «Nah auf Julien». */
export function shotLabel(
  shot: CameraShot,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  const mood =
    shot.mood === 'hoert' ? t('plan.moodListen') : shot.mood === 'denkt' ? t('plan.moodThink') : t('plan.moodSpeak')
  if (shot.kind === 'totale') return t('plan.shotTotale')
  if (shot.kind === 'halbnah') return t('plan.shotHalbnah', { a: shot.a ?? '', b: shot.b ?? '' })
  if (shot.kind === 'nah') return t('plan.shotNah', { a: shot.a ?? '' })
  if (shot.kind === 'ding') return t('plan.shotDing', { thing: shot.thing ?? '' })
  if (shot.kind === 'mimik') return t('plan.shotMimik', { a: shot.a ?? '', mood })
  if (shot.kind === 'schwenk') return t('plan.shotSchwenk', { von: shot.von ?? '', nach: shot.nach ?? '' })
  if (shot.richtung === 'raus') return t('plan.shotZoomOut', { auf: shot.auf ?? '' })
  return t('plan.shotZoomIn', { auf: shot.auf ?? '' })
}
