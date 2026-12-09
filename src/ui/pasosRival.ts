// Pasos del turno del rival, sacados de la crónica que etiqueta el motor (accion y territorios).
import { create } from 'zustand'
import type { Entrada, Estado, Intencion } from '../motor'
import { HUMANO, useTienda } from './tienda'

export type Accion = Intencion['tipo']

/** Acciones del turno que se muestran (las demás entradas son producción, avisos, etc.). */
export const VISIBLES: Partial<Record<Accion, { verbo: string; icono?: string; css?: string }>> = {
  explorar: { verbo: 'Explora', icono: 'explorar' },
  expandir: { verbo: 'Se expande', icono: 'expandir' },
  reclutar: { verbo: 'Recluta', icono: 'reclutar' },
  construir: { verbo: 'Construye', icono: 'construir' },
  atacar: { verbo: 'Ataca', icono: 'atacar' },
  saquear: { verbo: 'Saquea', css: 'icono-saquear' },
  mover: { verbo: 'Mueve tropas', icono: 'movimiento_gratuito' },
  deshelar: { verbo: 'Deshiela', css: 'icono-deshelar' },
  mover_ventisca: { verbo: 'Mueve la Ventisca', css: 'ficha-ventisca' },
  abandonar: { verbo: 'Abandona', icono: 'abandonar_territorio' },
  aceptar_contrato: { verbo: 'Acepta un contrato', icono: 'aceptar_contrato' },
  entregar_contrato: { verbo: 'Entrega a un contrato', icono: 'entregar_contrato' },
  descartar_contrato: { verbo: 'Descarta un contrato', icono: 'descartar_contrato' },
}

export interface Paso {
  grupo: number | undefined
  indice: number
  accion: Accion
  verbo: string
  texto: string
  territorios: string[]
}

export const RIVAL = 1 - HUMANO

/** Pasos del último turno (o del turno en curso) del jugador `j`, en orden. */
export function pasosDelTurno(e: Estado, j: number): { pasos: Paso[]; ronda: number | null } {
  const nombre = e.jugadores[j].nombre
  let inicio = -1
  for (let k = e.registro.length - 1; k >= 0; k--) {
    const r = e.registro[k]
    if (r.jugador === j && r.texto === `Turno de ${nombre}.`) {
      inicio = k
      break
    }
  }
  if (inicio < 0) return { pasos: [], ronda: null }
  const pasos: Paso[] = []
  e.registro.slice(inicio + 1).forEach((r: Entrada, k) => {
    if (r.jugador !== j || !r.accion || !VISIBLES[r.accion]) return
    // Un hallazgo o un contrato completado son otra entrada de la misma acción: cuentan como un paso.
    if (pasos.some((p) => p.grupo === r.grupo)) return
    pasos.push({ grupo: r.grupo, indice: inicio + 1 + k, accion: r.accion, verbo: VISIBLES[r.accion]!.verbo, texto: r.texto, territorios: r.territorios ?? [] })
  })
  return { pasos, ronda: e.registro[inicio].ronda }
}

/** Territorios que el jugador señala al pasar el ratón por un paso de la lista. */
export const useSenalado = create<{ territorios: string[]; set: (t: string[]) => void }>((set) => ({
  territorios: [],
  set: (territorios) => set({ territorios }),
}))

/** Cómo resaltar un territorio en el mapa: acción en curso del rival, o señalado en la lista. */
export function useResalteRival(id: string): { verbo: string; principal: boolean; actual: boolean } | null {
  const e = useTienda((s) => s.estado)!
  const senalados = useSenalado((s) => s.territorios)
  const enTurno = e.fase === 'turnos' && e.turno?.jugador === RIVAL
  const { pasos } = pasosDelTurno(e, RIVAL)
  const candidatos = senalados.length ? pasos.filter((p) => p.territorios.join() === senalados.join()) : enTurno ? pasos : []
  const ultimo = senalados.length ? candidatos[0] : candidatos.at(-1)
  if (ultimo?.territorios.includes(id)) return { verbo: ultimo.verbo, principal: ultimo.territorios[0] === id, actual: true }
  if (enTurno && candidatos.some((p) => p.territorios.includes(id))) return { verbo: '', principal: false, actual: false }
  return null
}

