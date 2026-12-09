// PRNG determinista (mulberry32) con estado serializable. Ningún Math.random() en el motor.

export function siguiente(estadoRng: number): [number, number] {
  const s = (estadoRng + 0x6d2b79f5) | 0
  let t = s
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  const valor = ((t ^ (t >>> 14)) >>> 0) / 4294967296
  return [valor, s]
}

/** Generador mutable sobre un estado numérico; devuelve el estado final con `estado()`. */
export function crearRng(inicial: number) {
  let s = inicial | 0
  return {
    azar(): number {
      const [v, n] = siguiente(s)
      s = n
      return v
    },
    entero(max: number): number {
      return Math.floor(this.azar() * max)
    },
    barajar<T>(lista: T[]): T[] {
      const a = [...lista]
      for (let i = a.length - 1; i > 0; i--) {
        const j = this.entero(i + 1)
        ;[a[i], a[j]] = [a[j], a[i]]
      }
      return a
    },
    estado: () => s,
  }
}
