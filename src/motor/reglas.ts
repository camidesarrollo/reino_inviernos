// Reglas del juego: creación, validación, aplicación de intenciones y secuencia de fases.
// `validar` dice si una intención es legal; `aplicar` asume que lo es y devuelve un estado nuevo.
import {
  CARTAS_PRODUCCION,
  CARTAS_VENTISCA,
  CONTRATOS,
  EDIFICIOS,
  EVENTOS,
  FICHAS_2J,
  HALLAZGOS,
  HALLAZGOS_2J,
  HIELO_POR_RONDA,
  LOSETAS_2J,
  NOMBRE_RECURSO,
  PARAMETROS,
  RECURSOS,
  RECURSOS_INICIALES,
  TERRENOS,
  vacio,
  VARIANTES,
  VENTISCA,
} from './datos'
import {
  activas,
  activasDesplegadas,
  adyacentesA,
  alcanza,
  bloqueo,
  buscar,
  capacidad,
  costeEdificio,
  disponibles,
  edificiosDe,
  enBorde,
  esUltimoBastion,
  faltaEntregar,
  fuerzaAtaque,
  fuerzaDefensa,
  limiteIntercambios,
  produccionDe,
  proteccion,
  proteccionSaqueo,
  reserva,
  territoriosDe,
  total,
  unidadesDesplegadas,
} from './consultas'
import { claveHex, DISPOSICION_2J, distancia, huecosExplorables } from './mapa'
import { crearRng } from './rng'
import type {
  Color,
  Combate,
  ContratoId,
  Estado,
  EventoId,
  Hallazgo,
  Intencion,
  Jugador,
  DecisionMantenimiento,
  Entrada,
  Recursos,
  Terreno,
  Territorio,
  Variantes,
} from './tipos'

// ---------------------------------------------------------------------------
// Utilidades internas (mutan el borrador `e`, que siempre es una copia)
// ---------------------------------------------------------------------------

function anotar(e: Estado, texto: string, jugador: number | null = null, destacado?: Entrada['destacado']) {
  e.registro.push(destacado ? { ronda: e.ronda, jugador, texto, destacado } : { ronda: e.ronda, jugador, texto })
}

function formatear(r: Partial<Recursos>) {
  const partes = RECURSOS.filter((k) => (r[k] ?? 0) > 0).map((k) => {
    const n = r[k]!
    const nombre = NOMBRE_RECURSO[k]
    return `${n} ${n === 1 ? nombre : nombre === 'madera' ? 'maderas' : nombre + 's'}`
  })
  return partes.length ? partes.join(', ') : 'nada'
}
export { formatear as formatearRecursos }

function nuevaUnidad(e: Estado) {
  return { id: e.siguienteUnidad++, congelada: false, comprometida: false }
}

function sumar(r: Recursos, s: Partial<Recursos>) {
  for (const k of RECURSOS) r[k] += s[k] ?? 0
}

function restar(r: Recursos, s: Partial<Recursos>) {
  for (const k of RECURSOS) r[k] -= s[k] ?? 0
}

function reponerMercado(e: Estado) {
  while (e.mercadoContratos.length < PARAMETROS.mercadoContratos && e.mazoContratos.length > 0) {
    e.mercadoContratos.push(e.mazoContratos.shift()!)
  }
}

function conRng<T>(e: Estado, f: (rng: ReturnType<typeof crearRng>) => T): T {
  const rng = crearRng(e.rng)
  const v = f(rng)
  e.rng = rng.estado()
  return v
}

// ---------------------------------------------------------------------------
// Creación de la partida (§2)
// ---------------------------------------------------------------------------

export interface OpcionesPartida {
  semilla: number
  jugadores: { nombre: string; color: Color; ia: boolean }[]
  rondas?: number
  /** Reglas activables (§21). Por defecto, todas activas. */
  variantes?: Partial<Variantes>
}

export function crearPartida(op: OpcionesPartida): Estado {
  if (op.jugadores.length !== 2) throw new Error('La demo solo admite 2 jugadores')
  const rng = crearRng(op.semilla)
  const variantes: Variantes = { ...VARIANTES, ...op.variantes }

  const terrenos = rng.barajar(
    (Object.entries(LOSETAS_2J) as [Terreno, number][]).flatMap(([t, n]) => Array<Terreno>(n).fill(t)),
  )
  const numeros = rng.barajar(Object.entries(FICHAS_2J).flatMap(([n, c]) => Array<number>(c).fill(Number(n))))
  const losetas = terrenos.map((terreno, i) => ({ terreno, numero: numeros[i] }))

  const reveladas = losetas.slice(0, DISPOSICION_2J.neutrales.length)
  const fichas = variantes.hallazgos
    ? rng.barajar((Object.entries(HALLAZGOS_2J) as [Hallazgo, number][]).flatMap(([h, n]) => Array<Hallazgo>(n).fill(h)))
    : []
  const ocultas = losetas.slice(DISPOSICION_2J.neutrales.length).map((l, i) => ({ ...l, hallazgo: fichas[i] ?? null }))

  let id = 0
  let unidad = 0
  const territorios: Territorio[] = []
  DISPOSICION_2J.aldeas.forEach((hex, j) => {
    territorios.push({
      id: `t${id++}`,
      hex,
      terreno: 'aldea_magica',
      numero: PARAMETROS.numeroAldeaInicial,
      duenio: j,
      unidades: [0, 1].map(() => ({ id: unidad++, congelada: false, comprometida: false })),
      edificio: null,
      inicial: true,
      cambioDuenioRonda: null,
      atacadoEnRonda: null,
      prioridadDe: null,
      helada: false,
    })
  })
  DISPOSICION_2J.neutrales.forEach((hex, i) => {
    territorios.push({
      id: `t${id++}`,
      hex,
      ...reveladas[i],
      duenio: null,
      unidades: [],
      edificio: null,
      inicial: false,
      cambioDuenioRonda: null,
      atacadoEnRonda: null,
      prioridadDe: null,
      helada: false,
    })
  })

  const jugadores: Jugador[] = op.jugadores.map((j) => ({
    ...j,
    recursos: { ...RECURSOS_INICIALES },
    contratos: [],
    completados: [],
    intercambiosUsados: 0,
    edificiosConstruidos: 0,
    exploraciones: 0,
    reliquias: 0,
    ingresoElegido: false,
    fuegoUsado: false,
    mantenimientoHecho: false,
    negociacionTerminada: false,
  }))

  const mazoContratos = rng.barajar(Object.keys(CONTRATOS) as ContratoId[])
  const e: Estado = {
    semilla: op.semilla,
    rng: 0,
    rondas: op.rondas ?? PARAMETROS.rondas,
    variantes,
    ronda: 0,
    fase: 'inicio',
    primerJugador: rng.entero(jugadores.length), // se sortea (§2.3)
    jugadores,
    territorios,
    reservaExploracion: ocultas,
    mazoProduccion: rng.barajar(variantes.ventisca ? [...CARTAS_PRODUCCION, ...CARTAS_VENTISCA] : CARTAS_PRODUCCION),
    descarteProduccion: [],
    cartasProduccion: [],
    ventisca: null,
    ventiscaPendiente: null,
    ultimoCombate: null,
    mazoEventos: rng.barajar(Object.keys(EVENTOS) as EventoId[]),
    eventoActual: null,
    mazoContratos: mazoContratos.slice(PARAMETROS.mercadoContratos),
    mercadoContratos: mazoContratos.slice(0, PARAMETROS.mercadoContratos),
    turno: null,
    oferta: null,
    ofertasRechazadas: [],
    contadorTurnos: 0,
    siguienteUnidad: unidad,
    siguienteTerritorio: id,
    registro: [],
  }
  e.rng = rng.estado()
  anotar(e, `Empieza la partida. Jugador inicial: ${jugadores[e.primerJugador].nombre} (por sorteo).`)
  return avanzar(e)
}

// ---------------------------------------------------------------------------
// Secuencia de la ronda (§6). Avanza hasta la siguiente fase que necesita una decisión.
// ---------------------------------------------------------------------------

const todos = (e: Estado, f: (j: Jugador) => boolean) => e.jugadores.every(f)

function avanzar(e: Estado): Estado {
  for (let guardia = 0; guardia < 100; guardia++) {
    switch (e.fase) {
      case 'inicio':
        iniciarRonda(e)
        e.fase = 'evento'
        break
      case 'evento':
        revelarEvento(e)
        e.fase = 'ingreso_base'
        break
      case 'ingreso_base':
        if (!todos(e, (j) => j.ingresoElegido)) return e
        // Con la variante «revelar por turno» las cartas salen al empezar cada turno (§5.1).
        if (!e.variantes.revelarPorTurno) producir(e, PARAMETROS.cartasProduccionPorRonda, e.primerJugador)
        e.fase = 'produccion'
        break
      case 'produccion':
        if (!todos(e, (j) => j.fuegoUsado) || e.ventiscaPendiente !== null) return e
        e.fase = 'mantenimiento'
        break
      case 'mantenimiento':
        if (!todos(e, (j) => j.mantenimientoHecho)) return e
        e.fase = 'negociacion'
        break
      case 'negociacion':
        if (!todos(e, (j) => j.negociacionTerminada) || e.oferta) return e
        e.oferta = null
        e.fase = 'turnos'
        iniciarTurno(e, e.primerJugador)
        break
      case 'turnos':
        if (e.turno) return e
        e.fase = 'cierre'
        break
      case 'cierre':
        // Almacenamiento (§5.4): quien supere su capacidad elige qué descarta. En la última ronda no importa.
        if (e.ronda < e.rondas && e.jugadores.some((_, j) => excedente(e, j) > 0)) return e
        cerrarRonda(e)
        e.fase = e.ronda >= e.rondas ? 'fin' : 'inicio'
        if (e.fase === 'fin') anotar(e, 'Fin de la partida.')
        break
      case 'fin':
        return e
    }
  }
  throw new Error('avanzar: bucle sin salida')
}

function iniciarRonda(e: Estado) {
  e.ronda++
  if (e.ronda > 1) e.primerJugador = (e.primerJugador + 1) % e.jugadores.length
  for (const j of e.jugadores) {
    j.intercambiosUsados = 0
    j.ingresoElegido = false
    j.fuegoUsado = false
    j.mantenimientoHecho = false
    j.negociacionTerminada = false
  }
  e.oferta = null
  e.ofertasRechazadas = []
  anotar(e, `— Ronda ${e.ronda} de ${e.rondas}. Empieza ${e.jugadores[e.primerJugador].nombre}.`)
}

function revelarEvento(e: Estado) {
  if (e.mazoEventos.length === 0) {
    e.mazoEventos = conRng(e, (r) => r.barajar(Object.keys(EVENTOS) as EventoId[]))
  }
  e.eventoActual = e.mazoEventos.shift()!
  anotar(e, `Evento: ${EVENTOS[e.eventoActual].nombre}. ${EVENTOS[e.eventoActual].efecto}.`)
}

/** Revela `n` cartas de producción y todos producen. Si sale la Ventisca, `quien` debe moverla (§16.1). */
function producir(e: Estado, n: number, quien: number) {
  e.descarteProduccion.push(...e.cartasProduccion)
  e.cartasProduccion = []
  while (e.cartasProduccion.length < n) {
    if (e.mazoProduccion.length === 0) {
      e.mazoProduccion = conRng(e, (r) => r.barajar(e.descarteProduccion))
      e.descarteProduccion = []
    }
    e.cartasProduccion.push(e.mazoProduccion.shift()!)
  }
  const nombres = e.cartasProduccion.map((c) => (c === VENTISCA ? 'Ventisca' : String(c)))
  anotar(e, `Producción: salen ${nombres.join(', ')}.`)
  e.jugadores.forEach((jug, j) => {
    const ganado = vacio()
    const bloqueados: string[] = []
    for (const carta of e.cartasProduccion) {
      for (const t of territoriosDe(e, j)) {
        if (t.numero !== carta) continue
        if (bloqueo(e, t)) bloqueados.push(`${TERRENOS[t.terreno].nombre} (${t.numero})`)
        sumar(ganado, produccionDe(e, t))
      }
    }
    sumar(jug.recursos, ganado)
    anotar(e, `produce ${formatear(ganado)}${bloqueados.length ? ` (bloqueado: ${bloqueados.join(', ')})` : ''}`, j)
  })
  if (e.cartasProduccion.includes(VENTISCA)) {
    e.ventiscaPendiente = quien
    anotar(e, 'saca la Ventisca y debe llevarla a otro territorio.', quien, 'ventisca')
  }
}

/** Mueve la Ventisca (§16.1): bloquea el territorio, roba 1 recurso a su dueño y congela 1 unidad. */
function moverVentisca(e: Estado, j: number, t: Territorio) {
  e.ventisca = t.id
  e.ventiscaPendiente = null
  const partes: string[] = []
  if (t.duenio !== null && t.duenio !== j) {
    const victima = e.jugadores[t.duenio]
    const bolsa = RECURSOS.flatMap((k) => Array<typeof k>(victima.recursos[k]).fill(k))
    if (bolsa.length) {
      const k = bolsa[conRng(e, (r) => r.entero(bolsa.length))]
      victima.recursos[k]--
      e.jugadores[j].recursos[k]++
      partes.push(`roba 1 ${NOMBRE_RECURSO[k]} a ${victima.nombre}`)
    }
  }
  const u = activas(t)[0]
  if (u) {
    u.congelada = true
    partes.push('congela 1 unidad')
  }
  anotar(
    e,
    `lleva la Ventisca a ${TERRENOS[t.terreno].nombre} (${t.numero}): no producirá${partes.length ? '; ' + partes.join(', ') : ''}.`,
    j,
    'ventisca',
  )
}

/** Efecto de la ficha de hallazgo al explorar (§4.4). */
function resolverHallazgo(e: Estado, j: number, t: Territorio, h: Hallazgo) {
  const jug = e.jugadores[j]
  let texto = `${HALLAZGOS[h].nombre}: `
  switch (h) {
    case 'tesoro': {
      const k = RECURSOS.find((r) => (TERRENOS[t.terreno].produce[r] ?? 0) > 0)!
      jug.recursos[k] += 2
      texto += `+2 ${NOMBRE_RECURSO[k] === 'madera' ? 'maderas' : NOMBRE_RECURSO[k] + 's'}.`
      break
    }
    case 'refugio':
      if (reserva(e, j) > 0) {
        t.unidades.push(nuevaUnidad(e))
        t.duenio = j
        t.cambioDuenioRonda = e.ronda
        t.prioridadDe = null
        texto += 'una unidad de tu reserva ocupa el territorio gratis.'
      } else texto += 'no te quedan unidades en la reserva para ocuparlo.'
      break
    case 'reliquia':
      jug.reliquias++
      texto += '+1 de prestigio.'
      break
    case 'emboscada': {
      const victima = territoriosDe(e, j)
        .filter((o) => o.id !== t.id && distancia(o.hex, t.hex) === 1 && o.unidades.length >= 2)
        .sort((a, b) => b.unidades.length - a.unidades.length)[0]
      if (victima) {
        const u = activas(victima)[0] ?? victima.unidades[0]
        victima.unidades = victima.unidades.filter((x) => x !== u)
        texto += `pierdes 1 unidad en ${TERRENOS[victima.terreno].nombre} (${victima.numero}).`
      } else texto += 'tus exploradores escapan por poco.'
      break
    }
    case 'nada':
      texto += 'no encuentras nada.'
      break
  }
  anotar(e, texto, j, 'hallazgo')
}

/** El invierno avanza (§16.2): al cierre se hielan territorios del borde. */
function avanzarInvierno(e: Estado) {
  const n = HIELO_POR_RONDA[e.ronda] ?? 0
  for (let k = 0; k < n; k++) {
    const candidatos = e.territorios.filter((t) => !t.helada && !t.inicial && enBorde(e, t) && !esUltimoBastion(e, t))
    const neutrales = candidatos.filter((t) => t.duenio === null)
    const pool = neutrales.length ? neutrales : candidatos
    if (pool.length === 0) return
    const t = pool[conRng(e, (r) => r.entero(pool.length))]
    t.helada = true
    const congeladas = activas(t)
    congeladas.forEach((u) => (u.congelada = true))
    const quien = t.duenio !== null ? ` de ${e.jugadores[t.duenio].nombre}` : ''
    anotar(
      e,
      `El invierno avanza: ${TERRENOS[t.terreno].nombre} (${t.numero})${quien} queda helado${congeladas.length ? ` y se congelan ${congeladas.length} unidades` : ''}.`,
      null,
      'invierno',
    )
  }
}

/**
 * Mantenimiento (§10.1) con las decisiones del jugador. Trabaja sobre el borrador `e` y devuelve el
 * motivo si la decisión no es válida (entonces `e` queda a medias: validar usa una copia).
 */
function ejecutarMantenimiento(e: Estado, j: number, d: DecisionMantenimiento): string | null {
  const jug = e.jugadores[j]
  const propios = territoriosDe(e, j)
  const ids = new Set(propios.map((t) => t.id))
  for (const parte of [d.disolver, d.congelar, d.reactivar]) {
    for (const [id, n] of Object.entries(parte)) {
      if (!ids.has(id)) return 'Solo puedes decidir sobre tus territorios'
      if (!Number.isInteger(n) || n < 0) return 'Cantidad no válida'
    }
  }
  const yaCongeladas = new Set(propios.flatMap((t) => t.unidades.filter((u) => u.congelada).map((u) => u.id)))
  const partes: string[] = []

  // 1. Disolución voluntaria: activas a la reserva, sin vaciar territorios.
  let disueltas = 0
  for (const t of propios) {
    const n = d.disolver[t.id] ?? 0
    if (n === 0) continue
    if (n > activas(t).length) return 'No hay tantas unidades activas para disolver'
    if (t.unidades.length - n < 1) return 'La disolución no puede dejar un territorio vacío'
    const fuera = activas(t).slice(0, n)
    t.unidades = t.unidades.filter((u) => !fuera.includes(u))
    disueltas += n
  }
  if (disueltas) partes.push(`disuelve ${disueltas}`)

  // 2-4. Pago obligatorio y congelación de las no cubiertas.
  const nActivas = activasDesplegadas(e, j)
  const necesario = Math.ceil(nActivas / 2)
  const pago = Math.min(jug.recursos.alimentos, necesario)
  jug.recursos.alimentos -= pago
  const aCongelar = Math.max(0, nActivas - 2 * pago)
  const elegidas = Object.values(d.congelar).reduce((s, n) => s + n, 0)
  if (elegidas !== aCongelar) return `Debes congelar exactamente ${aCongelar} ${aCongelar === 1 ? 'unidad' : 'unidades'}`
  for (const t of propios) {
    const n = d.congelar[t.id] ?? 0
    if (n > activas(t).length) return 'No hay tantas unidades activas para congelar ahí'
    activas(t).slice(0, n).forEach((u) => (u.congelada = true))
  }
  if (nActivas > 0) partes.push(`paga ${pago} de ${necesario} alimentos por ${nActivas} unidades activas`)
  if (aCongelar) partes.push(`se congelan ${aCongelar}`)

  // 5. Reactivación (1 alimento cada una) de las que ya estaban congeladas; el resto vuelve a la reserva.
  let reactivadas = 0
  let aReserva = 0
  for (const t of propios) {
    const previas = t.unidades.filter((u) => yaCongeladas.has(u.id))
    const n = d.reactivar[t.id] ?? 0
    if (n > previas.length) return 'No hay tantas unidades congeladas para reactivar ahí'
    if (n > jug.recursos.alimentos) return 'No tienes alimentos para reactivar tantas'
    previas.slice(0, n).forEach((u) => (u.congelada = false))
    jug.recursos.alimentos -= n
    reactivadas += n
    for (const u of previas.slice(n)) {
      // Último bastión (§10.2, §17): la última unidad nunca vuelve a la reserva.
      if (unidadesDesplegadas(e, j) <= 1) continue
      t.unidades = t.unidades.filter((x) => x !== u)
      aReserva++
    }
  }
  if (reactivadas) partes.push(`reactiva ${reactivadas} (1 alimento cada una)`)
  if (aReserva) partes.push(`${aReserva} congeladas vuelven a la reserva`)

  // 6. Neutralización.
  for (const t of propios) {
    if (t.unidades.length === 0) {
      partes.push(`${TERRENOS[t.terreno].nombre} (${t.numero}) queda neutral`)
      t.duenio = null
      t.edificio = null
    }
  }
  jug.mantenimientoHecho = true
  anotar(e, `Mantenimiento: ${partes.length ? partes.join('; ') : 'sin unidades activas'}.`, j)
  return null
}

/** Decisión de mantenimiento por defecto: congela donde hay más activas y reactiva todo lo que se puede pagar. */
export function propuestaMantenimiento(e: Estado, j: number): DecisionMantenimiento {
  const d: DecisionMantenimiento = { disolver: {}, congelar: {}, reactivar: {} }
  const propios = territoriosDe(e, j)
  const nActivas = activasDesplegadas(e, j)
  const pago = Math.min(e.jugadores[j].recursos.alimentos, Math.ceil(nActivas / 2))
  let aCongelar = Math.max(0, nActivas - 2 * pago)
  const libres = new Map(propios.map((t) => [t.id, activas(t).length]))
  while (aCongelar > 0) {
    const [id] = [...libres.entries()].sort((a, b) => b[1] - a[1])[0]
    d.congelar[id] = (d.congelar[id] ?? 0) + 1
    libres.set(id, libres.get(id)! - 1)
    aCongelar--
  }
  let comida = e.jugadores[j].recursos.alimentos - pago
  for (const t of propios) {
    const n = Math.min(comida, t.unidades.filter((u) => u.congelada).length)
    if (n > 0) d.reactivar[t.id] = n
    comida -= n
  }
  return d
}

/** Cuánto supera un jugador su capacidad de almacén. */
export function excedente(e: Estado, j: number) {
  return Math.max(0, total(e.jugadores[j].recursos) - capacidad(e, j))
}

/** Descarte por defecto: lo más abundante. */
export function propuestaDescarte(e: Estado, j: number): Recursos {
  const r = { ...e.jugadores[j].recursos }
  const fuera = vacio()
  for (let n = excedente(e, j); n > 0; n--) {
    const k = RECURSOS.reduce((a, b) => (r[b] > r[a] ? b : a))
    r[k]--
    fuera[k]++
  }
  return fuera
}

const claveOferta = (o: { da: Partial<Recursos>; recibe: Partial<Recursos> }) =>
  RECURSOS.map((k) => `${o.da[k] ?? 0}`).join('.') + '>' + RECURSOS.map((k) => `${o.recibe[k] ?? 0}`).join('.')

function iniciarTurno(e: Estado, j: number) {
  e.contadorTurnos++
  e.turno = { jugador: j, numero: e.contadorTurnos, accionesUsadas: 0, movimientoUsado: false, contratoAceptado: false }
  anotar(e, `Turno de ${e.jugadores[j].nombre}.`, j)
  if (e.variantes.revelarPorTurno) producir(e, PARAMETROS.cartasProduccionPorTurno, j)
}

function terminarTurno(e: Estado) {
  const j = e.turno!.jugador
  comprobarContratos(e, j)
  for (const t of e.territorios) {
    if (t.prioridadDe === j) t.prioridadDe = null
    for (const u of t.unidades) u.comprometida = false
  }
  const siguiente = (j + 1) % e.jugadores.length
  if (siguiente === e.primerJugador) e.turno = null
  else iniciarTurno(e, siguiente)
}

function cerrarRonda(e: Estado) {
  if (e.variantes.invierno) avanzarInvierno(e)
  e.eventoActual = null
  reponerMercado(e)
}

// ---------------------------------------------------------------------------
// Contratos (§15)
// ---------------------------------------------------------------------------

function completar(e: Estado, j: number, id: ContratoId) {
  const jug = e.jugadores[j]
  jug.contratos = jug.contratos.filter((c) => c.id !== id)
  jug.completados.push(id)
  anotar(e, `completa «${CONTRATOS[id].nombre}» (+${CONTRATOS[id].prestigio} de prestigio)`, j)
}

/** Contratos de control, construcción, exploración y unidades: al final del turno. */
function comprobarContratos(e: Estado, j: number) {
  const jug = e.jugadores[j]
  for (const c of [...jug.contratos]) {
    const def = CONTRATOS[c.id]
    const n = def.cantidad ?? 0
    let ok = false
    if (def.tipo === 'exploracion') ok = jug.exploraciones - c.exploracionesAlAceptar >= n
    if (def.tipo === 'edificios') ok = edificiosDe(e, j) >= n && jug.edificiosConstruidos > c.edificiosConstruidosAlAceptar
    if (def.tipo === 'unidades') {
      const a = activasDesplegadas(e, j)
      ok = a >= n && a > c.activasAlAceptar
    }
    if (def.tipo === 'control') {
      const nt = territoriosDe(e, j).length
      ok = nt >= n && nt > c.territoriosAlAceptar
    }
    if (ok) completar(e, j, c.id)
  }
}

// ---------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------

export type Resultado = { ok: true } | { ok: false; motivo: string }
const no = (motivo: string): Resultado => ({ ok: false, motivo })
const si: Resultado = { ok: true }

export function validar(e: Estado, j: number, i: Intencion): Resultado {
  const jug = e.jugadores[j]
  if (!jug) return no('Jugador desconocido')
  if (e.fase === 'fin') return no('La partida terminó')

  if (i.tipo === 'mover_ventisca') {
    if (e.ventiscaPendiente !== j) return no('No te toca mover la Ventisca')
    const t = buscar(e, i.territorio)
    if (!t) return no('Elige un territorio')
    if (t.id === e.ventisca) return no('La Ventisca tiene que cambiar de territorio')
    if (esUltimoBastion(e, t)) return no('No puede ir al último territorio de un jugador')
    return si
  }

  switch (i.tipo) {
    case 'ingreso_base':
      if (e.fase !== 'ingreso_base') return no('No es la fase de ingreso base')
      if (jug.ingresoElegido) return no('Ya elegiste tu ingreso base')
      return si
    case 'fuego_hogar': {
      if (e.fase !== 'produccion') return no('No es la fase de producción')
      if (jug.fuegoUsado) return no('Ya usaste el Fuego del hogar')
      const t = buscar(e, i.territorio)
      if (!t || t.duenio !== j) return no('Elige uno de tus territorios')
      return si
    }
    case 'comerciar_banco':
      if (e.fase !== 'negociacion') return no('Solo en la fase de negociación')
      if (jug.negociacionTerminada) return no('Ya terminaste la negociación')
      if (i.da === i.recibe) return no('Elige dos recursos distintos')
      if (jug.recursos[i.da] < PARAMETROS.banco) return no(`Necesitas ${PARAMETROS.banco} de ${NOMBRE_RECURSO[i.da]}`)
      if (jug.intercambiosUsados >= limiteIntercambios(e, j)) return no('No te quedan intercambios esta ronda')
      return si
    case 'terminar_negociacion':
      if (e.fase !== 'negociacion') return no('No es la fase de negociación')
      if (jug.negociacionTerminada) return no('Ya terminaste la negociación')
      return si
    case 'mantenimiento': {
      if (e.fase !== 'mantenimiento') return no('No es la fase de mantenimiento')
      if (jug.mantenimientoHecho) return no('Ya resolviste tu mantenimiento')
      const motivo = ejecutarMantenimiento(structuredClone(e), j, i.decision)
      return motivo ? no(motivo) : si
    }
    case 'ofrecer': {
      if (e.fase !== 'negociacion') return no('Solo en la fase de negociación')
      if (e.oferta) return no('Ya hay una oferta pendiente')
      const otro = (j + 1) % e.jugadores.length
      const nDa = RECURSOS.reduce((s, k) => s + (i.da[k] ?? 0), 0)
      const nRecibe = RECURSOS.reduce((s, k) => s + (i.recibe[k] ?? 0), 0)
      if (nDa === 0 || nRecibe === 0) return no('La oferta debe dar y pedir algo')
      if (RECURSOS.some((k) => (i.da[k] ?? 0) < 0 || (i.recibe[k] ?? 0) < 0)) return no('Cantidad no válida')
      if (!alcanza(jug.recursos, i.da)) return no('No tienes lo que ofreces')
      if (!alcanza(e.jugadores[otro].recursos, i.recibe)) return no(`${e.jugadores[otro].nombre} no tiene lo que pides`)
      if (jug.intercambiosUsados >= limiteIntercambios(e, j)) return no('No te quedan intercambios esta ronda')
      if (e.jugadores[otro].intercambiosUsados >= limiteIntercambios(e, otro)) return no(`${e.jugadores[otro].nombre} no tiene intercambios`)
      if (e.ofertasRechazadas.includes(`${j}:${claveOferta(i)}`)) return no('Ya rechazaron esa misma oferta esta ronda')
      return si
    }
    case 'responder_oferta': {
      if (!e.oferta || e.oferta.para !== j) return no('No tienes ninguna oferta pendiente')
      if (!i.aceptar) return si
      const o = e.oferta
      if (!alcanza(e.jugadores[o.de].recursos, o.da) || !alcanza(jug.recursos, o.recibe)) return no('Ya no hay recursos para ese intercambio')
      return si
    }
    case 'descartar': {
      if (e.fase !== 'cierre') return no('Solo al cierre de la ronda')
      const ex = excedente(e, j)
      if (ex === 0) return no('No superas tu almacén')
      const n = RECURSOS.reduce((s, k) => s + (i.recursos[k] ?? 0), 0)
      if (RECURSOS.some((k) => (i.recursos[k] ?? 0) < 0 || (i.recursos[k] ?? 0) > jug.recursos[k])) return no('Cantidad no válida')
      if (n !== ex) return no(`Debes descartar exactamente ${ex}`)
      return si
    }
  }

  // Acciones del turno.
  if (e.fase !== 'turnos' || !e.turno) return no('No es la fase de turnos')
  if (e.turno.jugador !== j) return no('No es tu turno')
  if (e.ventiscaPendiente !== null) return no('Primero hay que mover la Ventisca')
  const turno = e.turno
  const conAccion = (r: Resultado): Resultado =>
    r.ok && turno.accionesUsadas >= PARAMETROS.acciones ? no('No te quedan acciones') : r

  switch (i.tipo) {
    case 'terminar_turno':
      return si

    case 'explorar': {
      if (e.reservaExploracion.length === 0) return no('La reserva de exploración está agotada')
      if (jug.recursos.alimentos < 1) return no('Explorar cuesta 1 alimento')
      if (!huecosExplorables(e).some((h) => claveHex(h) === claveHex(i.hex))) return no('Elige un hueco junto al borde del mapa')
      return conAccion(si)
    }

    case 'expandir': {
      const desde = buscar(e, i.desde)
      const hacia = buscar(e, i.hacia)
      if (!desde || desde.duenio !== j) return no('El origen debe ser tuyo')
      if (!hacia || hacia.duenio !== null) return no('El destino debe ser neutral')
      if (hacia.unidades.length > 0) return no('El destino tiene unidades')
      if (hacia.helada) return no('El destino está helado: deshiélalo antes')
      if (!adyacentesA(e, desde, hacia)) return no('El destino no es adyacente al origen')
      if (hacia.prioridadDe !== null && hacia.prioridadDe !== j) return no('Otro jugador tiene la prioridad del explorador')
      if (jug.recursos.madera < 1) return no('Expandir cuesta 1 madera')
      if (disponibles(desde).length < 1) return no('No hay unidades activas disponibles en el origen')
      if (desde.unidades.length < 2) return no('El origen debe conservar al menos 1 unidad')
      return conAccion(si)
    }

    case 'reclutar': {
      const t = buscar(e, i.territorio)
      if (!t || t.duenio !== j) return no('Solo puedes reclutar en tus territorios')
      if (t.helada) return no('Está helado: deshiélalo antes')
      if (t.unidades.length >= PARAMETROS.maxUnidadesTerritorio) return no('El territorio ya tiene 3 unidades')
      if (reserva(e, j) < 1) return no('No te quedan unidades en la reserva')
      if (!alcanza(jug.recursos, { madera: 1, alimentos: 1, monedas: 1 })) return no('Reclutar cuesta 1 madera, 1 alimento y 1 moneda')
      return conAccion(si)
    }

    case 'construir': {
      const t = buscar(e, i.territorio)
      if (!t || t.duenio !== j) return no('Solo puedes construir en tus territorios')
      if (t.helada) return no('Está helado: deshiélalo antes')
      if (t.edificio) return no('Ese territorio ya tiene un edificio')
      if (!EDIFICIOS[i.edificio]) return no('Edificio desconocido')
      if (!alcanza(jug.recursos, costeEdificio(e, i.edificio))) return no(`No te alcanza para ${EDIFICIOS[i.edificio].nombre}`)
      return conAccion(si)
    }

    case 'atacar': {
      const obj = buscar(e, i.objetivo)
      if (!obj || obj.duenio === null || obj.duenio === j) return no('El objetivo debe ser un territorio enemigo')
      const p = proteccion(e, obj)
      if (p) return no(p)
      const vistos = new Set<string>()
      let n = 0
      for (const o of i.origenes) {
        if (o.unidades === 0) continue
        const t = buscar(e, o.territorio)
        if (!t || t.duenio !== j) return no('Los orígenes deben ser tuyos')
        if (vistos.has(t.id)) return no('Origen repetido')
        vistos.add(t.id)
        if (!adyacentesA(e, t, obj)) return no('Cada origen debe ser adyacente al objetivo')
        if (o.unidades < 0 || o.unidades > 2) return no('Como máximo 2 unidades por origen')
        if (disponibles(t).length < o.unidades) return no('No hay tantas unidades activas disponibles')
        if (t.unidades.length - o.unidades < 1) return no('Cada origen debe conservar al menos 1 unidad')
        n += o.unidades
      }
      if (n < 1) return no('Elige al menos 1 unidad atacante')
      return conAccion(si)
    }

    case 'mover': {
      if (turno.movimientoUsado) return no('Ya usaste el movimiento gratuito')
      const desde = buscar(e, i.desde)
      const hacia = buscar(e, i.hacia)
      if (!desde || desde.duenio !== j || !hacia || hacia.duenio !== j) return no('Solo entre territorios propios')
      if (desde.id === hacia.id) return no('Elige dos territorios distintos')
      if (hacia.helada) return no('El destino está helado: deshiélalo antes')
      if (!adyacentesA(e, desde, hacia)) return no('Los territorios deben ser adyacentes')
      if (i.unidades < 1 || i.unidades > 2) return no('Puedes mover 1 o 2 unidades')
      if (disponibles(desde).length < i.unidades) return no('No hay tantas unidades activas disponibles')
      if (desde.unidades.length - i.unidades < 1) return no('El origen debe conservar al menos 1 unidad')
      if (hacia.unidades.length + i.unidades > PARAMETROS.maxUnidadesTerritorio) return no('El destino superaría 3 unidades')
      return si
    }

    case 'aceptar_contrato':
      if (turno.contratoAceptado) return no('Ya aceptaste un contrato este turno')
      if (!e.mercadoContratos.includes(i.contrato)) return no('Ese contrato no está en el mercado')
      if (jug.contratos.length >= PARAMETROS.maxContratosActivos) return no('Ya tienes 2 contratos activos')
      return si

    case 'entregar_contrato': {
      const c = jug.contratos.find((x) => x.id === i.contrato)
      if (!c || CONTRATOS[c.id].tipo !== 'entrega') return no('No tienes ese contrato de entrega')
      if (c.entregas >= PARAMETROS.maxEntregas) return no('Ya hiciste 2 entregas a este contrato')
      const falta = faltaEntregar(c.id, c.entregado)
      let n = 0
      for (const k of RECURSOS) {
        const v = i.recursos[k] ?? 0
        if (v < 0 || v > falta[k]) return no('Entregas más de lo que falta')
        if (v > jug.recursos[k]) return no('No tienes esos recursos')
        n += v
      }
      if (n === 0) return no('Elige qué entregar')
      const completa = RECURSOS.every((k) => (i.recursos[k] ?? 0) === falta[k])
      if (c.entregas === PARAMETROS.maxEntregas - 1 && !completa) return no('La segunda entrega tiene que completar el contrato')
      return conAccion(si)
    }

    case 'descartar_contrato': {
      const c = jug.contratos.find((x) => x.id === i.contrato)
      if (!c) return no('No tienes ese contrato')
      if (c.aceptadoTurno === turno.numero) return no('No puedes descartarlo en el turno en que lo aceptaste')
      return conAccion(si)
    }

    case 'abandonar': {
      const t = buscar(e, i.territorio)
      if (!t || t.duenio !== j) return no('Ese territorio no es tuyo')
      if (turno.accionesUsadas > 0) return no('Solo antes de tu primera acción')
      if (territoriosDe(e, j).length <= 1) return no('No puedes abandonar tu último territorio')
      return si
    }

    case 'saquear': {
      if (!e.variantes.saqueo) return no('El saqueo no está activo en esta partida')
      const obj = buscar(e, i.objetivo)
      const desde = buscar(e, i.desde)
      if (!obj || obj.duenio === null || obj.duenio === j) return no('El objetivo debe ser un territorio enemigo')
      const p = proteccionSaqueo(e, obj)
      if (p) return no(p)
      if (!desde || desde.duenio !== j) return no('El saqueador sale de un territorio tuyo')
      if (!adyacentesA(e, desde, obj)) return no('El objetivo debe ser adyacente')
      if (disponibles(desde).length < 1) return no('No hay ninguna unidad activa disponible en el origen')
      return conAccion(si)
    }

    case 'deshelar': {
      const t = buscar(e, i.territorio)
      if (!t || !t.helada) return no('Elige un territorio helado')
      if (t.duenio !== j && !territoriosDe(e, j).some((o) => adyacentesA(e, o, t))) return no('Debe ser tuyo o estar junto a uno tuyo')
      if (jug.recursos.alimentos < PARAMETROS.costeDeshelar) return no(`Deshelar cuesta ${PARAMETROS.costeDeshelar} alimentos`)
      return conAccion(si)
    }
  }
}

// ---------------------------------------------------------------------------
// Aplicación
// ---------------------------------------------------------------------------

export function aplicar(estado: Estado, j: number, i: Intencion): Estado {
  const e = structuredClone(estado)
  const jug = e.jugadores[j]
  const desdeEntrada = e.registro.length
  const territoriosAntes = e.territorios.length
  const usarAccion = () => e.turno!.accionesUsadas++

  switch (i.tipo) {
    case 'ingreso_base':
      jug.recursos[i.recurso]++
      jug.ingresoElegido = true
      anotar(e, `Ingreso base: elige 1 ${NOMBRE_RECURSO[i.recurso]}`, j)
      break

    case 'fuego_hogar': {
      const t = buscar(e, i.territorio)!
      const r = produccionDe(e, t)
      sumar(jug.recursos, r)
      jug.fuegoUsado = true
      anotar(e, `Fuego del hogar en ${TERRENOS[t.terreno].nombre} (${t.numero}): ${formatear(r)}`, j)
      break
    }

    case 'comerciar_banco':
      jug.recursos[i.da] -= PARAMETROS.banco
      jug.recursos[i.recibe] += 1
      jug.intercambiosUsados++
      anotar(e, `Banco: ${PARAMETROS.banco} ${NOMBRE_RECURSO[i.da]} → 1 ${NOMBRE_RECURSO[i.recibe]}`, j)
      break

    case 'terminar_negociacion':
      jug.negociacionTerminada = true
      break

    case 'mantenimiento':
      ejecutarMantenimiento(e, j, i.decision)
      break

    case 'ofrecer': {
      const otro = (j + 1) % e.jugadores.length
      e.oferta = { de: j, para: otro, da: i.da, recibe: i.recibe }
      anotar(e, `ofrece ${formatear(i.da)} a cambio de ${formatear(i.recibe)}`, j)
      break
    }

    case 'responder_oferta': {
      const o = e.oferta!
      e.oferta = null
      if (i.aceptar) {
        const de = e.jugadores[o.de]
        restar(de.recursos, o.da)
        sumar(de.recursos, o.recibe)
        restar(jug.recursos, o.recibe)
        sumar(jug.recursos, o.da)
        de.intercambiosUsados++
        jug.intercambiosUsados++
        anotar(e, `acepta la oferta de ${de.nombre}`, j)
      } else {
        e.ofertasRechazadas.push(`${o.de}:${claveOferta(o)}`)
        anotar(e, `rechaza la oferta de ${e.jugadores[o.de].nombre}`, j)
      }
      break
    }

    case 'descartar':
      restar(jug.recursos, i.recursos)
      anotar(e, `supera su almacén (${capacidad(e, j)}) y descarta ${formatear(i.recursos)}`, j)
      break

    case 'explorar': {
      const { hallazgo, ...loseta } = e.reservaExploracion.shift()!
      jug.recursos.alimentos--
      jug.exploraciones++
      const nuevo: Territorio = {
        id: `t${e.siguienteTerritorio++}`,
        hex: i.hex,
        ...loseta,
        duenio: null,
        unidades: [],
        edificio: null,
        inicial: false,
        cambioDuenioRonda: null,
        atacadoEnRonda: null,
        prioridadDe: j,
        helada: false,
      }
      e.territorios.push(nuevo)
      usarAccion()
      anotar(e, `explora y descubre ${TERRENOS[loseta.terreno].nombre} (${loseta.numero})`, j)
      if (hallazgo) resolverHallazgo(e, j, nuevo, hallazgo)
      break
    }

    case 'mover_ventisca':
      moverVentisca(e, j, buscar(e, i.territorio)!)
      break

    case 'saquear':
      saquear(e, j, buscar(e, i.desde)!, buscar(e, i.objetivo)!)
      usarAccion()
      break

    case 'deshelar': {
      const t = buscar(e, i.territorio)!
      t.helada = false
      jug.recursos.alimentos -= PARAMETROS.costeDeshelar
      usarAccion()
      anotar(e, `deshiela ${TERRENOS[t.terreno].nombre} (${t.numero}) por ${PARAMETROS.costeDeshelar} alimentos`, j)
      break
    }

    case 'expandir': {
      const desde = buscar(e, i.desde)!
      const hacia = buscar(e, i.hacia)!
      const u = disponibles(desde)[0]
      desde.unidades = desde.unidades.filter((x) => x.id !== u.id)
      hacia.unidades.push(u)
      hacia.duenio = j
      hacia.cambioDuenioRonda = e.ronda
      hacia.prioridadDe = null
      jug.recursos.madera--
      usarAccion()
      anotar(e, `se expande a ${TERRENOS[hacia.terreno].nombre} (${hacia.numero})`, j)
      break
    }

    case 'reclutar': {
      const t = buscar(e, i.territorio)!
      restar(jug.recursos, { madera: 1, alimentos: 1, monedas: 1 })
      t.unidades.push(nuevaUnidad(e))
      usarAccion()
      anotar(e, `recluta una unidad en ${TERRENOS[t.terreno].nombre} (${t.numero})`, j)
      break
    }

    case 'construir': {
      const t = buscar(e, i.territorio)!
      restar(jug.recursos, costeEdificio(e, i.edificio))
      t.edificio = i.edificio
      jug.edificiosConstruidos++
      usarAccion()
      anotar(e, `construye ${EDIFICIOS[i.edificio].nombre} en ${TERRENOS[t.terreno].nombre} (${t.numero})`, j)
      break
    }

    case 'atacar':
      combatir(e, j, i)
      usarAccion()
      break

    case 'mover': {
      const desde = buscar(e, i.desde)!
      const hacia = buscar(e, i.hacia)!
      const mov = disponibles(desde).slice(0, i.unidades)
      desde.unidades = desde.unidades.filter((u) => !mov.includes(u))
      hacia.unidades.push(...mov)
      e.turno!.movimientoUsado = true
      anotar(e, `mueve ${i.unidades} ${i.unidades === 1 ? 'unidad' : 'unidades'} a ${TERRENOS[hacia.terreno].nombre} (${hacia.numero})`, j)
      break
    }

    case 'aceptar_contrato':
      e.mercadoContratos = e.mercadoContratos.filter((c) => c !== i.contrato)
      reponerMercado(e)
      jug.contratos.push({
        id: i.contrato,
        aceptadoRonda: e.ronda,
        aceptadoTurno: e.turno!.numero,
        entregado: vacio(),
        entregas: 0,
        territoriosAlAceptar: territoriosDe(e, j).length,
        activasAlAceptar: activasDesplegadas(e, j),
        edificiosConstruidosAlAceptar: jug.edificiosConstruidos,
        exploracionesAlAceptar: jug.exploraciones,
      })
      e.turno!.contratoAceptado = true
      anotar(e, `acepta el contrato «${CONTRATOS[i.contrato].nombre}»`, j)
      break

    case 'entregar_contrato': {
      const c = jug.contratos.find((x) => x.id === i.contrato)!
      restar(jug.recursos, i.recursos)
      sumar(c.entregado, i.recursos)
      c.entregas++
      usarAccion()
      anotar(e, `entrega ${formatear(i.recursos)} a «${CONTRATOS[c.id].nombre}»`, j)
      if (total(faltaEntregar(c.id, c.entregado)) === 0) completar(e, j, c.id)
      break
    }

    case 'descartar_contrato':
      jug.contratos = jug.contratos.filter((c) => c.id !== i.contrato)
      usarAccion()
      anotar(e, `descarta el contrato «${CONTRATOS[i.contrato].nombre}»`, j)
      break

    case 'abandonar': {
      const t = buscar(e, i.territorio)!
      t.unidades = []
      t.duenio = null
      t.edificio = null
      anotar(e, `abandona ${TERRENOS[t.terreno].nombre} (${t.numero})`, j)
      break
    }

    case 'terminar_turno':
      terminarTurno(e)
      break
  }
  etiquetar(e, j, i, desdeEntrada, territoriosAntes)
  return avanzar(e)
}

/** Territorios que toca una intención (para resaltarlos en el mapa). */
function territoriosDeIntencion(e: Estado, i: Intencion, territoriosAntes: number): string[] {
  switch (i.tipo) {
    case 'expandir':
    case 'mover':
      return [i.desde, i.hacia]
    case 'atacar':
      return [i.objetivo, ...i.origenes.filter((o) => o.unidades > 0).map((o) => o.territorio)]
    case 'saquear':
      return [i.objetivo, i.desde]
    case 'reclutar':
    case 'construir':
    case 'abandonar':
    case 'deshelar':
    case 'mover_ventisca':
    case 'fuego_hogar':
      return [i.territorio]
    case 'explorar':
      return e.territorios.slice(territoriosAntes).map((t) => t.id)
    default:
      return []
  }
}

/** Marca las entradas que acaba de escribir el jugador con la acción y los territorios afectados. */
function etiquetar(e: Estado, j: number, i: Intencion, desde: number, territoriosAntes: number) {
  const territorios = territoriosDeIntencion(e, i, territoriosAntes)
  for (const entrada of e.registro.slice(desde)) {
    if (entrada.jugador !== j) continue
    entrada.accion = i.tipo
    entrada.grupo = desde
    if (territorios.length) entrada.territorios = territorios
  }
}

/**
 * Combate (§12). Con la variante `dados` cada bando suma 1d6 a su fuerza: pierde 1 unidad solo quien
 * pierde la tirada y, si gana el atacante, conquista y saquea 1 recurso (§12.4). Sin ella, combate
 * determinista: el atacante siempre pierde 1 unidad (§12.2 y §12.3).
 */
function combatir(e: Estado, j: number, i: Extract<Intencion, { tipo: 'atacar' }>) {
  const obj = buscar(e, i.objetivo)!
  const defensor = obj.duenio!
  obj.atacadoEnRonda = e.ronda
  const conDados = e.variantes.dados

  // Sacar a los atacantes de sus orígenes (recordando de dónde vienen).
  const atacantes: { u: Territorio['unidades'][number]; origen: Territorio }[] = []
  for (const o of i.origenes) {
    if (o.unidades === 0) continue
    const t = buscar(e, o.territorio)!
    const sel = disponibles(t).slice(0, o.unidades)
    t.unidades = t.unidades.filter((u) => !sel.includes(u))
    for (const u of sel) atacantes.push({ u, origen: t })
  }
  const n = atacantes.length
  const fa = fuerzaAtaque(e, n)
  const fd = fuerzaDefensa(obj)
  const dadoAtaque = conDados ? conRng(e, (r) => r.entero(6) + 1) : null
  const dadoDefensa = conDados ? conRng(e, (r) => r.entero(6) + 1) : null
  const gana = fa + (dadoAtaque ?? 0) > fd + (dadoDefensa ?? 0)

  // Sin dados, el atacante siempre pierde 1 unidad (vuelve a su reserva). Con dados, solo si pierde.
  if (!conDados || !gana) atacantes.pop()
  for (const a of atacantes) a.u.comprometida = true
  const nombreObj = `${TERRENOS[obj.terreno].nombre} (${obj.numero})`
  const tirada = conDados ? ` (${fa}+🎲${dadoAtaque} = ${fa + dadoAtaque!} contra ${fd}+🎲${dadoDefensa} = ${fd + dadoDefensa!})` : ` (fuerza ${fa} contra defensa ${fd})`
  let texto = `ataca ${nombreObj} de ${e.jugadores[defensor].nombre} con ${n}${tirada}: `
  let conquista = false
  const botin: Combate['botin'] = []

  const quitarActivaDefensor = () => {
    const u = obj.unidades.find((x) => !x.congelada)
    if (u) obj.unidades = obj.unidades.filter((x) => x !== u)
    return Boolean(u)
  }

  if (!gana) {
    texto += 'gana el defensor. El atacante pierde 1 unidad.'
    for (const a of atacantes) a.origen.unidades.push(a.u)
  } else if (atacantes.length === 0) {
    const perdio = quitarActivaDefensor()
    texto += `gana el atacante, pero sin supervivientes no hay conquista.${perdio ? ' El defensor pierde 1 unidad.' : ''}`
  } else {
    conquista = true
    quitarActivaDefensor()
    // Retirada del defensor: activas a territorios propios adyacentes con espacio; congeladas a la reserva.
    const retirada = activas(obj)
    let salvadas = 0
    for (const u of retirada) {
      const refugio = e.territorios.find(
        (t) => t.duenio === defensor && t.id !== obj.id && adyacentesA(e, t, obj) && t.unidades.length < PARAMETROS.maxUnidadesTerritorio,
      )
      if (refugio) {
        refugio.unidades.push(u)
        salvadas++
      }
    }
    obj.unidades = []
    const entran = atacantes.slice(0, PARAMETROS.maxUnidadesTerritorio)
    for (const a of atacantes.slice(PARAMETROS.maxUnidadesTerritorio)) a.origen.unidades.push(a.u)
    obj.unidades = entran.map((a) => a.u)
    obj.duenio = j
    obj.cambioDuenioRonda = e.ronda
    texto += `¡conquista! Entran ${entran.length}; el defensor pierde 1 unidad${salvadas ? ` y retira ${salvadas}` : ''}.`
    if (obj.edificio) texto += ` El ${EDIFICIOS[obj.edificio].nombre} pasa al conquistador.`
    // Saqueo (§12.4): 1 recurso al azar del defensor.
    if (conDados) {
      const victima = e.jugadores[defensor]
      const bolsa = RECURSOS.flatMap((k) => Array<typeof k>(victima.recursos[k]).fill(k))
      if (bolsa.length) {
        const k = bolsa[conRng(e, (r) => r.entero(bolsa.length))]
        victima.recursos[k]--
        e.jugadores[j].recursos[k]++
        botin.push(k)
        texto += ` Saquea 1 ${NOMBRE_RECURSO[k]}.`
      }
    }
  }
  anotar(e, texto, j, conDados ? 'combate' : undefined)
  e.ultimoCombate = {
    tipo: 'ataque',
    entrada: e.registro.length - 1,
    atacante: j,
    defensor,
    objetivo: obj.id,
    unidades: n,
    fuerzaAtaque: fa,
    fuerzaDefensa: fd,
    dadoAtaque,
    dadoDefensa,
    gana,
    conquista,
    botin,
  }
}

/**
 * Saqueo (§12.5): una unidad activa asalta un territorio enemigo adyacente sin moverse. Cada bando suma
 * 1d6 a su fuerza (1 contra la defensa). Si gana, roba 2 recursos al azar; si pierde, se congela.
 */
function saquear(e: Estado, j: number, desde: Territorio, obj: Territorio) {
  const defensor = obj.duenio!
  obj.atacadoEnRonda = e.ronda
  const u = disponibles(desde)[0]
  const fa = fuerzaAtaque(e, 1)
  const fd = fuerzaDefensa(obj)
  const dadoAtaque = conRng(e, (r) => r.entero(6) + 1)
  const dadoDefensa = conRng(e, (r) => r.entero(6) + 1)
  const gana = fa + dadoAtaque > fd + dadoDefensa
  const botin: Combate['botin'] = []
  const victima = e.jugadores[defensor]
  let texto = `saquea ${TERRENOS[obj.terreno].nombre} (${obj.numero}) de ${victima.nombre} desde ${TERRENOS[desde.terreno].nombre} (${fa}+🎲${dadoAtaque} = ${fa + dadoAtaque} contra ${fd}+🎲${dadoDefensa} = ${fd + dadoDefensa}): `
  if (gana) {
    for (let k = 0; k < PARAMETROS.botinSaqueo; k++) {
      const bolsa = RECURSOS.flatMap((r) => Array<typeof r>(victima.recursos[r]).fill(r))
      if (!bolsa.length) break
      const r = bolsa[conRng(e, (x) => x.entero(bolsa.length))]
      victima.recursos[r]--
      e.jugadores[j].recursos[r]++
      botin.push(r)
    }
    u.comprometida = true
    texto += botin.length ? `¡éxito! Se lleva ${formatear(Object.fromEntries(botin.map((r) => [r, botin.filter((x) => x === r).length])))}.` : '¡éxito!, pero no había nada que llevarse.'
  } else {
    u.congelada = true
    texto += 'los defensores lo rechazan y el saqueador vuelve congelado.'
  }
  anotar(e, texto, j, 'combate')
  e.ultimoCombate = {
    tipo: 'saqueo',
    entrada: e.registro.length - 1,
    atacante: j,
    defensor,
    objetivo: obj.id,
    unidades: 1,
    fuerzaAtaque: fa,
    fuerzaDefensa: fd,
    dadoAtaque,
    dadoDefensa,
    gana,
    conquista: false,
    botin,
  }
}
