/**
 * Abspielen: das Bild bleibt hoch, ohne die App-Leiste drumherum.
 * Drei Fenster: 869×917, 1910×1000, 580×900. Das Bild ist jeweils über 200 px hoch.
 * Aufruf: npx tsx scripts/check-slideshow-fit.ts
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fitFrameToView, frameViewBox, STAGE_PICTURE_ASPECT } from '../shared/film-stage-scene.ts'

const chromeBin = '/opt/google/chrome/chrome'
const cssUrl = new URL('../src/index.css', import.meta.url).href
const sizes = [
  [869, 917],
  [1910, 1000],
  [580, 900],
] as const

const html = `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <link rel="stylesheet" href="${cssUrl}" />
  <style>html, body { margin: 0; background: #f6f7fb; }</style>
</head>
<body>
  <div id="root">
    <div class="slideshow-page">
      <div class="slideshow-topbar">
        <a class="btn btn-ghost slideshow-back">← Bearbeiten</a>
        <span class="slideshow-title">Sami</span>
        <span class="slideshow-counter">Bild 15 von 15</span>
        <button class="slideshow-gear" type="button">⚙</button>
      </div>
      <div class="slideshow-body">
        <div class="slideshow-stage">
          <div class="slideshow-image-wrap">
            <div class="pinch-zoom-viewport slideshow-image-zoom">
              <div class="pinch-zoom-inner">
                <div class="slideshow-frame">
                  <img class="slideshow-watch-picture" alt="" style="left:0%;top:0%;width:100%;height:100%" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='5504' height='3096'%3E%3Crect width='5504' height='3096' fill='%232563eb'/%3E%3C/svg%3E" />
                </div>
              </div>
            </div>
          </div>
          <div class="pinch-zoom-viewport slideshow-preview">
            <div class="pinch-zoom-inner">
              <p class="play-speaker">Frau Keller</p>
              <div class="play-words" dir="ltr">
                <span class="play-word"><span class="play-word-phonetic">Oui,</span><span class="play-word-de">Ja,</span></span>
              </div>
            </div>
          </div>
        </div>
        <div class="slideshow-controls slideshow-controls--dock"><button type="button">Abspielen</button></div>
      </div>
    </div>
  </div>
</body>
</html>`

function fail(message: string): never {
  console.error(`FAIL: ${message}`)
  process.exit(1)
}

function assertFitMath() {
  const wide = { x: 0.32, y: 0.08, w: 0.36, h: 0.36 }
  const view = 758 / 795
  const grown = fitFrameToView(wide, view)
  if (!(grown.h > wide.h + 0.1)) fail('hohes Fenster zeigt mehr oben und unten')
  if (Math.abs(grown.w - wide.w) > 0.001) fail('die Breite des Ausschnitts bleibt')
  const aspect = (grown.w / grown.h) * STAGE_PICTURE_ASPECT
  if (Math.abs(aspect - view) > 0.02) fail('der Ausschnitt hat das Seitenverhältnis des Bildbereichs')
  if (grown.y < -0.001 || grown.y + grown.h > 1.001) fail('der Ausschnitt bleibt im Bild')
  const box = frameViewBox(wide, view)
  if (box.top > 0.5 || box.left > 0.5) fail('über oder neben dem Bild bleibt Schwarz')
  if (box.top + box.height < 99.5 || box.left + box.width < 99.5) fail('unter dem Bild bleibt Schwarz')
  const full = frameViewBox({ x: 0, y: 0, w: 1, h: 1 }, view)
  const topGap = full.top
  const bottomGap = 100 - (full.top + full.height)
  if (Math.abs(topGap - bottomGap) > 1) fail('die ganze Ansicht sitzt nicht in der Mitte')
  if (!(topGap > 5)) fail('die ganze Ansicht wird seitlich beschnitten')
}

assertFitMath()

type Shot = {
  winW: number
  winH: number
  pageH: number
  imgW: number
  imgH: number
  naturalWidth: number
}

function cdp(ws: WebSocket) {
  let next = 0
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
  const events = new Map<string, Array<(params: unknown) => void>>()
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)) as {
      id?: number
      method?: string
      params?: unknown
      result?: unknown
      error?: { message?: string }
    }
    if (message.id && pending.has(message.id)) {
      const waiter = pending.get(message.id)!
      pending.delete(message.id)
      if (message.error) waiter.reject(new Error(message.error.message || 'Chrome-Fehler'))
      else waiter.resolve(message.result)
      return
    }
    if (message.method) {
      for (const listener of events.get(message.method) ?? []) listener(message.params)
    }
  })
  return {
    send(method: string, params?: Record<string, unknown>) {
      const id = ++next
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
        ws.send(JSON.stringify({ id, method, params }))
      })
    },
    once(method: string) {
      return new Promise<unknown>((resolve) => {
        const list = events.get(method) ?? []
        list.push((params) => {
          events.set(method, list.filter((item) => item !== listen))
          resolve(params)
        })
        const listen = list[list.length - 1]!
        events.set(method, list)
      })
    },
  }
}

async function main() {
  const dir = mkdtempSync(join(tmpdir(), 'zebla-fit-'))
  const pageUrl = pathToFileURL(join(dir, 'abspielen.html')).href
  writeFileSync(join(dir, 'abspielen.html'), html)
  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--user-data-dir=${join(dir, 'profile')}`,
    '--remote-debugging-port=0',
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  const port = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startet nicht')), 15000)
    chrome.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
      const found = stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)
      if (!found) return
      clearTimeout(timer)
      resolve(Number(found[1]))
    })
    chrome.on('exit', () => {
      clearTimeout(timer)
      reject(new Error('Chrome ist vor dem Messen beendet'))
    })
  }).catch((error: Error) => {
    chrome.kill()
    rmSync(dir, { recursive: true, force: true })
    fail(error.message)
  })

  try {
    const version = (await fetch(`http://127.0.0.1:${port}/json/version`).then((response) => response.json())) as {
      webSocketDebuggerUrl: string
    }
    const browser = new WebSocket(version.webSocketDebuggerUrl)
    await new Promise<void>((resolve, reject) => {
      browser.addEventListener('open', () => resolve())
      browser.addEventListener('error', () => reject(new Error('keine Verbindung zu Chrome')))
    })
    const browserCdp = cdp(browser)
    const created = (await browserCdp.send('Target.createTarget', { url: 'about:blank' })) as { targetId: string }
    const targets = (await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json())) as Array<{
      id: string
      webSocketDebuggerUrl?: string
    }>
    const target = targets.find((item) => item.id === created.targetId)
    if (!target?.webSocketDebuggerUrl) fail('die Mess-Seite fehlt')
    const page = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise<void>((resolve) => page.addEventListener('open', () => resolve()))
    const session = cdp(page)
    await session.send('Page.enable')
    await session.send('Runtime.enable')

    for (const [width, height] of sizes) {
      await session.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      })
      const loaded = session.once('Page.loadEventFired')
      await session.send('Page.navigate', { url: pageUrl })
      await loaded
      const evaluated = (await session.send('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
          const img = document.querySelector('img.slideshow-watch-picture')
          const page = document.querySelector('.slideshow-page').getBoundingClientRect()
          return {
            winW: window.innerWidth,
            winH: window.innerHeight,
            pageH: Math.round(page.height),
            imgW: img.clientWidth,
            imgH: img.clientHeight,
            naturalWidth: img.naturalWidth,
          }
        })()`,
      })) as { result?: { value?: Shot } }
      const shot = evaluated.result?.value
      if (!shot) fail(`${width}×${height}: keine Messung`)
      if (shot.winW !== width || shot.winH !== height) {
        fail(`${width}×${height}: Fenster ist ${shot.winW}×${shot.winH}`)
      }
      if (!(shot.imgH > 200)) fail(`${width}×${height}: Bild ist ${shot.imgH} px hoch`)
      if (!(shot.imgW > 0) || !(shot.naturalWidth > 2000)) {
        fail(`${width}×${height}: Bildbreite ${shot.imgW}, Datei ${shot.naturalWidth}`)
      }
      if (shot.pageH < height - 2) fail(`${width}×${height}: die Seite füllt das Fenster nicht (${shot.pageH} px)`)
      const frameSize = (await session.send('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
          const frame = document.querySelector('.slideshow-frame')
          return { w: frame.clientWidth, h: frame.clientHeight }
        })()`,
      })) as { result?: { value?: { w: number; h: number } } }
      const area = frameSize.result?.value
      if (!area || area.w < 2 || area.h < 2) fail(`${width}×${height}: der Bildbereich hat keine Grösse`)
      const wide = frameViewBox({ x: 0.32, y: 0.08, w: 0.36, h: 0.36 }, area.w / area.h)
      const placed = (await session.send('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
          const frame = document.querySelector('.slideshow-frame')
          const img = frame.querySelector('img')
          const box = ${JSON.stringify(wide)}
          img.style.left = box.left + '%'
          img.style.top = box.top + '%'
          img.style.width = box.width + '%'
          img.style.height = box.height + '%'
          const fr = frame.getBoundingClientRect()
          const ir = img.getBoundingClientRect()
          const covers = ir.left <= fr.left + 2 && ir.top <= fr.top + 2 && ir.right >= fr.right - 2 && ir.bottom >= fr.bottom - 2
          const full = ${JSON.stringify(frameViewBox({ x: 0, y: 0, w: 1, h: 1 }, area.w / area.h))}
          img.style.left = full.left + '%'
          img.style.top = full.top + '%'
          img.style.width = full.width + '%'
          img.style.height = full.height + '%'
          const irFull = img.getBoundingClientRect()
          return {
            covers,
            topGap: Math.round(irFull.top - fr.top),
            bottomGap: Math.round(fr.bottom - irFull.bottom),
          }
        })()`,
      })) as { result?: { value?: { covers: boolean; topGap: number; bottomGap: number } } }
      const gaps = placed.result?.value
      if (!gaps?.covers) fail(`${width}×${height}: unter dem Ausschnitt bleibt Schwarz`)
      if (Math.abs(gaps.topGap - gaps.bottomGap) > 4) {
        fail(`${width}×${height}: die ganze Ansicht klebt oben (${gaps.topGap} / ${gaps.bottomGap})`)
      }
      console.log(`${width}×${height}: Bild ${shot.imgW}×${shot.imgH}, Seite ${shot.pageH} px, Ausschnitt füllt`)
    }
    browser.close()
    page.close()
  } finally {
    chrome.kill()
    await Promise.race([
      new Promise((resolve) => chrome.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ])
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      /* temporärer Chrome-Ordner */
    }
  }
  console.log('check-slideshow-fit ok')
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : 'unbekannter Fehler')
})
