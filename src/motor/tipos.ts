// Modelo de estado del motor (puro, serializable, sin dependencias de React).
// Sigue docs/game.md (reglamento del MVP) y docs/tecnologia.md §3.

export type Recurso = 'madera' | 'cristales' | 'alimentos' | 'monedas'
export type Recursos = Record<Recurso, number>

export type Terreno =
  | 'bosque_encantado'
  | 'montana_cristal'
  | 'lago_congelado'
  | 'aldea_magica'
  | 'ruinas_antiguas'
  | 'santuario_invierno'

export type Edificio = 'aserradero' | 'granja' | 'mina' | 'mercado' | 'almacen' | 'fortaleza'

export type Fase =
  | 'inicio'
  | 'evento'
  | 'ingreso_base'
  | 'produccion'
  | 'mantenimiento'
  | 'negociacion'
  | 'turnos'
  | 'cierre'
  | 'fin'

export type Color = 'azul' | 'rojo' | 'verde' | 'amarillo' | 'morado'

export type EventoId =
  | 'nevadas'
  | 'cosecha'
  | 'mercado_invernal'
  | 'vientos_helados'
  | 'temporada_construccion'
  | 'deshielo'

export type ContratoId =
  | 'reserva_alimentos'
  | 'madera_reino'
  | 'comercio_local'
  | 'exploradores_invierno'
  | 'arquitectos_reino'
  | 'ejercito_preparado'
  | 'dominio_territorial'
  | 'abastecimiento_mixto'
  | 'poder_militar'
  | 'gran_conquistador'
  | 'gran_arquitectura'
  | 'prosperidad_reino'

export interface Unidad {
  id: number
  congelada: boolean
  /** Combatió este turno: no puede atacar, expandir ni moverse (§12.3.5). */
  comprometida: boolean
}

/** Coordenadas axiales de un hexágono con la punta hacia arriba. */
export interface Hex {
  q: number
  r: number
}

export interface Territorio {
  id: string
  hex: Hex
  terreno: Terreno
  numero: number
  duenio: number | null // índice del jugador; null = neutral
  unidades: Unidad[]
  edificio: Edificio | null
  inicial: boolean
  /** Ronda en que cambió de dueño (protección hasta la ronda siguiente, §12.1). */
  cambioDuenioRonda: number | null
  atacadoEnRonda: number | null
  /** Jugador con prioridad de explorador durante su turno (§4.3). */
  prioridadDe: number | null
  /** Cubierto por el hielo del invierno que avanza (§16.2): no produce hasta deshelarse. */
  helada: boolean
}

/** Fichas ocultas bajo las losetas sin explorar (§4.4). */
export type Hallazgo = 'tesoro' | 'refugio' | 'reliquia' | 'emboscada' | 'nada'

/** Reglas activables por separado (§21) para comparar con simulaciones. */
export interface Variantes {
  /** Cartas «7»: la Ventisca bloquea un territorio y roba 1 recurso (§16.1). */
  ventisca: boolean
  /** Se revelan 2 cartas de producción al empezar cada turno, en lugar de 3 por ronda (§5.1). */
  revelarPorTurno: boolean
  /** Fichas de hallazgo bajo las losetas ocultas (§4.4). */
  hallazgos: boolean
  /** El invierno avanza: al cierre se hielan territorios del borde (§16.2). */
  invierno: boolean
  /** Combate con dados: cada bando suma 1d6 a su fuerza, pierde quien pierde y la conquista saquea (§12.4). */
  dados: boolean
  /** Acción Saquear: 1 unidad fronteriza asalta a un vecino con dados y le roba 2 recursos (§12.5). */
  saqueo: boolean
}

/** Último combate resuelto, para que la interfaz muestre la tirada. */
export interface Combate {
  tipo: 'ataque' | 'saqueo'
  /** Índice de la entrada de la crónica (identifica la tirada). */
  entrada: number
  atacante: number
  defensor: number
  objetivo: string
  unidades: number
  fuerzaAtaque: number
  fuerzaDefensa: number
  dadoAtaque: number | null
  dadoDefensa: number | null
  gana: boolean
  conquista: boolean
  botin: Recurso[]
}

export interface ContratoActivo {
  id: ContratoId
  aceptadoRonda: number
  aceptadoTurno: number
  entregado: Recursos
  entregas: number
  territoriosAlAceptar: number
  activasAlAceptar: number
  edificiosConstruidosAlAceptar: number
  exploracionesAlAceptar: number
}

export interface Jugador {
  nombre: string
  color: Color
  ia: boolean
  recursos: Recursos
  contratos: ContratoActivo[]
  completados: ContratoId[]
  intercambiosUsados: number
  /** Contadores para contratos y métricas. */
  edificiosConstruidos: number
  exploraciones: number
  /** Reliquias encontradas explorando: +1 de prestigio cada una (§4.4). */
  reliquias: number
  /** Elecciones de las fases simultáneas. */
  ingresoElegido: boolean
  fuegoUsado: boolean
  mantenimientoHecho: boolean
  negociacionTerminada: boolean
}

/** Decisión de mantenimiento (§10.1): cuántas unidades por territorio. */
export interface DecisionMantenimiento {
  disolver: Record<string, number>
  congelar: Record<string, number>
  reactivar: Record<string, number>
}

export interface Oferta {
  de: number
  para: number
  da: Partial<Recursos>
  recibe: Partial<Recursos>
}

export interface Turno {
  jugador: number
  numero: number // contador global de turnos (para "no en el turno en que se aceptó")
  accionesUsadas: number
  movimientoUsado: boolean
  contratoAceptado: boolean
}

export interface Entrada {
  ronda: number
  jugador: number | null
  texto: string
  /** Momentos destacados que la interfaz anuncia aparte. */
  destacado?: 'hallazgo' | 'ventisca' | 'invierno' | 'combate'
  /** Intención que la produjo y territorios afectados, para mostrar en el mapa qué hizo cada jugador. */
  accion?: Intencion['tipo']
  territorios?: string[]
  /** Las entradas de una misma acción comparten grupo (índice de la primera). */
  grupo?: number
}

export interface Estado {
  semilla: number
  rng: number
  rondas: number
  variantes: Variantes
  ronda: number
  fase: Fase
  primerJugador: number
  jugadores: Jugador[]
  territorios: Territorio[]
  /** Losetas boca abajo: terreno y número ocultos hasta explorarse. */
  reservaExploracion: { terreno: Terreno; numero: number; hallazgo: Hallazgo | null }[]
  mazoProduccion: number[]
  descarteProduccion: number[]
  cartasProduccion: number[]
  /** Territorio donde está la Ventisca (null = aún fuera del mapa). */
  ventisca: string | null
  /** Jugador que debe mover la Ventisca antes de seguir (salió un 7). */
  ventiscaPendiente: number | null
  ultimoCombate: Combate | null
  mazoEventos: EventoId[]
  eventoActual: EventoId | null
  mazoContratos: ContratoId[]
  mercadoContratos: ContratoId[]
  turno: Turno | null
  oferta: Oferta | null
  /** Ofertas rechazadas esta ronda: no se pueden repetir (§14.2). */
  ofertasRechazadas: string[]
  contadorTurnos: number
  siguienteUnidad: number
  siguienteTerritorio: number
  registro: Entrada[]
}

export type Intencion =
  | { tipo: 'ingreso_base'; recurso: Recurso }
  | { tipo: 'fuego_hogar'; territorio: string }
  | { tipo: 'comerciar_banco'; da: Recurso; recibe: Recurso }
  | { tipo: 'terminar_negociacion' }
  | { tipo: 'mantenimiento'; decision: DecisionMantenimiento }
  | { tipo: 'ofrecer'; da: Partial<Recursos>; recibe: Partial<Recursos> }
  | { tipo: 'responder_oferta'; aceptar: boolean }
  | { tipo: 'descartar'; recursos: Partial<Recursos> }
  | { tipo: 'explorar'; hex: Hex }
  | { tipo: 'expandir'; desde: string; hacia: string }
  | { tipo: 'reclutar'; territorio: string }
  | { tipo: 'construir'; territorio: string; edificio: Edificio }
  | { tipo: 'atacar'; objetivo: string; origenes: { territorio: string; unidades: number }[] }
  | { tipo: 'mover'; desde: string; hacia: string; unidades: number }
  | { tipo: 'aceptar_contrato'; contrato: ContratoId }
  | { tipo: 'entregar_contrato'; contrato: ContratoId; recursos: Partial<Recursos> }
  | { tipo: 'descartar_contrato'; contrato: ContratoId }
  | { tipo: 'abandonar'; territorio: string }
  | { tipo: 'mover_ventisca'; territorio: string }
  | { tipo: 'saquear'; desde: string; objetivo: string }
  | { tipo: 'deshelar'; territorio: string }
  | { tipo: 'terminar_turno' }
