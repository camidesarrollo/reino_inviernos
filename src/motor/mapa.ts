// Geometría hexagonal (coordenadas axiales, punta hacia arriba).
import type { Estado, Hex, Territorio } from './tipos'

const VECINOS: Hex[] = [
  { q: 1, r: 0 },
  { q: -1, r: 0 },
  { q: 0, r: 1 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
  { q: -1, r: 1 },
]

export const claveHex = (h: Hex) => `${h.q},${h.r}`

export const vecinosHex = (h: Hex): Hex[] => VECINOS.map((d) => ({ q: h.q + d.q, r: h.r + d.r }))

export const distancia = (a: Hex, b: Hex) =>
  (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2

export function territorioEn(estado: Estado, h: Hex): Territorio | undefined {
  return estado.territorios.find((t) => t.hex.q === h.q && t.hex.r === h.r)
}

export function adyacentes(estado: Estado, t: Territorio): Territorio[] {
  const claves = new Set(vecinosHex(t.hex).map(claveHex))
  return estado.territorios.filter((o) => claves.has(claveHex(o.hex)))
}

/** Posiciones vacías junto al borde del mapa, donde se puede revelar una loseta (§4.3). */
export function huecosExplorables(estado: Estado): Hex[] {
  const ocupadas = new Set(estado.territorios.map((t) => claveHex(t.hex)))
  const vistos = new Map<string, Hex>()
  for (const t of estado.territorios) {
    for (const v of vecinosHex(t.hex)) {
      const k = claveHex(v)
      if (!ocupadas.has(k)) vistos.set(k, v)
    }
  }
  return [...vistos.values()]
}

/**
 * Disposición inicial para 2 jugadores: dos Aldeas a distancia 3 (no adyacentes, y en la ronda 1
 * los territorios iniciales están protegidos) con 8 neutrales revelados entre ellas.
 * Es simétrica respecto al centro de la arista entre (0,0) y (1,0): (q, r) ↔ (1 − q, −r).
 * Con distancia 4 los reinos casi nunca llegaban a tocarse en 6 rondas.
 */
export const DISPOSICION_2J = {
  aldeas: [
    { q: -1, r: 0 },
    { q: 2, r: 0 },
  ] as Hex[],
  neutrales: [
    { q: 0, r: 0 },
    { q: 1, r: 0 },
    { q: 0, r: -1 },
    { q: 1, r: 1 },
    { q: -1, r: 1 },
    { q: 2, r: -1 },
    { q: 0, r: 1 },
    { q: 1, r: -1 },
  ] as Hex[],
}
