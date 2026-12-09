// Constantes del reglamento (docs/game.md). Los valores provisionales están marcados.
import type { ContratoId, Edificio, EventoId, Hallazgo, Recurso, Recursos, Terreno, Variantes } from './tipos'

export const RECURSOS: Recurso[] = ['madera', 'cristales', 'alimentos', 'monedas']

export const vacio = (): Recursos => ({ madera: 0, cristales: 0, alimentos: 0, monedas: 0 })

export const PARAMETROS = {
  rondas: 6, // prototipo (§1)
  acciones: 3, // provisional (§1)
  unidadesPorJugador: 6, // provisional (§2.1)
  maxUnidadesTerritorio: 3,
  capacidadInicial: 10,
  numeroAldeaInicial: 6, // provisional (§2.3)
  intercambiosBase: 2,
  intercambiosMax: 3,
  banco: 3, // 3:1 (§14.3)
  cartasProduccionPorRonda: 3,
  mercadoContratos: 3,
  maxContratosActivos: 2,
  maxEntregas: 2,
  cartasProduccionPorTurno: 2, // variante revelarPorTurno (§5.1)
  costeDeshelar: 2, // alimentos (§16.2)
  botinSaqueo: 2, // recursos que roba un saqueo con éxito (§12.5)
}

/** Todas las variantes nuevas activas por defecto (§21). */
export const VARIANTES: Variantes = { ventisca: true, revelarPorTurno: true, hallazgos: true, invierno: true, dados: true, saqueo: true }

/** Territorios que el invierno hiela al cierre de cada ronda (índice = ronda que se cierra). */
export const HIELO_POR_RONDA: Record<number, number> = { 2: 1, 3: 1, 4: 1, 5: 2 }

/** 12 fichas de hallazgo, una por loseta oculta del mapa de 2 jugadores (§4.4). */
export const HALLAZGOS_2J: Record<Hallazgo, number> = { tesoro: 3, refugio: 2, reliquia: 3, emboscada: 2, nada: 2 }

export const HALLAZGOS: Record<Hallazgo, { nombre: string; efecto: string }> = {
  tesoro: { nombre: 'Tesoro escondido', efecto: '+2 del recurso que produce la loseta' },
  refugio: { nombre: 'Refugio abandonado', efecto: 'Una unidad de tu reserva ocupa la loseta gratis' },
  reliquia: { nombre: 'Reliquia antigua', efecto: '+1 de prestigio permanente' },
  emboscada: { nombre: 'Emboscada', efecto: 'Pierdes 1 unidad de un territorio propio adyacente' },
  nada: { nombre: 'Nieve y silencio', efecto: 'No encuentras nada' },
}

export const RECURSOS_INICIALES: Recursos = { madera: 2, cristales: 1, alimentos: 2, monedas: 2 }

export const TERRENOS: Record<Terreno, { nombre: string; produce: Partial<Recursos>; prestigio: number }> = {
  bosque_encantado: { nombre: 'Bosque encantado', produce: { madera: 2 }, prestigio: 1 },
  montana_cristal: { nombre: 'Montaña de cristal', produce: { cristales: 1 }, prestigio: 1 },
  lago_congelado: { nombre: 'Lago congelado', produce: { alimentos: 2 }, prestigio: 1 },
  aldea_magica: { nombre: 'Aldea mágica', produce: { monedas: 2 }, prestigio: 1 },
  ruinas_antiguas: { nombre: 'Ruinas antiguas', produce: { cristales: 1 }, prestigio: 1 },
  santuario_invierno: { nombre: 'Santuario del invierno', produce: { alimentos: 1 }, prestigio: 3 },
}

export const EDIFICIOS: Record<Edificio, { nombre: string; coste: Partial<Recursos>; efecto: string }> = {
  aserradero: { nombre: 'Aserradero', coste: { madera: 2 }, efecto: '+1 madera al activarse' },
  granja: { nombre: 'Granja', coste: { madera: 2 }, efecto: '+1 alimento al activarse' },
  mina: { nombre: 'Mina', coste: { madera: 2, monedas: 1 }, efecto: '+1 cristal al activarse' },
  mercado: { nombre: 'Mercado', coste: { madera: 2, cristales: 1 }, efecto: '+1 intercambio por ronda' },
  almacen: { nombre: 'Almacén', coste: { madera: 2, cristales: 1 }, efecto: '+5 de capacidad' },
  fortaleza: { nombre: 'Fortaleza', coste: { madera: 3, cristales: 1 }, efecto: '+1 de fuerza defensiva' },
}

export const BONO_EDIFICIO: Partial<Record<Edificio, Recurso>> = {
  aserradero: 'madera',
  granja: 'alimentos',
  mina: 'cristales',
}

export const EVENTOS: Record<EventoId, { nombre: string; efecto: string }> = {
  nevadas: { nombre: 'Nevadas', efecto: '−1 madera por cada bosque activado (mínimo 0)' },
  cosecha: { nombre: 'Cosecha', efecto: '+1 alimento por cada lago activado' },
  mercado_invernal: { nombre: 'Mercado invernal', efecto: '+1 intercambio para cada jugador esta ronda (máximo 3)' },
  vientos_helados: { nombre: 'Vientos helados', efecto: '−1 a la fuerza del atacante en cada combate (mínimo 0)' },
  temporada_construccion: { nombre: 'Temporada de construcción', efecto: '−1 madera al coste de cada edificio (mínimo 1)' },
  deshielo: { nombre: 'Deshielo', efecto: '+1 moneda por cada lago activado' },
}

export type TipoContrato = 'entrega' | 'exploracion' | 'edificios' | 'unidades' | 'control'

export interface DefContrato {
  nombre: string
  nivel: 'Sencillo' | 'Intermedio' | 'Difícil'
  prestigio: number
  tipo: TipoContrato
  requisito: string
  entrega?: Partial<Recursos>
  cantidad?: number
}

export const CONTRATOS: Record<ContratoId, DefContrato> = {
  reserva_alimentos: { nombre: 'Reserva de alimentos', nivel: 'Sencillo', prestigio: 2, tipo: 'entrega', requisito: 'Entregar 3 alimentos', entrega: { alimentos: 3 } },
  madera_reino: { nombre: 'Madera para el reino', nivel: 'Sencillo', prestigio: 2, tipo: 'entrega', requisito: 'Entregar 4 maderas', entrega: { madera: 4 } },
  comercio_local: { nombre: 'Comercio local', nivel: 'Sencillo', prestigio: 2, tipo: 'entrega', requisito: 'Entregar 3 monedas', entrega: { monedas: 3 } },
  exploradores_invierno: { nombre: 'Exploradores del invierno', nivel: 'Sencillo', prestigio: 2, tipo: 'exploracion', requisito: 'Descubrir 1 territorio', cantidad: 1 },
  arquitectos_reino: { nombre: 'Arquitectos del reino', nivel: 'Intermedio', prestigio: 3, tipo: 'edificios', requisito: 'Tener 2 edificios (1 construido después de aceptar)', cantidad: 2 },
  ejercito_preparado: { nombre: 'Ejército preparado', nivel: 'Intermedio', prestigio: 2, tipo: 'unidades', requisito: 'Tener 4 unidades activas desplegadas', cantidad: 4 },
  dominio_territorial: { nombre: 'Dominio territorial', nivel: 'Intermedio', prestigio: 3, tipo: 'control', requisito: 'Controlar 4 territorios (y más que al aceptar)', cantidad: 4 },
  abastecimiento_mixto: { nombre: 'Abastecimiento mixto', nivel: 'Intermedio', prestigio: 3, tipo: 'entrega', requisito: 'Entregar 2 maderas, 2 alimentos y 1 cristal', entrega: { madera: 2, alimentos: 2, cristales: 1 } },
  poder_militar: { nombre: 'Poder militar', nivel: 'Difícil', prestigio: 3, tipo: 'unidades', requisito: 'Tener 5 unidades activas desplegadas', cantidad: 5 },
  gran_conquistador: { nombre: 'Gran conquistador', nivel: 'Difícil', prestigio: 4, tipo: 'control', requisito: 'Controlar 5 territorios (y más que al aceptar)', cantidad: 5 },
  gran_arquitectura: { nombre: 'Gran arquitectura', nivel: 'Difícil', prestigio: 4, tipo: 'edificios', requisito: 'Tener 4 edificios (1 construido después de aceptar)', cantidad: 4 },
  prosperidad_reino: { nombre: 'Prosperidad del reino', nivel: 'Difícil', prestigio: 4, tipo: 'entrega', requisito: 'Entregar 4 maderas, 3 alimentos, 3 cristales y 3 monedas', entrega: { madera: 4, alimentos: 3, cristales: 3, monedas: 3 } },
}

/** Mapa de 2 jugadores (§2.2): 20 losetas de exploración. */
export const LOSETAS_2J: Record<Terreno, number> = {
  bosque_encantado: 4,
  montana_cristal: 4,
  lago_congelado: 4,
  aldea_magica: 4,
  ruinas_antiguas: 3, // incluye la que sustituye al segundo Santuario (provisional)
  santuario_invierno: 1,
}

/** Fichas numéricas de 2 jugadores (no existe el 7). */
export const FICHAS_2J: Record<number, number> = { 2: 1, 3: 2, 4: 2, 5: 2, 6: 3, 8: 2, 9: 2, 10: 2, 11: 3, 12: 1 }

/** 18 cartas: una del 2, una del 12 y dos de cada número del 3 al 11, sin el 7 (§5.1). */
export const CARTAS_PRODUCCION: number[] = [2, 12, ...[3, 4, 5, 6, 8, 9, 10, 11].flatMap((n) => [n, n])]

/** Cartas de Ventisca que se añaden al mazo con la variante (§16.1). */
export const CARTAS_VENTISCA: number[] = [7, 7]
export const VENTISCA = 7

export const NOMBRE_FASE: Record<string, string> = {
  inicio: 'Inicio',
  evento: 'Evento',
  ingreso_base: 'Ingreso base',
  produccion: 'Producción',
  mantenimiento: 'Mantenimiento',
  negociacion: 'Negociación',
  turnos: 'Turnos',
  cierre: 'Cierre',
  fin: 'Fin de la partida',
}

export const NOMBRE_RECURSO: Record<Recurso, string> = {
  madera: 'madera',
  cristales: 'cristal',
  alimentos: 'alimento',
  monedas: 'moneda',
}
