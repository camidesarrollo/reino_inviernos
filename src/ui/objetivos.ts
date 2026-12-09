// Qué se puede pulsar en el mapa según la fase y la acción elegida (solo UX: el motor valida).
import {
  adyacentes,
  claveHex,
  disponibles,
  huecosExplorables,
  proteccion,
  validar,
  type Estado,
  type Hex,
  type Territorio,
} from '../motor'
import { HUMANO, type Modo } from './tienda'

export interface Objetivos {
  territorios: Set<string>
  huecos: Hex[]
  instruccion: string | null
}

/** Mejor origen para expandir a `hacia`: el adyacente propio con más unidades disponibles. */
export function origenExpansion(e: Estado, hacia: Territorio): Territorio | undefined {
  return adyacentes(e, hacia)
    .filter((t) => validar(e, HUMANO, { tipo: 'expandir', desde: t.id, hacia: hacia.id }).ok)
    .sort((a, b) => disponibles(b).length - disponibles(a).length)[0]
}

/** Mejor origen para saquear `obj`: el adyacente propio con más unidades disponibles. */
export function origenSaqueo(e: Estado, obj: Territorio): Territorio | undefined {
  return adyacentes(e, obj)
    .filter((t) => validar(e, HUMANO, { tipo: 'saquear', desde: t.id, objetivo: obj.id }).ok)
    .sort((a, b) => disponibles(b).length - disponibles(a).length)[0]
}

/** Unidades que puede aportar un origen a un ataque. */
export const maxAtaque = (t: Territorio) => Math.max(0, Math.min(2, disponibles(t).length, t.unidades.length - 1))

export function calcularObjetivos(e: Estado, modo: Modo, origen: string | null): Objetivos {
  const vacio: Objetivos = { territorios: new Set(), huecos: [], instruccion: null }
  const propios = e.territorios.filter((t) => t.duenio === HUMANO)
  const ids = (ts: Territorio[]) => new Set(ts.map((t) => t.id))

  // La Ventisca se resuelve antes que nada (§16.1).
  if (e.ventiscaPendiente === HUMANO) {
    return {
      ...vacio,
      territorios: ids(e.territorios.filter((t) => validar(e, HUMANO, { tipo: 'mover_ventisca', territorio: t.id }).ok)),
      instruccion: 'Ventisca: elige dónde dejarla. Ese territorio no producirá, su dueño te da 1 recurso al azar y se congela 1 de sus unidades.',
    }
  }

  if (e.fase === 'produccion' && !e.jugadores[HUMANO].fuegoUsado) {
    return { ...vacio, territorios: new Set(propios.map((t) => t.id)), instruccion: 'Fuego del hogar: elige uno de tus territorios para activarlo una vez más.' }
  }
  if (e.fase !== 'turnos' || e.turno?.jugador !== HUMANO || !modo) return vacio
  switch (modo) {
    case 'explorar':
      return {
        ...vacio,
        huecos: huecosExplorables(e).filter((h) => validar(e, HUMANO, { tipo: 'explorar', hex: h }).ok),
        instruccion: 'Explorar (1 alimento): elige un hueco junto al borde del mapa.',
      }
    case 'expandir':
      return {
        ...vacio,
        territorios: ids(e.territorios.filter((t) => t.duenio === null && origenExpansion(e, t))),
        instruccion: 'Expandir (1 madera): elige un territorio neutral junto a uno tuyo con al menos 2 unidades.',
      }
    case 'reclutar':
      return {
        ...vacio,
        territorios: ids(propios.filter((t) => validar(e, HUMANO, { tipo: 'reclutar', territorio: t.id }).ok)),
        instruccion: 'Reclutar (1 madera, 1 alimento, 1 moneda): elige uno de tus territorios con menos de 3 unidades.',
      }
    case 'construir':
      return {
        ...vacio,
        territorios: ids(propios.filter((t) => !t.edificio && !t.helada)),
        instruccion: 'Construir: elige uno de tus territorios sin edificio.',
      }
    case 'atacar':
      return {
        ...vacio,
        territorios: ids(
          e.territorios.filter(
            (t) => t.duenio !== null && t.duenio !== HUMANO && !proteccion(e, t) && adyacentes(e, t).some((o) => o.duenio === HUMANO && maxAtaque(o) > 0),
          ),
        ),
        instruccion: 'Atacar: elige un territorio enemigo adyacente que no esté protegido.',
      }
    case 'mover':
      if (!origen) {
        return {
          ...vacio,
          territorios: ids(
            propios.filter((t) =>
              adyacentes(e, t).some((d) => validar(e, HUMANO, { tipo: 'mover', desde: t.id, hacia: d.id, unidades: 1 }).ok),
            ),
          ),
          instruccion: 'Movimiento gratuito: elige el territorio de origen.',
        }
      }
      return {
        ...vacio,
        territorios: ids(e.territorios.filter((d) => validar(e, HUMANO, { tipo: 'mover', desde: origen, hacia: d.id, unidades: 1 }).ok)),
        instruccion: 'Movimiento gratuito: elige el destino (propio y adyacente).',
      }
    case 'abandonar':
      return {
        ...vacio,
        territorios: ids(propios.filter((t) => validar(e, HUMANO, { tipo: 'abandonar', territorio: t.id }).ok)),
        instruccion: 'Abandonar: elige un territorio (nunca el último). Sus unidades vuelven a la reserva.',
      }
    case 'saquear':
      return {
        ...vacio,
        territorios: ids(e.territorios.filter((t) => t.duenio !== null && t.duenio !== HUMANO && origenSaqueo(e, t))),
        instruccion: 'Saquear: elige un territorio enemigo junto a uno tuyo. Tu unidad tira el dado contra su defensa: si gana te llevas 2 recursos; si pierde, se congela.',
      }
    case 'deshelar':
      return {
        ...vacio,
        territorios: ids(e.territorios.filter((t) => validar(e, HUMANO, { tipo: 'deshelar', territorio: t.id }).ok)),
        instruccion: 'Deshelar (2 alimentos): elige un territorio helado tuyo o junto a uno tuyo.',
      }
  }
}

export const esHueco = (huecos: Hex[], h: Hex) => huecos.some((x) => claveHex(x) === claveHex(h))
