import { useEffect, useState } from 'react'
import { onGameChange, readGame, type GameState } from './gameState'

/** Aktueller Spielstand, frisch bei jeder Änderung. */
export function useGame(): GameState {
  const [game, setGame] = useState<GameState>(() => readGame())
  useEffect(() => onGameChange(() => setGame(readGame())), [])
  return game
}
