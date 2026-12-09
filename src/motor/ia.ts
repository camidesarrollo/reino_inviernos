// IA heurística para la demo: decide una intención cada vez. Es pura y determinista.
// No busca jugar perfecto, solo dar una partida razonable y probar todas las reglas.
import { CONTRATOS, EDIFICIOS, PARAMETROS, RECURSOS, TERRENOS } from './datos'
import {
  activasDesplegadas,
  alcanza,
  bloqueo,
  capacidad,
  costeEdificio,
  disponibles,
  edificiosDe,
  esUltimoBastion,
  faltaEntregar,
  fuerzaAtaque,
  fuerzaDefensa,
  limiteIntercambios,
  origenesPara,
  prestigio,
  probabilidadVictoria,
  produccionBase,
  proteccion,
  proteccionSaqueo,
  reserva,
  territoriosDe,
  total,
} from './consultas'
import { adyacentes, distancia, huecosExplorables } from './mapa'
import { excedente, propuestaDescarte, propuestaMantenimiento, validar } from './reglas'
import type { ContratoId, Edificio, Estado, Intencion, Recurso, Territorio } from './tipos'

/** Probabilidad relativa de cada número en el mazo de producción (1 carta del 2 y del 12, 2 del resto). */
const frecuencia = (n: number) => (n === 2 || n === 12 ? 1 : 2)

/** Dónde dejar la Ventisca: el mejor territorio rival (producción, unidades que congelar y botín). */
function destinoVentisca(e: Estado, j: number): string {
  const candidatos = e.territorios.filter((t) => t.id !== e.ventisca && !esUltimoBastion(e, t))
  const valor = (t: Territorio) => {
    if (t.duenio === j) return -100 + (t.helada ? 50 : 0) // solo si no queda otra; mejor donde ya no produce
    const prod = total(produccionBase(e, t)) * frecuencia(t.numero)
    if (t.duenio === null) return t.helada ? -1 : 0
    const botin = total(e.jugadores[t.duenio].recursos) > 0 ? 3 : 0
    return 10 + (t.helada ? 0 : prod) + botin + Math.min(1, t.unidades.filter((u) => !u.congelada).length) * 2
  }
  return candidatos.sort((a, b) => valor(b) - valor(a))[0].id
}

/** Cuánto le hace falta cada recurso al jugador (más alto = más necesario). */
function necesidad(e: Estado, j: number): Record<Recurso, number> {
  const r = e.jugadores[j].recursos
  const mantenimiento = Math.ceil(activasDesplegadas(e, j) / 2)
  return {
    madera: 3 - r.madera,
    alimentos: mantenimiento + 2 - r.alimentos,
    monedas: 1 - r.monedas,
    cristales: 1 - r.cristales,
  }
}

function valorTerritorio(e: Estado, j: number, t: Territorio) {
  const nec = necesidad(e, j)
  const prod = produccionBase(e, t)
  const util = RECURSOS.reduce((s, k) => s + prod[k] * (1 + Math.max(0, nec[k]) * 0.5), 0)
  return util * frecuencia(t.numero) + (TERRENOS[t.terreno].prestigio - 1) * 3
}

const posible = (e: Estado, j: number, i: Intencion) => validar(e, j, i).ok

/** Una decisión de la IA y la razón, en lenguaje de jugador (para el consejero del humano). */
export interface Consejo {
  intencion: Intencion
  motivo: string
}

const nombre = (t: Territorio) => `${TERRENOS[t.terreno].nombre} (${t.numero})`
const buscarT = (e: Estado, id: string) => e.territorios.find((t) => t.id === id)!
const NOMBRE_REC: Record<Recurso, string> = { madera: 'madera', cristales: 'cristales', alimentos: 'alimentos', monedas: 'monedas' }

/** Por qué ese recurso es el que más falta. */
function motivoRecurso(e: Estado, j: number, k: Recurso): string {
  const r = e.jugadores[j].recursos
  const cuantos = (n: number, uno: string, varios: string) => (n === 0 ? `no te queda ${uno}` : n === 1 ? `solo tienes 1 ${uno}` : `solo tienes ${n} ${varios}`)
  const frase = (t: string) => t[0].toUpperCase() + t.slice(1)
  if (k === 'alimentos') {
    const mant = Math.ceil(activasDesplegadas(e, j) / 2)
    return `Tus unidades comerán ${mant} ${mant === 1 ? 'alimento' : 'alimentos'} en el mantenimiento y ${cuantos(r.alimentos, 'alimento', 'alimentos')}: las que no coman se congelan.`
  }
  if (k === 'madera') return `${frase(cuantos(r.madera, 'madera', 'maderas'))}, y la necesitas para expandirte, construir y reclutar.`
  if (k === 'monedas') return `${frase(cuantos(r.monedas, 'moneda', 'monedas'))}, y hacen falta para reclutar y para muchos contratos.`
  return `${frase(cuantos(r.cristales, 'cristal', 'cristales'))}, y hacen falta para edificios y contratos.`
}

export function decidir(e: Estado, j: number): Intencion | null {
  return aconsejar(e, j)?.intencion ?? null
}

/** Lo que haría la IA en el lugar del jugador `j`, con el porqué. `null` si no le toca decidir nada. */
export function aconsejar(e: Estado, j: number): Consejo | null {
  const jug = e.jugadores[j]
  if (e.ventiscaPendiente === j) {
    const t = buscarT(e, destinoVentisca(e, j))
    const rival = t.duenio !== null && t.duenio !== j
    return {
      intencion: { tipo: 'mover_ventisca', territorio: t.id },
      motivo: rival
        ? `Es el territorio del rival que más le hace perder: deja de producir mientras la Ventisca siga allí${t.unidades.some((u) => !u.congelada) ? ', se le congela 1 unidad (y defiende peor ante un ataque o un saqueo)' : ''}${total(e.jugadores[t.duenio!].recursos) > 0 ? ' y le robas 1 recurso' : ''}.`
        : 'No hay un territorio rival mejor; así no bloqueas ninguno de los tuyos que esté produciendo.',
    }
  }
  switch (e.fase) {
    case 'ingreso_base': {
      if (jug.ingresoElegido) return null
      const nec = necesidad(e, j)
      const recurso = RECURSOS.reduce((a, b) => (nec[b] > nec[a] ? b : a))
      return { intencion: { tipo: 'ingreso_base', recurso }, motivo: motivoRecurso(e, j, recurso) }
    }
    case 'produccion': {
      if (jug.fuegoUsado) return null
      // El mejor territorio que no esté bloqueado por la Ventisca o el hielo.
      const fuego = (t: Territorio) => (bloqueo(e, t) ? -1000 : 0) + valorTerritorio(e, j, t) / frecuencia(t.numero)
      const mejor = territoriosDe(e, j).sort((a, b) => fuego(b) - fuego(a))[0]
      return {
        intencion: { tipo: 'fuego_hogar', territorio: mejor.id },
        motivo: `Es tu territorio que más produce de lo que te falta${mejor.edificio ? ' (y su edificio suma)' : ''}. Los números raros salen poco, así que el Fuego del hogar les saca más partido.`,
      }
    }
    case 'mantenimiento': {
      if (jug.mantenimientoHecho) return null
      const activas = activasDesplegadas(e, j)
      const necesario = Math.ceil(activas / 2)
      return {
        intencion: { tipo: 'mantenimiento', decision: propuestaMantenimiento(e, j) },
        motivo:
          jug.recursos.alimentos >= necesario
            ? `Tienes comida suficiente (${jug.recursos.alimentos}) para tus ${activas} unidades; con lo que sobre se reactivan las congeladas.`
            : `Solo te llega para alimentar a ${2 * jug.recursos.alimentos} de ${activas}; se congelan las de los territorios con más unidades, que son los que menos lo notan.`,
      }
    }
    case 'negociacion': {
      if (e.oferta?.para === j) {
        const aceptar = aceptaOferta(e, j)
        return {
          intencion: { tipo: 'responder_oferta', aceptar },
          motivo: aceptar ? 'Lo que recibes te hace más falta que lo que entregas.' : 'Lo que tendrías que entregar te hace más falta que lo que te dan (o no te quedan intercambios).',
        }
      }
      if (jug.negociacionTerminada) return null
      return (
        comerciar(e, j) ?? {
          intencion: { tipo: 'terminar_negociacion' },
          motivo: 'No tienes 3 de ningún recurso que te sobre, así que un cambio en el banco te dejaría peor.',
        }
      )
    }
    case 'cierre':
      if (excedente(e, j) === 0) return null
      return {
        intencion: { tipo: 'descartar', recursos: propuestaDescarte(e, j) },
        motivo: 'Descarta de lo que más tienes: es lo que menos vas a echar de menos.',
      }
    case 'turnos':
      if (e.turno?.jugador !== j) return null
      return jugarTurno(e, j)
    default:
      return null
  }
}

/** Acepta si lo que recibe le hace más falta que lo que entrega (valor según su necesidad). */
function aceptaOferta(e: Estado, j: number): boolean {
  const o = e.oferta!
  if (e.jugadores[j].intercambiosUsados >= limiteIntercambios(e, j)) return false
  if (!alcanza(e.jugadores[j].recursos, o.recibe)) return false
  const nec = necesidad(e, j)
  const valor = (r: Partial<Record<Recurso, number>>) =>
    RECURSOS.reduce((s, k) => s + (r[k] ?? 0) * (1 + Math.max(0, nec[k]) * 0.6 - (nec[k] < -2 ? 0.4 : 0)), 0)
  // `da` es lo que ofrece el otro (lo que recibe la IA); `recibe` es lo que pide (lo que entrega la IA).
  return valor(o.da) >= valor(o.recibe) * 1.1
}

function comerciar(e: Estado, j: number): Consejo | null {
  const r = e.jugadores[j].recursos
  if (e.jugadores[j].intercambiosUsados >= limiteIntercambios(e, j)) return null
  const nec = necesidad(e, j)
  const da = RECURSOS.filter((k) => r[k] >= PARAMETROS.banco && nec[k] + PARAMETROS.banco <= 1).sort((a, b) => nec[a] - nec[b])[0]
  if (!da) return null
  const recibe = RECURSOS.filter((k) => k !== da && nec[k] > 0).sort((a, b) => nec[b] - nec[a])[0]
  if (!recibe) return null
  return {
    intencion: { tipo: 'comerciar_banco', da, recibe },
    motivo: `Tienes ${NOMBRE_REC[da]} de sobra (${r[da]}) y ${NOMBRE_REC[recibe]} es lo que más te falta. ${motivoRecurso(e, j, recibe)}`,
  }
}

function jugarTurno(e: Estado, j: number): Consejo {
  const turno = e.turno!
  const jug = e.jugadores[j]
  const quedan = PARAMETROS.acciones - turno.accionesUsadas
  const r = jug.recursos

  // Contrato gratis: el más asequible del mercado.
  if (!turno.contratoAceptado && jug.contratos.length < PARAMETROS.maxContratosActivos) {
    const c = elegirContrato(e, j)
    if (c && posible(e, j, { tipo: 'aceptar_contrato', contrato: c }))
      return {
        intencion: { tipo: 'aceptar_contrato', contrato: c },
        motivo: `Aceptar un contrato por turno es gratis y este da ${CONTRATOS[c].prestigio} de prestigio; es el que tienes más a mano (${CONTRATOS[c].requisito.toLowerCase()}).`,
      }
  }

  // Movimiento gratuito: llevar unidades sobrantes a la frontera.
  if (!turno.movimientoUsado) {
    const m = moverAFrontera(e, j)
    if (m) return m
  }

  if (quedan > 0) {
    // 1. Completar un contrato de entrega si ya se puede.
    for (const c of jug.contratos) {
      if (CONTRATOS[c.id].tipo !== 'entrega') continue
      const falta = faltaEntregar(c.id, c.entregado)
      if (alcanza(r, falta)) {
        const i: Intencion = { tipo: 'entregar_contrato', contrato: c.id, recursos: falta }
        if (posible(e, j, i)) return { intencion: i, motivo: `Ya tienes lo que pide «${CONTRATOS[c.id].nombre}»: entrégalo y gana ${CONTRATOS[c.id].prestigio} de prestigio.` }
      }
    }

    // 2. Atacar si conquista con seguridad (sin dados) o con buenas opciones (con dados).
    const ataque = planearAtaque(e, j)
    if (ataque) return ataque

    // 2b. Saquear a un vecino con buenas opciones y recursos que robar.
    const saqueo = planearSaqueo(e, j)
    if (saqueo) return saqueo

    // 3. Preparar un ataque: reforzar hasta 3 un territorio junto a un enemigo débil.
    if (reserva(e, j) > 0 && alcanza(r, { madera: 1, alimentos: 2, monedas: 1 })) {
      for (const obj of e.territorios) {
        if (obj.duenio === null || obj.duenio === j || territoriosDe(e, obj.duenio).length < 2) continue
        if (fuerzaDefensa(obj) > 2) continue
        const base = origenesPara(e, j, obj).find((t) => t.unidades.length < 3 && !t.helada)
        if (base)
          return {
            intencion: { tipo: 'reclutar', territorio: base.id },
            motivo: `${nombre(obj)} del rival solo tiene defensa ${fuerzaDefensa(obj)}. Reforzando ${nombre(base)}, que está al lado, podrás atacarlo con más fuerza en tu próxima acción.`,
          }
      }
    }

    // 3b. Deshelar un territorio propio que produzca bien, si sobra comida.
    const des = planearDeshielo(e, j)
    if (des) return des

    // 4. Expandir a un neutral adyacente.
    if (r.madera >= 1) {
      const exp = planearExpansion(e, j)
      if (exp) return exp
    }

    // 4b. Explorar en busca de hallazgos (tesoros, reliquias, refugios) si sobra comida.
    const mantAhora = Math.ceil(activasDesplegadas(e, j) / 2)
    if (e.variantes.hallazgos && quedan >= 2 && r.alimentos >= mantAhora + 2 && e.reservaExploracion.length > 0) {
      const propios = territoriosDe(e, j)
      const hueco = huecosExplorables(e).find((h) => propios.some((t) => distancia(t.hex, h) === 1))
      if (hueco)
        return {
          intencion: { tipo: 'explorar', hex: hueco },
          motivo: 'Te sobra comida y te quedan acciones: explorar descubre territorios nuevos y puede dar hallazgos (tesoros, reliquias, refugios).',
        }
    }

    // 4c. Deshelar un neutral valioso junto a la frontera para poder expandirse después.
    if (quedan >= 2 && r.madera >= 1 && r.alimentos >= PARAMETROS.costeDeshelar + Math.floor(mantAhora / 2)) {
      const helado = e.territorios
        .filter((t) => t.helada && t.duenio === null && territoriosDe(e, j).some((o) => o.unidades.length >= 2 && distancia(o.hex, t.hex) === 1))
        .sort((a, b) => valorTerritorio(e, j, b) - valorTerritorio(e, j, a))[0]
      if (helado && valorTerritorio(e, j, helado) >= 2) {
        const i: Intencion = { tipo: 'deshelar', territorio: helado.id }
        if (posible(e, j, i)) return { intencion: i, motivo: `${nombre(helado)} es un territorio valioso junto a tu frontera; deshelarlo ahora te permite expandirte allí después.` }
      }
    }

    // 4. Construir si alcanza sin comprometer el mantenimiento.
    const cons = planearConstruccion(e, j)
    if (cons) return cons

    // 5. Reclutar si hay reserva y comida de sobra.
    const mant = Math.ceil((activasDesplegadas(e, j) + 1) / 2)
    if (reserva(e, j) > 0 && r.madera >= 1 && r.monedas >= 1 && r.alimentos >= 2) {
      const destino = territoriosDe(e, j)
        .filter((t) => t.unidades.length < PARAMETROS.maxUnidadesTerritorio && !t.helada)
        .sort((a, b) => fronteraScore(e, j, b) - fronteraScore(e, j, a))[0]
      if (destino)
        return {
          intencion: { tipo: 'reclutar', territorio: destino.id },
          motivo: `Tienes recursos de sobra y más unidades te dejan expandirte y defenderte. ${nombre(destino)} es tu territorio más expuesto (frontera con neutrales o con el rival).`,
        }
    }

    // 6. Explorar cerca de sus territorios si sobra comida y puede reclamar después.
    if (r.alimentos >= mant && r.madera >= 2 && quedan >= 2 && e.reservaExploracion.length > 0) {
      const propios = territoriosDe(e, j).filter((t) => t.unidades.length >= 2 && disponibles(t).length > 0)
      const hueco = huecosExplorables(e).find((h) => propios.some((t) => distancia(t.hex, h) === 1))
      if (hueco)
        return {
          intencion: { tipo: 'explorar', hex: hueco },
          motivo: 'Tienes comida y madera de sobra: explora junto a tus tropas para poder reclamar el territorio después.',
        }
    }
  }
  return {
    intencion: { tipo: 'terminar_turno' },
    motivo:
      quedan > 0
        ? 'Nada de lo que puedes hacer ahora compensa lo que cuesta; guarda los recursos para el mantenimiento y para el turno siguiente.'
        : 'Ya has gastado todas tus acciones principales.',
  }
}

/** Interés de reforzar un territorio: vecinos no propios, y mucho más si hay un enemigo atacable. */
function fronteraScore(e: Estado, j: number, t: Territorio) {
  const vecinos = adyacentes(e, t)
  const neutrales = vecinos.filter((o) => o.duenio === null).length
  const enemigos = vecinos.filter((o) => o.duenio !== null && o.duenio !== j).length
  return neutrales + enemigos * 4 - t.unidades.length
}

function elegirContrato(e: Estado, j: number): ContratoId | null {
  const r = e.jugadores[j].recursos
  let mejor: ContratoId | null = null
  let puntos = 0
  for (const id of e.mercadoContratos) {
    const def = CONTRATOS[id]
    let factible = 0
    if (def.tipo === 'entrega') {
      const req = def.entrega!
      const tiene = RECURSOS.reduce((s, k) => s + Math.min(r[k], req[k] ?? 0), 0)
      const necesita = RECURSOS.reduce((s, k) => s + (req[k] ?? 0), 0)
      factible = tiene / necesita
    } else if (def.tipo === 'exploracion') factible = e.reservaExploracion.length > 0 ? 0.9 : 0
    else if (def.tipo === 'control') factible = territoriosDe(e, j).length >= def.cantidad! - 1 ? 0.8 : 0.2
    else if (def.tipo === 'edificios') factible = edificiosDe(e, j) >= def.cantidad! - 1 ? 0.7 : 0.2
    else if (def.tipo === 'unidades') factible = activasDesplegadas(e, j) >= def.cantidad! - 1 ? 0.7 : 0.2
    const p = def.prestigio * factible
    if (factible >= 0.5 && p > puntos) {
      puntos = p
      mejor = id
    }
  }
  return mejor
}

function moverAFrontera(e: Estado, j: number): Consejo | null {
  let mejor: { i: Intencion; ganancia: number; desde: Territorio; hacia: Territorio } | null = null
  for (const desde of territoriosDe(e, j)) {
    if (desde.unidades.length < 2 || disponibles(desde).length < 1) continue
    for (const hacia of adyacentes(e, desde)) {
      if (hacia.duenio !== j || hacia.unidades.length >= 3) continue
      const ganancia = fronteraScore(e, j, hacia) - fronteraScore(e, j, desde)
      if (ganancia < 3) continue
      const i: Intencion = { tipo: 'mover', desde: desde.id, hacia: hacia.id, unidades: 1 }
      if (posible(e, j, i) && (!mejor || ganancia > mejor.ganancia)) mejor = { i, ganancia, desde, hacia }
    }
  }
  if (!mejor) return null
  return {
    intencion: mejor.i,
    motivo: `El movimiento es gratis: ${nombre(mejor.desde)} está en la retaguardia y ${nombre(mejor.hacia)} da a la frontera, donde la unidad sirve para expandirte o defenderte.`,
  }
}

function planearSaqueo(e: Estado, j: number): Consejo | null {
  if (!e.variantes.saqueo) return null
  const rival = (j + 1) % e.jugadores.length
  const detras = prestigio(e, j).total < prestigio(e, rival).total
  let mejor: { i: Intencion; p: number; obj: Territorio; desde: Territorio } | null = null
  for (const obj of e.territorios) {
    if (obj.duenio === null || obj.duenio === j || proteccionSaqueo(e, obj)) continue
    const botin = total(e.jugadores[obj.duenio].recursos)
    if (botin < 2) continue
    const p = probabilidadVictoria(fuerzaAtaque(e, 1), fuerzaDefensa(obj))
    const umbral = detras || botin >= 7 ? 0.4 : 0.5
    if (p < umbral) continue
    // El saqueador sale del territorio propio con más unidades disponibles (si se congela, molesta menos).
    const desde = origenesPara(e, j, obj)
      .filter((t) => disponibles(t).length > 0)
      .sort((a, b) => disponibles(b).length - disponibles(a).length)[0]
    if (!desde) continue
    const i: Intencion = { tipo: 'saquear', desde: desde.id, objetivo: obj.id }
    if (posible(e, j, i) && (!mejor || p > mejor.p)) mejor = { i, p, obj, desde }
  }
  if (!mejor) return null
  const { obj, p } = mejor
  return {
    intencion: mejor.i,
    motivo: `${e.jugadores[obj.duenio!].nombre} guarda ${total(e.jugadores[obj.duenio!].recursos)} recursos y ${nombre(obj)} defiende con ${fuerzaDefensa(obj)}: un saqueo sale bien ${Math.round(p * 100)} de cada 100 veces y te llevas ${PARAMETROS.botinSaqueo}. Si falla, tu unidad solo se congela${detras ? '. Vas por detrás: hay que arriesgar' : ''}.`,
  }
}

function planearAtaque(e: Estado, j: number): Consejo | null {
  const objetivos = e.territorios.filter((t) => t.duenio !== null && t.duenio !== j && !proteccion(e, t))
  const rival = (j + 1) % e.jugadores.length
  const detras = prestigio(e, j).total < prestigio(e, rival).total
  let mejor: { i: Intencion; valor: number; obj: Territorio; n: number; fd: number } | null = null
  for (const obj of objetivos) {
    const fd = fuerzaDefensa(obj)
    const origenes = origenesPara(e, j, obj).map((t) => ({
      t,
      max: Math.min(2, disponibles(t).length, t.unidades.length - 1),
    }))
    const maxTotal = origenes.reduce((s, o) => s + Math.max(0, o.max), 0)
    let n: number
    let valor: number
    // Lo que se gana: el prestigio del territorio pasa de un lado a otro (cuenta doble) y el edificio con él.
    const premio = 2 * TERRENOS[obj.terreno].prestigio + (obj.edificio ? 2 : 0)
    if (e.variantes.dados) {
      n = Math.min(maxTotal, PARAMETROS.maxUnidadesTerritorio)
      if (n < 1) continue
      const p = probabilidadVictoria(fuerzaAtaque(e, n), fd)
      // Ataca con buenas opciones; si va perdiendo, o el premio es grande, se arriesga más.
      const umbral = detras || premio >= 4 ? 0.4 : 0.5
      if (p < umbral) continue
      valor = p * (premio + 1) - (1 - p) * 1.5
    } else {
      // Mínimo de unidades para ganar y que quede al menos 1 superviviente.
      n = 2
      while (n <= maxTotal && fuerzaAtaque(e, n) <= fd) n++
      if (n > maxTotal) continue
      valor = TERRENOS[obj.terreno].prestigio + (obj.edificio ? 2 : 0) - n * 0.3
    }
    let resto = n
    const reparto = origenes.map((o) => {
      const k = Math.min(Math.max(0, o.max), resto)
      resto -= k
      return { territorio: o.t.id, unidades: k }
    })
    const i: Intencion = { tipo: 'atacar', objetivo: obj.id, origenes: reparto.filter((x) => x.unidades > 0) }
    if (posible(e, j, i) && (!mejor || valor > mejor.valor)) mejor = { i, valor, obj, n, fd }
  }
  if (!mejor) return null
  const { obj, n, fd } = mejor
  const fa = fuerzaAtaque(e, n)
  const premio = `${nombre(obj)} vale ${TERRENOS[obj.terreno].prestigio} de prestigio${obj.edificio ? ' y tiene edificio' : ''}, y se lo quitas al rival`
  return {
    intencion: mejor.i,
    motivo: e.variantes.dados
      ? `Con ${n} ${n === 1 ? 'unidad' : 'unidades'} atacas con fuerza ${fa} + 1 dado contra su defensa ${fd} + 1 dado: ganas ${Math.round(probabilidadVictoria(fa, fd) * 100)} de cada 100 veces. ${premio}. Si ganas no pierdes ninguna unidad y le robas 1 recurso; si pierdes, solo pierdes 1 unidad${detras ? '. Vas por detrás en prestigio: merece arriesgar' : ''}.`
      : `Con ${n} unidades atacas con fuerza ${fa} contra su defensa ${fd}: ganas seguro. ${premio}.`,
  }
}

function planearExpansion(e: Estado, j: number): Consejo | null {
  let mejor: { i: Intencion; valor: number; hacia: Territorio } | null = null
  for (const desde of territoriosDe(e, j)) {
    if (desde.unidades.length < 2 || disponibles(desde).length < 1) continue
    for (const hacia of adyacentes(e, desde)) {
      if (hacia.duenio !== null || hacia.unidades.length > 0) continue
      const i: Intencion = { tipo: 'expandir', desde: desde.id, hacia: hacia.id }
      if (!posible(e, j, i)) continue
      const valor = valorTerritorio(e, j, hacia)
      if (!mejor || valor > mejor.valor) mejor = { i, valor, hacia }
    }
  }
  if (!mejor) return null
  const t = mejor.hacia
  const prod = RECURSOS.filter((k) => (produccionBase(e, t)[k] ?? 0) > 0).map((k) => NOMBRE_REC[k])
  return {
    intencion: mejor.i,
    motivo: `Más territorio es más producción y prestigio. ${nombre(t)} es el mejor vecino libre${prod.length ? `: da ${prod.join(' y ')}` : ''}${frecuencia(t.numero) > 1 ? ' y su número sale a menudo' : ''}.`,
  }
}

function planearDeshielo(e: Estado, j: number): Consejo | null {
  const r = e.jugadores[j].recursos
  const reservaComida = Math.floor(activasDesplegadas(e, j) / 2)
  if (r.alimentos < PARAMETROS.costeDeshelar + reservaComida) return null
  const t = territoriosDe(e, j)
    .filter((x) => x.helada)
    .sort((a, b) => valorTerritorio(e, j, b) - valorTerritorio(e, j, a))[0]
  if (!t) return null
  const i: Intencion = { tipo: 'deshelar', territorio: t.id }
  return posible(e, j, i) ? { intencion: i, motivo: `${nombre(t)} está helado y no produce. Te sobra comida para deshelarlo y que vuelva a darte recursos.` } : null
}

function planearConstruccion(e: Estado, j: number): Consejo | null {
  const r = e.jugadores[j].recursos
  const libres = territoriosDe(e, j).filter((t) => !t.edificio && !t.helada)
  if (libres.length === 0) return null
  const cerca = total(r) >= capacidad(e, j) - 2
  const enemigoCerca = (t: Territorio) => adyacentes(e, t).some((o) => o.duenio !== null && o.duenio !== j)
  const preferencias: Edificio[] = cerca
    ? ['almacen', 'aserradero', 'granja', 'mina', 'fortaleza', 'mercado']
    : ['aserradero', 'granja', 'mina', 'fortaleza', 'mercado', 'almacen']
  for (const ed of preferencias) {
    const coste = costeEdificio(e, ed)
    const tras = { ...r }
    for (const k of RECURSOS) tras[k] -= coste[k]
    if (RECURSOS.some((k) => tras[k] < 0)) continue
    if (tras.alimentos < Math.ceil(activasDesplegadas(e, j) / 2)) continue
    const sitio = [...libres].sort((a, b) => {
      if (ed === 'fortaleza') return Number(enemigoCerca(b)) - Number(enemigoCerca(a))
      return frecuencia(b.numero) - frecuencia(a.numero)
    })[0]
    if (ed === 'fortaleza' && !enemigoCerca(sitio)) continue
    if (ed === 'granja' && necesidad(e, j).alimentos <= 0 && edificiosDe(e, j) === 0) continue
    const i: Intencion = { tipo: 'construir', territorio: sitio.id, edificio: ed }
    if (validar(e, j, i).ok) {
      const por =
        ed === 'almacen'
          ? 'tu almacén está casi lleno y perderías recursos al cierre'
          : ed === 'fortaleza'
            ? `${nombre(sitio)} linda con el rival y así lo defiendes mejor`
            : `te lo puedes permitir sin quedarte sin comida para el mantenimiento, y el número de ${nombre(sitio)} sale a menudo`
      return { intencion: i, motivo: `${EDIFICIOS[ed].nombre}: ${EDIFICIOS[ed].efecto.replace(/\.$/, '')}. Conviene ahora porque ${por}.` }
    }
  }
  return null
}

/** Ejecuta las decisiones de la IA hasta que necesite actuar un jugador humano (o termine la partida). */
export function jugarIA(e: Estado, aplicarFn: (e: Estado, j: number, i: Intencion) => Estado, max = 500): Estado {
  for (let n = 0; n < max; n++) {
    const pendiente = e.jugadores.findIndex((jug, j) => jug.ia && decidir(e, j) !== null)
    if (pendiente < 0) return e
    let i = decidir(e, pendiente)!
    if (!validar(e, pendiente, i).ok) i = respaldo(e, pendiente)
    e = aplicarFn(e, pendiente, i)
  }
  return e
}

/** Decisión segura si una heurística propone algo ilegal (no debería pasar). */
export function respaldo(e: Estado, j: number): Intencion {
  if (e.ventiscaPendiente === j) return { tipo: 'mover_ventisca', territorio: destinoVentisca(e, j) }
  switch (e.fase) {
    case 'ingreso_base':
      return { tipo: 'ingreso_base', recurso: 'alimentos' }
    case 'produccion':
      return { tipo: 'fuego_hogar', territorio: territoriosDe(e, j)[0].id }
    case 'mantenimiento':
      return { tipo: 'mantenimiento', decision: propuestaMantenimiento(e, j) }
    case 'negociacion':
      return e.oferta?.para === j ? { tipo: 'responder_oferta', aceptar: false } : { tipo: 'terminar_negociacion' }
    case 'cierre':
      return { tipo: 'descartar', recursos: propuestaDescarte(e, j) }
    default:
      return { tipo: 'terminar_turno' }
  }
}

