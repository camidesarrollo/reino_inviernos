// Consultas puras sobre el estado (no lo modifican).
import { BONO_EDIFICIO, CONTRATOS, EDIFICIOS, PARAMETROS, RECURSOS, TERRENOS, vacio } from './datos'
import { adyacentes, distancia } from './mapa'
import type { ContratoId, Edificio, Estado, Recursos, Territorio } from './tipos'

export const adyacentesA = (_e: Estado, a: Territorio, b: Territorio) => distancia(a.hex, b.hex) === 1

export const territoriosDe = (e: Estado, j: number) => e.territorios.filter((t) => t.duenio === j)

export const buscar = (e: Estado, id: string) => e.territorios.find((t) => t.id === id)

export const total = (r: Recursos) => RECURSOS.reduce((s, k) => s + r[k], 0)

export const unidadesDesplegadas = (e: Estado, j: number) =>
  territoriosDe(e, j).reduce((s, t) => s + t.unidades.length, 0)

export const reserva = (e: Estado, j: number) => PARAMETROS.unidadesPorJugador - unidadesDesplegadas(e, j)

export const activasDesplegadas = (e: Estado, j: number) =>
  territoriosDe(e, j).reduce((s, t) => s + t.unidades.filter((u) => !u.congelada).length, 0)

export const congeladasDesplegadas = (e: Estado, j: number) =>
  territoriosDe(e, j).reduce((s, t) => s + t.unidades.filter((u) => u.congelada).length, 0)

/** Unidades activas que todavía pueden actuar este turno. */
export const disponibles = (t: Territorio) => t.unidades.filter((u) => !u.congelada && !u.comprometida)

export const activas = (t: Territorio) => t.unidades.filter((u) => !u.congelada)

export const edificiosDe = (e: Estado, j: number) => territoriosDe(e, j).filter((t) => t.edificio).length

export const capacidad = (e: Estado, j: number) =>
  PARAMETROS.capacidadInicial + 5 * territoriosDe(e, j).filter((t) => t.edificio === 'almacen').length

export function limiteIntercambios(e: Estado, j: number) {
  const mercados = territoriosDe(e, j).filter((t) => t.edificio === 'mercado').length
  const evento = e.eventoActual === 'mercado_invernal' ? 1 : 0
  return Math.min(PARAMETROS.intercambiosMax, PARAMETROS.intercambiosBase + mercados + evento)
}

export function costeEdificio(e: Estado, ed: Edificio): Recursos {
  const c = { ...vacio(), ...EDIFICIOS[ed].coste }
  if (e.eventoActual === 'temporada_construccion') c.madera = Math.max(1, c.madera - 1)
  return c
}

export const alcanza = (r: Recursos, coste: Partial<Recursos>) => RECURSOS.every((k) => r[k] >= (coste[k] ?? 0))

/** Motivo por el que un territorio no se puede atacar ahora, o null si se puede (§12.1). */
export function proteccion(e: Estado, t: Territorio): string | null {
  if (t.duenio === null) return 'Es neutral'
  if (t.inicial && e.ronda === 1) return 'Los territorios iniciales no se pueden atacar en la ronda 1'
  if (t.cambioDuenioRonda === e.ronda) return 'Cambió de dueño esta ronda: está protegido'
  if (t.atacadoEnRonda === e.ronda) return 'Ya fue atacado esta ronda'
  if (territoriosDe(e, t.duenio).length === 1) return 'Es el último bastión de su dueño'
  return null
}

/** Por qué un territorio no produce ahora (Ventisca o hielo), o null si produce (§16). */
export function bloqueo(e: Estado, t: Territorio): string | null {
  if (t.helada) return 'Está helado: no produce hasta deshelarlo'
  if (e.ventisca === t.id) return 'La Ventisca está aquí: no produce'
  return null
}

/** Recursos que produce un territorio cada vez que se activa; 0 si la Ventisca o el hielo lo bloquean. */
export function produccionDe(e: Estado, t: Territorio): Recursos {
  return bloqueo(e, t) ? vacio() : produccionBase(e, t)
}

/** Producción del territorio sin tener en cuenta bloqueos (terreno + evento + edificio). */
export function produccionBase(e: Estado, t: Territorio): Recursos {
  const r = { ...vacio(), ...TERRENOS[t.terreno].produce }
  if (e.eventoActual === 'nevadas' && t.terreno === 'bosque_encantado') r.madera = Math.max(0, r.madera - 1)
  if (e.eventoActual === 'cosecha' && t.terreno === 'lago_congelado') r.alimentos += 1
  if (e.eventoActual === 'deshielo' && t.terreno === 'lago_congelado') r.monedas += 1
  const bono = t.edificio ? BONO_EDIFICIO[t.edificio] : undefined
  if (bono) r[bono] += 1
  return r
}

export function fuerzaDefensa(t: Territorio) {
  return activas(t).length + (t.edificio === 'fortaleza' ? 1 : 0)
}

export function fuerzaAtaque(e: Estado, unidades: number) {
  return Math.max(0, unidades - (e.eventoActual === 'vientos_helados' ? 1 : 0))
}

/** Territorio en el borde del mapa: le falta algún vecino (por ahí avanza el hielo). */
export const enBorde = (e: Estado, t: Territorio) => adyacentes(e, t).length < 6

/** Último territorio de su dueño: la Ventisca y el hielo no lo tocan. */
export const esUltimoBastion = (e: Estado, t: Territorio) => t.duenio !== null && territoriosDe(e, t.duenio).length === 1

/** Motivo por el que un territorio no se puede saquear ahora, o null si se puede (§12.5). */
export function proteccionSaqueo(e: Estado, t: Territorio): string | null {
  if (t.duenio === null) return 'Es neutral'
  if (e.ronda === 1) return 'No se puede saquear en la ronda 1'
  if (t.atacadoEnRonda === e.ronda) return 'Ya fue atacado o saqueado esta ronda'
  if (territoriosDe(e, t.duenio).length === 1) return 'Es el último bastión de su dueño'
  return null
}

/** Probabilidad (0–1) de que gane el atacante con dados: fuerza + 1d6 contra fuerza + 1d6, empate para el defensor. */
export function probabilidadVictoria(fa: number, fd: number) {
  let gana = 0
  for (let a = 1; a <= 6; a++) for (let d = 1; d <= 6; d++) if (fa + a > fd + d) gana++
  return gana / 36
}

/** Territorios propios adyacentes a un objetivo, desde donde se puede atacar o expandir. */
export const origenesPara = (e: Estado, j: number, objetivo: Territorio) =>
  adyacentes(e, objetivo).filter((t) => t.duenio === j)

export function faltaEntregar(id: ContratoId, entregado: Recursos): Recursos {
  const req = { ...vacio(), ...CONTRATOS[id].entrega }
  const f = vacio()
  for (const k of RECURSOS) f[k] = Math.max(0, req[k] - entregado[k])
  return f
}

/** Prestigio actual según §19 (es el definitivo si se calcula al final). */
export function prestigio(e: Estado, j: number) {
  const ts = territoriosDe(e, j)
  const territorios = ts.reduce((s, t) => s + TERRENOS[t.terreno].prestigio, 0)
  const edificios = ts.filter((t) => t.edificio).length
  const contratos = e.jugadores[j].completados.reduce((s, c) => s + CONTRATOS[c].prestigio, 0)
  const reliquias = e.jugadores[j].reliquias
  return { territorios, edificios, contratos, reliquias, total: territorios + edificios + contratos + reliquias }
}

/** Clasificación final con los desempates de §19. Empates persistentes comparten puesto. */
export function clasificacion(e: Estado) {
  const filas = e.jugadores.map((jug, j) => ({
    jugador: j,
    nombre: jug.nombre,
    ...prestigio(e, j),
    nContratos: jug.completados.length,
    santuarios: territoriosDe(e, j).filter((t) => t.terreno === 'santuario_invierno').length,
    nTerritorios: territoriosDe(e, j).length,
    nEdificios: edificiosDe(e, j),
  }))
  const clave = (f: (typeof filas)[number]) => [f.total, f.nContratos, f.santuarios, f.nTerritorios, f.nEdificios]
  filas.sort((a, b) => {
    const ka = clave(a)
    const kb = clave(b)
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i]
    return 0
  })
  const ganadores = filas.filter((f) => clave(f).join() === clave(filas[0]).join()).map((f) => f.jugador)
  return { filas, ganadores }
}
