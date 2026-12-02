import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  konfigStage3dCamera,
  konfigStage3dDeskZ,
  type KonfigStage3dPreset,
} from '../../shared/film-konfig-stage3d'

type Props = {
  disabled?: boolean
  onCapture: (file: File) => void | Promise<void>
  busy?: boolean
}

function addRoom(parent: THREE.Object3D, deskZ: number) {
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xb8dcc8 })
  const floorMat = new THREE.MeshLambertMaterial({ color: 0xd9c4a0 })
  const woodMat = new THREE.MeshLambertMaterial({ color: 0xe8e4dc })
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x6a6a72 })

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(5, 4), floorMat)
  floor.rotation.x = -Math.PI / 2
  parent.add(floor)

  const back = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.6), wallMat)
  back.position.set(0, 1.3, -2)
  parent.add(back)

  const left = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.6), wallMat)
  left.rotation.y = Math.PI / 2
  left.position.set(-2.5, 1.3, 0)
  parent.add(left)

  const right = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.6), wallMat)
  right.rotation.y = -Math.PI / 2
  right.position.set(2.5, 1.3, 0)
  parent.add(right)

  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.75), woodMat)
  desk.position.set(0, 0.76, deskZ)
  parent.add(desk)

  const chair = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.55), darkMat)
  chair.position.set(0, 0.45, deskZ + 0.42)
  parent.add(chair)

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.55, 4, 8), new THREE.MeshLambertMaterial({ color: 0x7eb8da }))
  body.position.set(0, 1.08, deskZ + 0.38)
  parent.add(body)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), new THREE.MeshLambertMaterial({ color: 0xf0d4b8 }))
  head.position.set(0, 1.48, deskZ + 0.3)
  parent.add(head)

  const laptop = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.02, 0.24), new THREE.MeshLambertMaterial({ color: 0xaaaaaa }))
  laptop.position.set(0, 0.8, deskZ - 0.1)
  laptop.rotation.x = -0.15
  parent.add(laptop)

  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.02), new THREE.MeshLambertMaterial({ color: 0x3a7bd5 }))
  screen.position.set(0, 0.92, deskZ - 0.18)
  screen.rotation.x = -0.35
  parent.add(screen)

  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.6, 0.35), woodMat)
  shelf.position.set(2.0, 0.8, -1.2)
  parent.add(shelf)
}

function clearMeshes(parent: THREE.Object3D) {
  const remove = [...parent.children]
  for (const obj of remove) {
    parent.remove(obj)
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose()
      const mat = obj.material
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else mat.dispose()
    }
  }
}

const VIEW_H = 280

export function FilmKonfigStage3d({ disabled, onCapture, busy }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const roomRef = useRef<THREE.Group | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const frameRef = useRef<number>(0)
  const [preset, setPreset] = useState<KonfigStage3dPreset>('over-shoulder')
  const [deskAtWall, setDeskAtWall] = useState(true)
  const [webglError, setWebglError] = useState('')

  const applyCamera = useCallback((p: KonfigStage3dPreset, wall: boolean) => {
    const cam = cameraRef.current
    const controls = controlsRef.current
    if (!cam || !controls) return
    const { position, target } = konfigStage3dCamera(p, wall)
    cam.position.set(...position)
    controls.target.set(...target)
    controls.update()
  }, [])

  const rebuildRoom = useCallback(
    (wall: boolean) => {
      const room = roomRef.current
      if (!room) return
      clearMeshes(room)
      addRoom(room, konfigStage3dDeskZ(wall))
      applyCamera(preset, wall)
    },
    [applyCamera, preset],
  )

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false })
    } catch {
      setWebglError('3D-Vorschau konnte hier nicht starten (WebGL).')
      return
    }
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xf0f4f8)
    const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 30)
    const w = Math.max(host.clientWidth, 320)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(w, VIEW_H)
    renderer.domElement.style.display = 'block'
    host.appendChild(renderer.domElement)

    const room = new THREE.Group()
    scene.add(room)
    roomRef.current = room

    const key = new THREE.DirectionalLight(0xffffff, 1.15)
    key.position.set(2, 4, 3)
    scene.add(key)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x889977, 0.65))

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.maxPolarAngle = Math.PI * 0.48
    controls.minDistance = 0.8
    controls.maxDistance = 5

    sceneRef.current = scene
    cameraRef.current = camera
    rendererRef.current = renderer
    controlsRef.current = controls

    const tick = () => {
      controls.update()
      renderer.render(scene, camera)
      frameRef.current = requestAnimationFrame(tick)
    }
    tick()

    const fitSize = () => {
      const width = Math.max(host.clientWidth, 320)
      renderer.setSize(width, VIEW_H)
      camera.aspect = width / VIEW_H
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(() => fitSize())
    ro.observe(host)
    fitSize()

    return () => {
      cancelAnimationFrame(frameRef.current)
      ro.disconnect()
      controls.dispose()
      clearMeshes(room)
      renderer.dispose()
      if (host.contains(renderer.domElement)) host.removeChild(renderer.domElement)
      sceneRef.current = null
      roomRef.current = null
      cameraRef.current = null
      rendererRef.current = null
      controlsRef.current = null
    }
    // Nur einmal mounten — Raum/Kamera aktualisiert der zweite Effekt.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- WebGL-Kontext nicht bei Preset neu anlegen
  }, [])

  useEffect(() => {
    if (!roomRef.current) return
    rebuildRoom(deskAtWall)
  }, [deskAtWall, preset, rebuildRoom])

  const capture = () => {
    const renderer = rendererRef.current
    const scene = sceneRef.current
    const camera = cameraRef.current
    if (!renderer || !scene || !camera) return
    renderer.render(scene, camera)
    renderer.domElement.toBlob((blob) => {
      if (!blob) return
      void onCapture(new File([blob], 'konfig-3d-skizze.png', { type: 'image/png' }))
    }, 'image/png')
  }

  return (
    <section className="film-konfig-stage3d" aria-label="3D-Kamera im Raum">
      <h3 className="film-konfig-stage3d-title">Kamera im Raum (Hilfsmodell)</h3>
      <p className="muted film-konfig-stage3d-help">
        Grobe Geometrie: Schreibtisch an der Wand, du drehst die Kamera. Die Skizze geht als Anhang an den Maler — kein
        Blender nötig.
      </p>
      <div className="film-konfig-stage3d-toolbar">
        <label className="film-konfig-stage3d-opt">
          <span>Einstellung</span>
          <select
            value={preset}
            disabled={disabled || busy}
            onChange={(e) => setPreset(e.target.value as KonfigStage3dPreset)}
          >
            <option value="wide">Weit — ganzer Raum</option>
            <option value="over-shoulder">Über die Schulter — auf den Bildschirm</option>
          </select>
        </label>
        <label className="film-konfig-stage3d-opt film-konfig-adopt-opt">
          <input
            type="checkbox"
            checked={deskAtWall}
            disabled={disabled || busy}
            onChange={(e) => setDeskAtWall(e.target.checked)}
          />
          <span>Schreibtisch an der hinteren Wand</span>
        </label>
      </div>
      {webglError ? <p className="muted">{webglError}</p> : null}
      <div className="film-konfig-stage3d-view" ref={hostRef} />
      <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || busy || Boolean(webglError)} onClick={capture}>
        Diese Ansicht als Skizze anhängen
      </button>
    </section>
  )
}