// Textos de ayuda: qué puede hacer el jugador, qué le cuesta, qué le dará y por qué no puede.
import {
  activasDesplegadas,
  buscar,
  costeEdificio,
  CONTRATOS,
  EDIFICIOS,
  excedente,
  formatearRecursos,
  NOMBRE_RECURSO,
  HALLAZGOS,
  PARAMETROS,
  produccionDe,
  RECURSOS,
  reserva,
  TERRENOS,
  territoriosDe,
  type Edificio,
  type Estado,
  type Intencion,
  type Recursos,
  type Territorio,
} from '../motor'
import { calcularObjetivos } from './objetivos'
import { HUMANO, type Modo } from './tienda'

export interface InfoAccion {
  ok: boolean
  motivo: string | null
  coste: string
  efecto: string
}

/** Recursos que faltan para pagar `coste`, en texto ("1 madera, 1 moneda"), o null si alcanza. */
export function falta(r: Recursos, coste: Partial<Recursos>): string | null {
  const f: Partial<Recursos> = {}
  for (const k of RECURSOS) if ((coste[k] ?? 0) > r[k]) f[k] = (coste[k] ?? 0) - r[k]
  return Object.keys(f).length ? formatearRecursos(f) : null
}

export function infoAccion(e: Estado, modo: Exclude<Modo, null>): InfoAccion {
  const jug = e.jugadores[HUMANO]
  const r = jug.recursos
  const t = e.turno
  const sinAcciones = !t || t.accionesUsadas >= 3
  const hay = calcularObjetivos(e, modo, null)
  const conObjetivos = hay.territorios.size > 0 || hay.huecos.length > 0
  const res = (coste: string, efecto: string, motivo: string | null): InfoAccion => ({ ok: !motivo, motivo, coste, efecto })

  switch (modo) {
    case 'explorar': {
      const f = falta(r, { alimentos: 1 })
      return res(
        '1 acción + 1 alimento',
        e.variantes.hallazgos
          ? 'Revela una loseta nueva junto al borde y su hallazgo: tesoro, reliquia (+1 prestigio), refugio (la ocupas gratis)… o una emboscada. Este turno solo tú puedes reclamarla con Expandir.'
          : 'Revela una loseta nueva junto al borde. Durante este turno solo tú puedes reclamarla con Expandir.',
        sinAcciones ? 'No te quedan acciones' : e.reservaExploracion.length === 0 ? 'Ya no quedan losetas por descubrir' : f ? `Te falta ${f}` : !conObjetivos ? 'No hay huecos donde explorar' : null,
      )
    }
    case 'expandir': {
      const f = falta(r, { madera: 1 })
      return res(
        '1 acción + 1 madera',
        'Una unidad ocupa un territorio neutral adyacente: +1 territorio (+1 de prestigio, 3 si es un Santuario) que producirá cuando salga su número.',
        sinAcciones ? 'No te quedan acciones' : f ? `Te falta ${f}` : !conObjetivos ? 'Necesitas un territorio con 2 unidades junto a un neutral (recluta o mueve unidades)' : null,
      )
    }
    case 'reclutar': {
      const f = falta(r, { madera: 1, alimentos: 1, monedas: 1 })
      return res(
        '1 acción + 1 madera, 1 alimento y 1 moneda',
        'Una unidad de tu reserva entra en uno de tus territorios. Más unidades = puedes expandir y atacar, pero cuestan alimentos en el mantenimiento.',
        sinAcciones ? 'No te quedan acciones' : reserva(e, HUMANO) === 0 ? 'No te quedan unidades en la reserva' : f ? `Te falta ${f}` : !conObjetivos ? 'Todos tus territorios tienen ya 3 unidades' : null,
      )
    }
    case 'construir': {
      const libres = territoriosDe(e, HUMANO).filter((x) => !x.edificio)
      const asequibles = (Object.keys(EDIFICIOS) as Edificio[]).filter((ed) => !falta(r, costeEdificio(e, ed)))
      return res(
        '1 acción + coste del edificio (desde 2 maderas)',
        'Un edificio da +1 de prestigio al final y un efecto permanente (más producción, almacén, defensa o intercambios).',
        sinAcciones ? 'No te quedan acciones' : libres.length === 0 ? 'Todos tus territorios ya tienen edificio' : asequibles.length === 0 ? `No te alcanza para ningún edificio: te falta ${falta(r, costeEdificio(e, 'aserradero'))} para el más barato` : null,
      )
    }
    case 'atacar':
      return res(
        e.variantes.dados ? '1 acción · se tiran dados' : '1 acción (siempre pierdes 1 unidad)',
        e.variantes.dados
          ? 'Cada bando suma un dado a su fuerza. Si ganas, conquistas el territorio con su edificio y saqueas 1 recurso; si pierdes, pierdes 1 unidad.'
          : 'Si tu fuerza supera a la defensa y te queda algún superviviente, conquistas el territorio con su edificio.',
        sinAcciones ? 'No te quedan acciones' : !conObjetivos ? 'No hay enemigos atacables junto a tus territorios con unidades de sobra (el rival protege su último territorio, lo recién conquistado y la ronda 1)' : null,
      )
    case 'mover':
      return res(
        'Gratis, 1 vez por turno',
        'Hasta 2 unidades activas pasan a otro territorio tuyo adyacente. Útil para preparar una expansión o un ataque.',
        t?.movimientoUsado ? 'Ya usaste el movimiento de este turno' : !conObjetivos ? 'Necesitas un territorio con 2 unidades junto a otro territorio tuyo' : null,
      )
    case 'abandonar':
      return res(
        'Gratis, antes de tu primera acción',
        'El territorio queda neutral y sus unidades vuelven a tu reserva. Pierdes su prestigio y su edificio.',
        t && t.accionesUsadas > 0 ? 'Solo antes de tu primera acción' : territoriosDe(e, HUMANO).length <= 1 ? 'No puedes abandonar tu último territorio' : null,
      )
    case 'saquear':
      return res(
        '1 acción · 1 unidad tira el dado',
        `Una unidad asalta un territorio enemigo vecino sin moverse: si gana la tirada te llevas ${PARAMETROS.botinSaqueo} recursos del rival; si pierde, se congela.`,
        sinAcciones
          ? 'No te quedan acciones'
          : e.ronda === 1
            ? 'No se puede saquear en la ronda 1'
            : !conObjetivos
              ? 'Necesitas una unidad activa junto a un territorio enemigo que no haya sido atacado esta ronda'
              : null,
      )
    case 'deshelar': {
      const f = falta(r, { alimentos: PARAMETROS.costeDeshelar })
      const helados = e.territorios.filter((x) => x.helada).length
      return res(
        `1 acción + ${PARAMETROS.costeDeshelar} alimentos`,
        'Quita el hielo de un territorio tuyo o vecino: vuelve a producir y se puede ocupar, reclutar y construir en él.',
        sinAcciones ? 'No te quedan acciones' : helados === 0 ? 'No hay territorios helados' : f ? `Te falta ${f}` : !conObjetivos ? 'No hay territorios helados tuyos ni junto a los tuyos' : null,
      )
    }
  }
}

const nombreT = (t: Territorio | undefined) => (t ? `${TERRENOS[t.terreno].nombre} (${t.numero})` : '?')

/** Frase corta para una intención (se usa en las sugerencias del consejero). */
export function describirIntencion(e: Estado, i: Intencion): string {
  switch (i.tipo) {
    case 'ingreso_base':
      return `Elegir 1 ${NOMBRE_RECURSO[i.recurso]}`
    case 'fuego_hogar':
      return `Fuego del hogar en ${nombreT(buscar(e, i.territorio))}: ${formatearRecursos(produccionDe(e, buscar(e, i.territorio)!))}`
    case 'comerciar_banco':
      return `Cambiar 3 ${NOMBRE_RECURSO[i.da]} por 1 ${NOMBRE_RECURSO[i.recibe]} en el banco`
    case 'explorar':
      return 'Explorar junto a tus territorios'
    case 'expandir':
      return `Expandir a ${nombreT(buscar(e, i.hacia))}`
    case 'reclutar':
      return `Reclutar en ${nombreT(buscar(e, i.territorio))}`
    case 'construir':
      return `Construir ${EDIFICIOS[i.edificio].nombre} en ${nombreT(buscar(e, i.territorio))}`
    case 'atacar':
      return `Atacar ${nombreT(buscar(e, i.objetivo))}`
    case 'saquear':
      return `Saquear ${nombreT(buscar(e, i.objetivo))} desde ${nombreT(buscar(e, i.desde))}`
    case 'mover':
      return `Mover ${i.unidades} a ${nombreT(buscar(e, i.hacia))}`
    case 'aceptar_contrato':
      return `Aceptar el contrato «${CONTRATOS[i.contrato].nombre}» (gratis)`
    case 'entregar_contrato':
      return `Entregar ${formatearRecursos(i.recursos)} a «${CONTRATOS[i.contrato].nombre}»`
    case 'terminar_turno':
      return 'Terminar el turno'
    case 'mover_ventisca':
      return `Llevar la Ventisca a ${nombreT(buscar(e, i.territorio))}`
    case 'deshelar':
      return `Deshelar ${nombreT(buscar(e, i.territorio))}`
    case 'mantenimiento':
      return 'Confirmar el mantenimiento propuesto'
    case 'terminar_negociacion':
      return 'Terminar la negociación sin cambiar nada'
    case 'responder_oferta':
      return i.aceptar ? 'Aceptar la oferta del rival' : 'Rechazar la oferta del rival'
    case 'descartar':
      return `Descartar ${formatearRecursos(i.recursos)}`
    default:
      return ''
  }
}

/** Texto de la guía de la fase actual para el jugador humano. */
export function guiaFase(e: Estado): { titulo: string; texto: string[] } {
  const jug = e.jugadores[HUMANO]
  const activas = activasDesplegadas(e, HUMANO)
  const comida = Math.ceil(activas / 2)
  switch (e.fase) {
    case 'ingreso_base':
      return {
        titulo: 'Ingreso base',
        texto: [
          'Recibes 1 recurso gratis, el que más te convenga.',
          `Recuerda: tus ${activas} unidades activas comerán ${comida} ${comida === 1 ? 'alimento' : 'alimentos'} en el mantenimiento (tienes ${jug.recursos.alimentos}).`,
          'Madera: expandir, construir y reclutar · Cristal: edificios avanzados · Alimento: explorar, reclutar y mantener · Moneda: reclutar y contratos.',
        ],
      }
    case 'produccion':
      if (e.ventiscaPendiente === HUMANO) return guiaVentisca()
      return {
        titulo: e.variantes.revelarPorTurno ? 'Fuego del hogar' : 'Producción',
        texto: [
          e.variantes.revelarPorTurno
            ? 'Las cartas de producción salen al empezar cada turno (2 por turno) y producen todos los jugadores. Ahora toca el Fuego del hogar.'
            : `Salieron las cartas ${nombresCartas(e)}: tus territorios con esos números ya han producido.`,
          'Fuego del hogar: elige un territorio tuyo y produce otra vez (con su edificio). Las cifras sobre tus losetas indican lo que darían. Los helados o con la Ventisca no producen.',
        ],
      }
    case 'mantenimiento':
      return {
        titulo: 'Mantenimiento',
        texto: [
          `Cada 2 unidades activas comen 1 alimento: pagas ${Math.min(comida, jug.recursos.alimentos)} de ${comida}.`,
          'Las que no se puedan alimentar se congelan: conservan el territorio, pero no actúan y defienden con 0. Las que ya estaban congeladas se reactivan pagando 1 alimento o vuelven a la reserva.',
        ],
      }
    case 'negociacion':
      return {
        titulo: 'Negociación',
        texto: [
          'Banco: 3 recursos iguales por 1 de otro tipo. O haz una oferta al rival: si le conviene, la acepta.',
          'Cada intercambio gasta 1 de tus intercambios de la ronda (2, +1 por Mercado).',
        ],
      }
    case 'turnos':
      if (e.ventiscaPendiente === HUMANO) return guiaVentisca()
      if (e.turno?.jugador !== HUMANO) return { titulo: 'Turno del rival', texto: ['Observa sus acciones en el mapa y en la crónica.'] }
      return {
        titulo: 'Tu turno',
        texto: [
          ...(e.variantes.revelarPorTurno && e.cartasProduccion.length
            ? [`Al empezar tu turno salieron ${nombresCartas(e)}: todos han producido con esos números.`]
            : []),
          'Tienes 3 acciones y 1 movimiento gratis. También puedes aceptar 1 contrato del mercado gratis.',
          'Pasa el ratón por una acción para ver qué cuesta y qué te dará; por un territorio para ver qué produce.',
        ],
      }
    case 'cierre':
      return excedente(e, HUMANO) > 0
        ? { titulo: 'Almacén lleno', texto: [`Tu almacén guarda ${total(jug.recursos) - excedente(e, HUMANO)}. Elige qué ${excedente(e, HUMANO)} recursos descartas.`] }
        : { titulo: 'Cierre', texto: ['Termina la ronda.'] }
    default:
      return { titulo: '', texto: [] }
  }
}

function guiaVentisca() {
  return {
    titulo: '¡Ventisca!',
    texto: [
      'Salió una carta de Ventisca. Antes de seguir, pulsa en el mapa el territorio donde la dejas.',
      'Mientras esté allí no producirá. Si es de tu rival, te da 1 recurso al azar y se le congela 1 unidad. Buen sitio: su territorio que más produce.',
    ],
  }
}

const nombresCartas = (e: Estado) => e.cartasProduccion.map((c) => (c === 7 ? 'la Ventisca' : `el ${c}`)).join(' y ')

/** Texto de un hallazgo para la ayuda. */
export const textoHallazgo = (h: keyof typeof HALLAZGOS) => `${HALLAZGOS[h].nombre}: ${HALLAZGOS[h].efecto}`

function total(r: Recursos) {
  return RECURSOS.reduce((s, k) => s + r[k], 0)
}

export const OBJETIVO =
  'Gana quien tenga más prestigio al final de la ronda 6: 1 por territorio (3 por Santuario), 1 por edificio, 1 por reliquia y lo que den tus contratos.'
