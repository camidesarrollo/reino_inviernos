import { describe, expect, it } from 'vitest'
import {
  aconsejar,
  aplicar,
  buscar,
  capacidad,
  clasificacion,
  crearPartida,
  decidir,
  jugarIA,
  PARAMETROS,
  prestigio,
  propuestaMantenimiento,
  reserva,
  territoriosDe,
  total,
  huecosExplorables,
  validar,
  type Estado,
  type Variantes,
} from './index'

/** Reglas base, sin las variantes de §21 (para probar cada regla aislada). */
const BASE: Variantes = { ventisca: false, revelarPorTurno: false, hallazgos: false, invierno: false, dados: false, saqueo: false }
const TODAS: Variantes = { ventisca: true, revelarPorTurno: true, hallazgos: true, invierno: true, dados: true, saqueo: true }

const nueva = (semilla = 1, ia = [true, true], variantes: Variantes = BASE) =>
  crearPartida({
    semilla,
    variantes,
    jugadores: [
      { nombre: 'Azul', color: 'azul', ia: ia[0] },
      { nombre: 'Rojo', color: 'rojo', ia: ia[1] },
    ],
  })

function invariantes(e: Estado) {
  e.jugadores.forEach((jug, j) => {
    for (const k of Object.keys(jug.recursos) as (keyof typeof jug.recursos)[]) {
      expect(jug.recursos[k], `recurso ${k} negativo`).toBeGreaterThanOrEqual(0)
    }
    // El almacén se respeta al empezar cada ronda (se descarta al cierre de la anterior, §5.4).
    if (e.fase === 'ingreso_base' && e.jugadores.every((x) => !x.ingresoElegido)) {
      expect(total(jug.recursos)).toBeLessThanOrEqual(capacidad(e, j))
    }
    expect(reserva(e, j)).toBeGreaterThanOrEqual(0)
    expect(territoriosDe(e, j).length, 'nadie queda eliminado').toBeGreaterThanOrEqual(1)
    expect(jug.contratos.length).toBeLessThanOrEqual(PARAMETROS.maxContratosActivos)
  })
  for (const t of e.territorios) {
    expect(t.unidades.length).toBeLessThanOrEqual(PARAMETROS.maxUnidadesTerritorio)
    if (t.duenio !== null) expect(t.unidades.length, `territorio ${t.id} sin guarnición`).toBeGreaterThanOrEqual(1)
    else expect(t.unidades.length).toBe(0)
  }
  const ids = e.territorios.flatMap((t) => t.unidades.map((u) => u.id))
  expect(new Set(ids).size).toBe(ids.length)
}

describe('preparación (§2)', () => {
  it('crea el mapa de 2 jugadores y espera el ingreso base de la ronda 1', () => {
    const e = nueva()
    expect(e.ronda).toBe(1)
    expect(e.fase).toBe('ingreso_base')
    expect(e.territorios).toHaveLength(10)
    expect(e.reservaExploracion).toHaveLength(12)
    expect(e.mercadoContratos).toHaveLength(3)
    expect(e.eventoActual).not.toBeNull()
    e.jugadores.forEach((_, j) => {
      const [aldea] = territoriosDe(e, j)
      expect(aldea.terreno).toBe('aldea_magica')
      expect(aldea.numero).toBe(6)
      expect(aldea.unidades).toHaveLength(2)
      expect(reserva(e, j)).toBe(4)
    })
    invariantes(e)
  })

  it('es determinista: misma semilla, mismo estado', () => {
    expect(jugarIA(nueva(42), aplicar)).toEqual(jugarIA(nueva(42), aplicar))
  })
})

describe('reglas', () => {
  /** Lleva una partida con humano hasta su turno en la ronda 1. */
  function hastaTurnoHumano(semilla = 3) {
    let e = nueva(semilla, [false, true])
    e = aplicar(e, 0, { tipo: 'ingreso_base', recurso: 'madera' })
    e = jugarIA(e, aplicar)
    e = aplicar(e, 0, { tipo: 'fuego_hogar', territorio: territoriosDe(e, 0)[0].id })
    e = jugarIA(e, aplicar)
    e = aplicar(e, 0, { tipo: 'mantenimiento', decision: propuestaMantenimiento(e, 0) })
    e = jugarIA(e, aplicar)
    e = aplicar(e, 0, { tipo: 'terminar_negociacion' })
    e = jugarIA(e, aplicar)
    expect(e.fase).toBe('turnos')
    expect(e.turno?.jugador).toBe(0)
    return e
  }

  it('expandir mueve una unidad a un neutral adyacente y cuesta 1 madera', () => {
    const e = hastaTurnoHumano()
    const aldea = territoriosDe(e, 0)[0]
    const destino = e.territorios.find((t) => t.duenio === null && Math.abs(t.hex.q - aldea.hex.q) + Math.abs(t.hex.r - aldea.hex.r) <= 2 && validar(e, 0, { tipo: 'expandir', desde: aldea.id, hacia: t.id }).ok)!
    const madera = e.jugadores[0].recursos.madera
    const d = aplicar(e, 0, { tipo: 'expandir', desde: aldea.id, hacia: destino.id })
    expect(buscar(d, destino.id)!.duenio).toBe(0)
    expect(buscar(d, aldea.id)!.unidades).toHaveLength(1)
    expect(d.jugadores[0].recursos.madera).toBe(madera - 1)
    // El origen ya no puede quedarse vacío.
    for (const t of d.territorios.filter((x) => x.duenio === null)) {
      expect(validar(d, 0, { tipo: 'expandir', desde: aldea.id, hacia: t.id }).ok).toBe(false)
    }
  })

  it('no se puede atacar en la ronda 1 a un territorio inicial ni hacer más de 3 acciones', () => {
    let e = hastaTurnoHumano()
    const enemigo = territoriosDe(e, 1)[0]
    expect(validar(e, 0, { tipo: 'atacar', objetivo: enemigo.id, origenes: [] }).ok).toBe(false)
    e = { ...e, turno: { ...e.turno!, accionesUsadas: 3 } }
    expect(validar(e, 0, { tipo: 'reclutar', territorio: territoriosDe(e, 0)[0].id })).toEqual({ ok: false, motivo: 'No te quedan acciones' })
  })

  it('combate: empate gana el defensor y el atacante pierde 1 unidad', () => {
    let e = hastaTurnoHumano()
    // Preparamos a mano: dos territorios adyacentes, ronda 2.
    e = structuredClone(e)
    e.ronda = 2
    const [a] = territoriosDe(e, 0)
    const vecino = e.territorios.find((t) => t.duenio === null && Math.max(Math.abs(t.hex.q - a.hex.q), Math.abs(t.hex.r - a.hex.r), Math.abs(t.hex.q + t.hex.r - a.hex.q - a.hex.r)) === 1)!
    vecino.duenio = 1
    vecino.unidades = [{ id: 900, congelada: false, comprometida: false }]
    const otro = e.territorios.find((t) => t.duenio === null)!
    otro.duenio = 1
    otro.unidades = [{ id: 901, congelada: false, comprometida: false }]
    a.unidades.push({ id: 902, congelada: false, comprometida: false })
    const ataque = { tipo: 'atacar' as const, objetivo: vecino.id, origenes: [{ territorio: a.id, unidades: 1 }] }
    expect(validar(e, 0, ataque).ok).toBe(true)
    const d = aplicar(e, 0, ataque)
    expect(buscar(d, vecino.id)!.duenio).toBe(1)
    expect(buscar(d, a.id)!.unidades).toHaveLength(2)
    // Con 2 contra 1 conquista y queda 1 superviviente.
    const d2 = aplicar(e, 0, { ...ataque, origenes: [{ territorio: a.id, unidades: 2 }] })
    expect(buscar(d2, vecino.id)!.duenio).toBe(0)
    expect(buscar(d2, vecino.id)!.unidades).toHaveLength(1)
    expect(buscar(d2, vecino.id)!.unidades[0].comprometida).toBe(true)
    invariantes(d2)
  })
})

describe('decisiones de las fases simultáneas', () => {
  function hastaFase(fase: string, semilla = 5) {
    let e = nueva(semilla, [false, true])
    for (let n = 0; n < 50 && e.fase !== fase; n++) {
      e = jugarIA(e, aplicar)
      if (e.fase === fase) break
      const i = decidir(e, 0)
      if (!i) break
      e = aplicar(e, 0, i)
    }
    expect(e.fase).toBe(fase)
    return e
  }

  it('mantenimiento: congelar exactamente lo no cubierto y no vaciar territorios', () => {
    let e = hastaFase('mantenimiento')
    e = structuredClone(e)
    e.jugadores[0].recursos.alimentos = 0 // 2 activas sin comida: se congelan las 2
    const [aldea] = territoriosDe(e, 0)
    const mal = { disolver: {}, congelar: { [aldea.id]: 1 }, reactivar: {} }
    expect(validar(e, 0, { tipo: 'mantenimiento', decision: mal })).toEqual({ ok: false, motivo: 'Debes congelar exactamente 2 unidades' })
    const vaciar = { disolver: { [aldea.id]: 2 }, congelar: {}, reactivar: {} }
    expect(validar(e, 0, { tipo: 'mantenimiento', decision: vaciar }).ok).toBe(false)
    const bien = propuestaMantenimiento(e, 0)
    const d = aplicar(e, 0, { tipo: 'mantenimiento', decision: bien })
    expect(buscar(d, aldea.id)!.unidades.every((u) => u.congelada)).toBe(true)
  })

  it('comercio entre jugadores: gasta 1 intercambio de cada uno y no repite ofertas rechazadas', () => {
    let e = hastaFase('negociacion')
    e = structuredClone(e)
    e.jugadores[0].recursos = { madera: 3, cristales: 0, alimentos: 0, monedas: 3 }
    e.jugadores[1].recursos = { madera: 0, cristales: 2, alimentos: 2, monedas: 0 }
    const oferta = { tipo: 'ofrecer' as const, da: { monedas: 1 }, recibe: { alimentos: 1 } }
    expect(validar(e, 0, oferta).ok).toBe(true)
    let d = aplicar(e, 0, oferta)
    d = aplicar(d, 1, { tipo: 'responder_oferta', aceptar: true })
    expect(d.jugadores[0].recursos.alimentos).toBe(1)
    expect(d.jugadores[1].recursos.monedas).toBe(1)
    expect(d.jugadores[0].intercambiosUsados).toBe(1)
    expect(d.jugadores[1].intercambiosUsados).toBe(1)
    let r = aplicar(e, 0, oferta)
    r = aplicar(r, 1, { tipo: 'responder_oferta', aceptar: false })
    expect(validar(r, 0, oferta)).toEqual({ ok: false, motivo: 'Ya rechazaron esa misma oferta esta ronda' })
  })

  it('el almacén solo se ajusta al cierre y lo elige el jugador', () => {
    const e = nueva(9, [false, true])
    const ingreso = aplicar(e, 0, { tipo: 'ingreso_base', recurso: 'madera' })
    expect(total(ingreso.jugadores[0].recursos)).toBe(8)
  })
})

/** Juega una partida IA contra IA comprobando invariantes y devuelve métricas. */
function simular(semilla: number, variantes: Variantes) {
  let e = nueva(semilla, [true, true], variantes)
  let pasos = 0
  let cambiosLider = 0
  let lider = -1
  let rondaVista = 0
  while (e.fase !== 'fin') {
    const j = e.jugadores.findIndex((_, k) => decidir(e, k) !== null)
    expect(j, `semilla ${semilla}: nadie puede actuar en ${e.fase}`).toBeGreaterThanOrEqual(0)
    const i = decidir(e, j)!
    const v = validar(e, j, i)
    expect(v, `semilla ${semilla}: ${JSON.stringify(i)}`).toEqual({ ok: true })
    e = aplicar(e, j, i)
    invariantes(e)
    expect(++pasos).toBeLessThan(3000)
    if (e.ronda !== rondaVista) {
      // Quién va primero en prestigio al empezar cada ronda: cuántas veces cambia el líder.
      rondaVista = e.ronda
      const p = e.jugadores.map((_, k) => prestigio(e, k).total)
      const nuevo = p[0] === p[1] ? -1 : p[0] > p[1] ? 0 : 1
      if (nuevo !== -1 && lider !== -1 && nuevo !== lider) cambiosLider++
      if (nuevo !== -1) lider = nuevo
    }
  }
  expect(e.ronda).toBe(6)
  const c = clasificacion(e)
  const p = e.jugadores.map((_, k) => prestigio(e, k))
  const cuenta = (f: (t: string) => boolean) => e.registro.filter((r) => f(r.texto)).length
  return {
    ganador: c.ganadores.length > 1 ? 2 : c.ganadores[0],
    prestigio: p[0].total + p[1].total,
    margen: Math.abs(p[0].total - p[1].total),
    contratos: e.jugadores.reduce((s, jug) => s + jug.completados.length, 0),
    edificios: p[0].edificios + p[1].edificios,
    territorios: territoriosDe(e, 0).length + territoriosDe(e, 1).length,
    ataques: cuenta((t) => t.startsWith('ataca')),
    saqueos: cuenta((t) => t.startsWith('saquea ')),
    conquistas: cuenta((t) => t.includes('¡conquista!')),
    ventiscas: e.registro.filter((r) => r.destacado === 'ventisca' && r.texto.startsWith('lleva')).length,
    robos: cuenta((t) => t.includes(' roba 1 ')),
    hallazgos: e.registro.filter((r) => r.destacado === 'hallazgo').length,
    exploraciones: e.jugadores.reduce((s, jug) => s + jug.exploraciones, 0),
    heladas: e.registro.filter((r) => r.destacado === 'invierno').length,
    deshielos: cuenta((t) => t.startsWith('deshiela')),
    cambiosLider,
    produccion: e.registro.filter((r) => r.texto.startsWith('produce ')).length,
  }
}

function resumir(nombre: string, variantes: Variantes, partidas: number) {
  const suma: Record<string, number> = {}
  const victorias = [0, 0, 0]
  for (let semilla = 1; semilla <= partidas; semilla++) {
    const r = simular(semilla, variantes)
    victorias[r.ganador]++
    for (const [k, v] of Object.entries(r)) if (k !== 'ganador') suma[k] = (suma[k] ?? 0) + v
  }
  const m = (k: string, div = partidas) => (suma[k] / div).toFixed(2)
  console.log(
    `${nombre.padEnd(16)} victorias ${victorias.join('/')} · prestigio/jug ${m('prestigio', partidas * 2)} · margen ${m('margen')} · ` +
      `contratos ${m('contratos')} · edificios ${m('edificios')} · territorios ${m('territorios')} · ataques ${m('ataques')} · ` +
      `conquistas ${m('conquistas')} · saqueos ${m('saqueos')} · ventiscas ${m('ventiscas')} (robos ${m('robos')}) · exploraciones ${m('exploraciones')} (hallazgos ${m('hallazgos')}) · ` +
      `heladas ${m('heladas')} (deshielos ${m('deshielos')}) · cambios de líder ${m('cambiosLider')}`,
  )
}

describe('variantes nuevas (§4.4, §5.1, §16)', () => {
  /** Partida con humano en su primer turno; `antes` puede preparar el estado justo antes de empezar los turnos. */
  function turnoHumano(variantes: Variantes, antes: (e: Estado) => void = () => {}) {
    // Una semilla en la que empieza el humano, para que su turno sea el primero de la ronda.
    let semilla = 1
    while (nueva(semilla, [false, true], variantes).primerJugador !== 0) semilla++
    let e = nueva(semilla, [false, true], variantes)
    e = aplicar(e, 0, { tipo: 'ingreso_base', recurso: 'alimentos' })
    e = jugarIA(e, aplicar)
    e = aplicar(e, 0, { tipo: 'fuego_hogar', territorio: territoriosDe(e, 0)[0].id })
    e = jugarIA(e, aplicar)
    e = aplicar(e, 0, { tipo: 'mantenimiento', decision: propuestaMantenimiento(e, 0) })
    e = jugarIA(e, aplicar)
    e = structuredClone(e)
    antes(e)
    e = aplicar(e, 0, { tipo: 'terminar_negociacion' })
    e = jugarIA(e, aplicar)
    expect(e.turno?.jugador).toBe(0)
    return e
  }

  it('revelar por turno: salen 2 cartas al empezar cada turno', () => {
    const e = turnoHumano({ ...BASE, revelarPorTurno: true })
    expect(e.cartasProduccion).toHaveLength(2)
    expect(e.registro.filter((r) => r.texto.startsWith('Producción')).length).toBe(1)
  })

  it('Ventisca: hay que moverla antes de actuar; roba, congela y bloquea la producción', () => {
    const e = turnoHumano({ ...BASE, revelarPorTurno: true, ventisca: true }, (e) => {
      e.mazoProduccion.unshift(7, 3)
      // El rival tiene un segundo territorio con 1 unidad activa.
      const t = e.territorios.find((x) => x.duenio === null)!
      t.duenio = 1
      t.unidades = [{ id: 99, congelada: false, comprometida: false }]
      e.jugadores[1].recursos = { madera: 0, cristales: 0, alimentos: 0, monedas: 3 }
    })
    expect(e.ventiscaPendiente).toBe(0)
    expect(validar(e, 0, { tipo: 'terminar_turno' }).ok).toBe(false)
    const aldeaRival = territoriosDe(e, 1).find((t) => t.inicial)!
    expect(validar(e, 0, { tipo: 'mover_ventisca', territorio: aldeaRival.id }).ok).toBe(true) // ya no es su último territorio
    const objetivo = territoriosDe(e, 1).find((t) => !t.inicial)!
    const monedas = e.jugadores[0].recursos.monedas
    const d = aplicar(e, 0, { tipo: 'mover_ventisca', territorio: objetivo.id })
    expect(d.ventisca).toBe(objetivo.id)
    expect(d.ventiscaPendiente).toBeNull()
    expect(d.jugadores[0].recursos.monedas).toBe(monedas + 1)
    expect(d.jugadores[1].recursos.monedas).toBe(2)
    expect(buscar(d, objetivo.id)!.unidades[0].congelada).toBe(true)
    expect(validar(d, 0, { tipo: 'mover_ventisca', territorio: aldeaRival.id }).ok).toBe(false)
  })

  it('hallazgos: reliquia da prestigio y tesoro da 2 del recurso de la loseta', () => {
    const e = turnoHumano({ ...BASE, hallazgos: true }, (e) => {
      e.reservaExploracion[0].hallazgo = 'reliquia'
      e.reservaExploracion[1].hallazgo = 'tesoro'
      e.reservaExploracion[1].terreno = 'bosque_encantado'
      e.jugadores[0].recursos.alimentos = 5
    })
    const [h1, h2] = huecosExplorables(e)
    const a = aplicar(e, 0, { tipo: 'explorar', hex: h1 })
    expect(a.jugadores[0].reliquias).toBe(1)
    expect(prestigio(a, 0).reliquias).toBe(1)
    const madera = a.jugadores[0].recursos.madera
    const b = aplicar(a, 0, { tipo: 'explorar', hex: h2 })
    expect(b.jugadores[0].recursos.madera).toBe(madera + 2)
  })

  /** Ronda 2 con el neutral (0,0), vecino de la Aldea del humano, en manos del rival con 1 unidad. */
  const conVecinoRival = (variantes: Variantes) =>
    turnoHumano(variantes, (x) => {
      x.ronda = 2
      const t = x.territorios.find((t) => t.hex.q === 0 && t.hex.r === 0)!
      t.duenio = 1
      t.unidades = [{ id: 98, congelada: false, comprometida: false }]
      x.jugadores[1].recursos = { madera: 2, cristales: 1, alimentos: 2, monedas: 2 }
    })
  const vecino = (x: Estado) => x.territorios.find((t) => t.hex.q === 0 && t.hex.r === 0)!
  const unidadesDe = (x: Estado, j: number) => territoriosDe(x, j).reduce((s, t) => s + t.unidades.length, 0)

  it('combate con dados: se puede atacar con 1 unidad y solo pierde quien pierde la tirada', () => {
    for (let k = 0; k < 6; k++) {
      const e = conVecinoRival({ ...BASE, dados: true })
      e.rng = 1000 + k * 7919 // varias tiradas distintas
      const aldea = territoriosDe(e, 0)[0]
      const d = aplicar(e, 0, { tipo: 'atacar', objetivo: vecino(e).id, origenes: [{ territorio: aldea.id, unidades: 1 }] })
      const c = d.ultimoCombate!
      expect(c.dadoAtaque).toBeGreaterThanOrEqual(1)
      expect(c.gana).toBe(c.fuerzaAtaque + c.dadoAtaque! > c.fuerzaDefensa + c.dadoDefensa!)
      if (c.gana) {
        expect(vecino(d).duenio).toBe(0)
        expect(unidadesDe(d, 0)).toBe(unidadesDe(e, 0))
        expect(total(d.jugadores[1].recursos)).toBe(total(e.jugadores[1].recursos) - 1) // saqueo de 1 recurso
      } else {
        expect(vecino(d).duenio).toBe(1)
        expect(unidadesDe(d, 0)).toBe(unidadesDe(e, 0) - 1)
      }
    }
  })

  it('saqueo: 1 unidad tira contra la defensa; si gana roba 2 recursos y si pierde se congela', () => {
    const resultados = new Set<boolean>()
    for (let k = 0; k < 12; k++) {
      const e = conVecinoRival({ ...BASE, saqueo: true })
      e.rng = 500 + k * 104729
      const aldea = territoriosDe(e, 0)[0]
      const i = { tipo: 'saquear' as const, desde: aldea.id, objetivo: vecino(e).id }
      expect(validar(e, 0, i)).toEqual({ ok: true })
      const d = aplicar(e, 0, i)
      const c = d.ultimoCombate!
      resultados.add(c.gana)
      expect(total(d.jugadores[0].recursos) + total(d.jugadores[1].recursos)).toBe(total(e.jugadores[0].recursos) + total(e.jugadores[1].recursos))
      if (c.gana) expect(total(d.jugadores[0].recursos)).toBe(total(e.jugadores[0].recursos) + 2)
      else expect(buscar(d, aldea.id)!.unidades.filter((u) => u.congelada)).toHaveLength(1)
      expect(vecino(d).duenio).toBe(1) // saquear no conquista
      expect(validar(d, 0, i).ok).toBe(false) // una vez por ronda y territorio
    }
    expect(resultados.size).toBe(2)
  })

  it('invierno: hiela territorios del borde al cierre y se puede deshelar por 2 alimentos', () => {
    // Al llegar a la ronda 3 ya se cerró la ronda 2: 1 territorio helado.
    const heladas = (x: Estado) => x.territorios.filter((t) => t.helada)
    const r3 = (() => {
      let x = nueva(5, [true, true], { ...BASE, invierno: true })
      while (x.ronda < 3) x = jugarIA(x, aplicar, 1)
      return x
    })()
    expect(heladas(r3)).toHaveLength(1)
    expect(heladas(r3).every((t) => !t.inicial)).toBe(true)

    const f = turnoHumano({ ...BASE, invierno: true }, (x) => {
      const t = x.territorios.find((t) => t.duenio === null && t.hex.q === 0 && t.hex.r === 0)!
      t.helada = true
      x.jugadores[0].recursos.alimentos = 4
    })
    const helado = f.territorios.find((t) => t.hex.q === 0 && t.hex.r === 0)!
    const aldea = territoriosDe(f, 0)[0]
    expect(validar(f, 0, { tipo: 'expandir', desde: aldea.id, hacia: helado.id }).ok).toBe(false)
    const d = aplicar(f, 0, { tipo: 'deshelar', territorio: helado.id })
    expect(buscar(d, helado.id)!.helada).toBe(false)
    expect(d.jugadores[0].recursos.alimentos).toBe(f.jugadores[0].recursos.alimentos - 2)
    expect(d.turno!.accionesUsadas).toBe(1)
  })
})

describe('partidas completas IA contra IA', () => {
  it('200 partidas con todas las variantes terminan respetando las invariantes', { timeout: 300_000 }, () => {
    resumir('todas', TODAS, 200)
  })

  it('200 partidas con las reglas base terminan respetando las invariantes', { timeout: 300_000 }, () => {
    resumir('base', BASE, 200)
  })
})

// Comparación de variantes: SIM=1 npx vitest run src/motor/motor.test.ts
const comparar = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.SIM
describe.skipIf(!comparar)('comparación de variantes', () => {
  it('cada variante por separado', { timeout: 900_000 }, () => {
    resumir('base', BASE, 300)
    resumir('+ventisca', { ...BASE, ventisca: true }, 300)
    resumir('+por turno', { ...BASE, revelarPorTurno: true }, 300)
    resumir('+hallazgos', { ...BASE, hallazgos: true }, 300)
    resumir('+invierno', { ...BASE, invierno: true }, 300)
    resumir('+dados', { ...BASE, dados: true }, 300)
    resumir('+dados+saqueo', { ...BASE, dados: true, saqueo: true }, 300)
    resumir('4 anteriores', { ...TODAS, dados: false, saqueo: false }, 300)
    resumir('todas', TODAS, 300)
  })
})

describe('consejero', () => {
  it('cada consejo trae un motivo legible y una intención válida', () => {
    for (const semilla of [3, 11]) {
      let e = nueva(semilla, [true, true], TODAS)
      for (let pasos = 0; e.fase !== 'fin' && pasos < 3000; pasos++) {
        const j = e.jugadores.findIndex((_, k) => aconsejar(e, k) !== null)
        const c = aconsejar(e, j)!
        expect(c.motivo.length, JSON.stringify(c.intencion)).toBeGreaterThan(20)
        expect(c.motivo).not.toMatch(/undefined|NaN|\[object/)
        expect(validar(e, j, c.intencion)).toEqual({ ok: true })
        e = aplicar(e, j, c.intencion)
      }
    }
  })
})
