import { playUrlFrom } from '../../shared/image-play'

/** Bild laden und entpacken, bevor die Szene losgeht. */
export function decodePlayImage(url: string): Promise<void> {
  const play = playUrlFrom(url)
  return new Promise((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    const finish = () => {
      const decoded = img.decode?.()
      if (!decoded) {
        resolve()
        return
      }
      void decoded.then(
        () => resolve(),
        () => resolve(),
      )
    }
    img.onload = finish
    img.onerror = () => resolve()
    img.src = play
  })
}

export async function warmPlayImages(urls: string[]): Promise<void> {
  await Promise.all(urls.map((url) => decodePlayImage(url)))
}
