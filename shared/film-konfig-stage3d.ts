/** Einstellungen für die 3D-Hilfsbühne in der Konfig (Geometrie, noch kein Blender). */

export type KonfigStage3dPreset = 'wide' | 'over-shoulder'

export const KONFIG_STAGE3D_ATTACH_LABEL = '3D-Kamera-Skizze'

export function konfigStage3dCamera(
  preset: KonfigStage3dPreset,
  deskAtWall: boolean,
): { position: [number, number, number]; target: [number, number, number] } {
  const deskZ = deskAtWall ? -1.85 : 0
  const laptop: [number, number, number] = [0, 1.02, deskZ - 0.08]
  if (preset === 'wide') {
    return {
      position: [0, 1.75, 2.4],
      target: [laptop[0], laptop[1] - 0.05, deskZ - 0.35],
    }
  }
  return {
    position: [0.75, 1.58, deskZ + 0.85],
    target: laptop,
  }
}

export function konfigStage3dDeskZ(deskAtWall: boolean): number {
  return deskAtWall ? -1.85 : 0
}