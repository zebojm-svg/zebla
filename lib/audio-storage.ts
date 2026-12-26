import { adminStorage } from './firebase-admin.js'

function speakerSlug(speaker: string): string {
  return speaker
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

export function lineAudioPath(dialogId: string, lineId: string, speaker?: string): string {
  if (!speaker) return `dialog-audio/${dialogId}/${lineId}.mp3`
  return `dialog-audio/${dialogId}/${lineId}--${speakerSlug(speaker)}.mp3`
}

export async function downloadLineAudio(dialogId: string, lineId: string, speaker?: string): Promise<Buffer> {
  const bucket = adminStorage().bucket()
  const file = bucket.file(lineAudioPath(dialogId, lineId, speaker))
  const [buf] = await file.download()
  return buf
}

async function uploadMp3(path: string, audioBase64: string): Promise<string> {
  const buffer = Buffer.from(audioBase64, 'base64')
  const bucket = adminStorage().bucket()
  const file = bucket.file(path)
  await file.save(buffer, {
    metadata: { contentType: 'audio/mpeg', cacheControl: 'public, max-age=3600' },
  })
  await file.makePublic()
  const base = `https://storage.googleapis.com/${bucket.name}/${path}`
  return `${base}?v=${Date.now()}`
}

export async function uploadLineAudio(
  audioBase64: string,
  dialogId: string,
  lineId: string,
  speaker?: string,
): Promise<string> {
  return uploadMp3(lineAudioPath(dialogId, lineId, speaker), audioBase64)
}

export function sceneBedPath(dialogId: string): string {
  return `dialog-audio/${dialogId}/scene-bed.mp3`
}

export async function sceneBedExists(dialogId: string): Promise<boolean> {
  const bucket = adminStorage().bucket()
  const [exists] = await bucket.file(sceneBedPath(dialogId)).exists()
  return exists
}

export async function downloadSceneBed(dialogId: string): Promise<Buffer> {
  const bucket = adminStorage().bucket()
  const [buf] = await bucket.file(sceneBedPath(dialogId)).download()
  return buf
}

export async function uploadSceneBed(audioBase64: string, dialogId: string): Promise<string> {
  return uploadMp3(sceneBedPath(dialogId), audioBase64)
}

export function libraryClipPath(slot: string, id: string): string {
  return `library/${slot}/${id}`
}

export async function libraryClipExists(slot: string, id: string): Promise<boolean> {
  const bucket = adminStorage().bucket()
  const [exists] = await bucket.file(libraryClipPath(slot, id)).exists()
  return exists
}

export async function uploadLibraryClip(
  slot: string,
  id: string,
  audioBase64: string,
  mime: string,
): Promise<void> {
  const buffer = Buffer.from(audioBase64, 'base64')
  const bucket = adminStorage().bucket()
  const file = bucket.file(libraryClipPath(slot, id))
  await file.save(buffer, {
    metadata: { contentType: mime || 'audio/mpeg', cacheControl: 'public, max-age=86400' },
  })
  await file.makePublic()
}

export async function downloadLibraryClip(
  slot: string,
  id: string,
): Promise<{ buffer: Buffer; mime: string } | null> {
  const bucket = adminStorage().bucket()
  const file = bucket.file(libraryClipPath(slot, id))
  const [exists] = await file.exists()
  if (!exists) return null
  const [buffer] = await file.download()
  const [meta] = await file.getMetadata()
  return { buffer, mime: meta.contentType || 'audio/mpeg' }
}

export function sceneMusicPath(dialogId: string, sceneId: string): string {
  return `dialog-audio/${dialogId}/music-${sceneId.replace(/[^\w-]+/g, '_')}.mp3`
}

export async function uploadSceneMusic(audioBase64: string, dialogId: string, sceneId: string): Promise<string> {
  return uploadMp3(sceneMusicPath(dialogId, sceneId), audioBase64)
}

export async function downloadSceneMusic(dialogId: string, sceneId: string): Promise<Buffer | null> {
  const bucket = adminStorage().bucket()
  const file = bucket.file(sceneMusicPath(dialogId, sceneId))
  const [exists] = await file.exists()
  if (!exists) return null
  const [buf] = await file.download()
  return buf
}

export async function deleteSceneMusic(dialogId: string, sceneId: string): Promise<void> {
  const bucket = adminStorage().bucket()
  await bucket.file(sceneMusicPath(dialogId, sceneId)).delete({ ignoreNotFound: true })
}

/** Eine Aufnahme der Team-Vorstellung, für alle gleich. */
export async function uploadTeamVoiceClip(lang: string, key: string, audioBase64: string): Promise<string> {
  return uploadMp3(`team-voice/${lang}/${key}.mp3`, audioBase64)
}
