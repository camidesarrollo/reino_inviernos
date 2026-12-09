import { useEffect, useState } from 'react'
import type { Entrada } from '../motor'
import { COLOR_CSS } from './arte'
import { useTienda } from './tienda'

const TITULO: Record<NonNullable<Entrada['destacado']>, { titulo: string; simbolo: string }> = {
  hallazgo: { titulo: 'Hallazgo', simbolo: '✦' },
  ventisca: { titulo: '¡Ventisca!', simbolo: '❄' },
  invierno: { titulo: 'El invierno avanza', simbolo: '❅' },
  combate: { titulo: '¡Combate!', simbolo: '⚔' },
}

/** Anuncia sobre el mapa los momentos destacados (hallazgos, Ventisca, hielo) durante unos segundos. */
export function AvisoDestacado() {
  const e = useTienda((s) => s.estado)!
  const [visto, setVisto] = useState(e.registro.length)
  const [aviso, setAviso] = useState<Entrada | null>(null)

  // Entradas nuevas de la crónica desde el último render: se ajusta el estado durante el render.
  if (e.registro.length !== visto) {
    const nuevo = e.registro.slice(visto).filter((r) => r.destacado && r.destacado !== 'combate').at(-1)
    setVisto(e.registro.length)
    if (nuevo) setAviso(nuevo)
  }

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 5500)
    return () => clearTimeout(t)
  }, [aviso])

  if (!aviso?.destacado) return null
  const { titulo, simbolo } = TITULO[aviso.destacado]
  const jug = aviso.jugador !== null ? e.jugadores[aviso.jugador] : null
  return (
    <button
      type="button"
      onClick={() => setAviso(null)}
      className="aviso-destacado panel absolute top-2 left-1/2 z-20 flex max-w-lg -translate-x-1/2 items-center gap-3 px-4 py-2 text-left"
      role="status"
    >
      <span className={`medalla medalla-${aviso.destacado}`}>{simbolo}</span>
      <span>
        <span className="titulo-panel block text-sm text-oro">{titulo}</span>
        <span className="text-sm text-hielo-50">
          {jug && <b style={{ color: COLOR_CSS[jug.color] }}>{jug.nombre}</b>} {aviso.texto}
        </span>
      </span>
    </button>
  )
}
