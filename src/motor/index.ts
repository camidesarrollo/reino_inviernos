// API pública del motor. Pensado para moverse tal cual a packages/engine (docs/tecnologia.md §3).
export * from './tipos'
export * from './datos'
export * from './consultas'
export { crearPartida, validar, aplicar, formatearRecursos, propuestaMantenimiento, propuestaDescarte, excedente } from './reglas'
export type { OpcionesPartida, Resultado } from './reglas'
export { aconsejar, decidir, jugarIA } from './ia'
export type { Consejo } from './ia'
export { huecosExplorables, adyacentes, claveHex, distancia } from './mapa'
