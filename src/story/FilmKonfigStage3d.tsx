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

function addRoom(scene: THREE.Scene, deskZ: number) {
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xb8dcc8 })
  const floorMat = new THREE.MeshLambertMaterial({ color: 0xd9c4a0 })
  const woodMat = new THREE.MeshLambertMaterial({ color: 0xe8e4dc })
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x6a6a72 })

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(5, 4), floorMat)
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)

  const back = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.6), wallMat)
  back.position.set(0, 1.3, -2)
  scene.add(back)

  const left = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.6), wallMat)
  left.rotation.y = Math.PI / 2
  left.position.set(-2.5, 1.3, 0)
  scene.add(left)

  const right = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.6), wallMat)
  right.rotation.y = -Math.PI / 2
  right.position.set(2.5, 1.3, 0)
  scene.add(right)

  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.75), woodMat)
  desk.position.set(0, 0.76, deskZ)
  scene.add(desk)

  const chair = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.55), darkMat)
  chair.position.set(0, 0.45, deskZ + 0.42)
  scene.add(chair)

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.55, 4, 8), new THREE.MeshLambertMaterial({ color: 0x7eb8da }))
  body.position.set(0, 1.08, deskZ + 0.38)
  scene.add(body)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), new THREE.MeshLambertMaterial({ color: 0xf0d4b8 }))
  head.position.set(0, 1.48, deskZ + 0.3)
  scene.add(head)

  const laptop = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.02, 0.24), new THREE.MeshLambertMaterial({ color: 0xaaaaaa }))
  laptop.position.set(0, 0.8, deskZ - 0.1)
  laptop.rotation.x = -0.15
  scene.add(laptop)

  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.02), new THREE.MeshLambertMaterial({ color: 0x3a7bd5 }))
  screen.position.set(0, 0.92, deskZ - 0.18)
  screen.rotation.x = -0.35
  scene.add(screen)

  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.6, 0.35), woodMat)
  shelf.position.set(2.0, 0.8, -1.2)
  scene.add(shelf)
}

function clearScene(scene: THREE.Scene) {
  const remove: THREE.Object3D[] = []
  scene.traverse((obj) => {
    if (obj !== scene) remove.push(obj)
  })
  for (const obj of remove) {
    scene.remove(obj)
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose()
      const mat = obj.material
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else mat.dispose()
    }
  }
}

export function FilmKonfigStage3d({ disabled, onCapture, busy }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const frameRef = useRef<number>(0)
  const [preset, setPreset] = useState<KonfigStage3dPreset>('over-shoulder')
  const [deskAtWall, setDeskAtWall] = useState(true)

  const applyCamera = useCallback((p: KonfigStage3dPreset, wall: boolean) => {
    const cam = cameraRef.current
    const controls = controlsRef.current
    if (!cam || !controls) return
    const { position, target } = konfigStage3dCamera(p, wall)
    cam.position.set(...position)
    controls.target.set(...target)
    controls.update()
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xf0f4f8)
    const camera = new THREE.PerspectiveCamera(50, 16 / 10, 0.1, 30)
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(host.clientWidth || 480, 280)
    host.appendChild(renderer.domElement)

    const light = new THREE.DirectionalLight(0xffffff, 1.1)
    light.position.set(2, 4, 3)
    scene.add(light)
    scene.add(new THREE.AmbientLight(0xffffff, 0.55))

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

    const onResize = () => {
      const w = host.clientWidth || 480
      renderer.setSize(w, 280)
      camera.aspect = w / 280
      camera.updateProjectionMatrix()
    }
    window.addEventListener('resize', onResize)

    return () => {
      cancelAnimationFrame(frameRef.current)
      window.removeEventListener('resize', onResize)
      controls.dispose()
      clearScene(scene)
      renderer.dispose()
      host.removeChild(renderer.domElement)
      sceneRef.current = null
      cameraRef.current = null
      rendererRef.current = null
      controlsRef.current = null
    }
  }, [])

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    clearScene(scene)
    addRoom(scene, konfigStage3dDeskZ(deskAtWall))
    applyCamera(preset, deskAtWall)
  }, [deskAtWall, preset, applyCamera])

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
      <div className="film-konfig-stage3d-view" ref={hostRef} />
      <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || busy} onClick={capture}>
        Diese Ansicht als Skizze anhängen
      </button>
    </section>
  )
}