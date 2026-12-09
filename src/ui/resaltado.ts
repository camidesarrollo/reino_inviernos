// Qué elementos de la pantalla brillan cuando el consejero sugiere una jugada.
// Cada elemento resaltable tiene una clave; el consejo vigente decide cuáles se encienden.
import { claveHex, type Intencion } from '../motor'
import { useTienda } from './tienda'

/** Claves de pantalla que corresponden a una intención sugerida. */
export function clavesConsejo(i: Intencion): string[] {
  switch (i.tipo) {
    case 'ingreso_base':
      return [`recurso:${i.recurso}`]
    case 'fuego_hogar':
    case 'mover_ventisca':
      return [`t:${i.territorio}`]
    case 'mantenimiento':
      return ['boton:mantenimiento']
    case 'comerciar_banco':
      return ['pestania:banco', `banco-da:${i.da}`, `banco-recibe:${i.recibe}`]
    case 'terminar_negociacion':
      return ['boton:terminar_negociacion']
    case 'descartar':
      return ['boton:descartar']
    case 'explorar':
      return ['accion:explorar', `hex:${claveHex(i.hex)}`]
    case 'expandir':
      return ['accion:expandir', `t:${i.desde}`, `t:${i.hacia}`]
    case 'reclutar':
      return ['accion:reclutar', `t:${i.territorio}`]
    case 'construir':
      return ['accion:construir', `t:${i.territorio}`, `edificio:${i.edificio}`]
    case 'deshelar':
      return ['accion:deshelar', `t:${i.territorio}`]
    case 'atacar':
      return ['accion:atacar', `t:${i.objetivo}`, ...i.origenes.map((o) => `t:${o.territorio}`)]
    case 'saquear':
      return ['accion:saquear', `t:${i.objetivo}`, `t:${i.desde}`]
    case 'mover':
      return ['accion:mover', `t:${i.desde}`, `t:${i.hacia}`]
    case 'aceptar_contrato':
      return [`aceptar:${i.contrato}`]
    case 'entregar_contrato':
      return [`entregar:${i.contrato}`]
    case 'terminar_turno':
      return ['boton:terminar_turno']
    default:
      return []
  }
}

/** Consejo vigente (solo si se pidió para el estado actual de la partida). */
export const useConsejo = () => useTienda((s) => (s.consejo && s.consejo.estado === s.estado ? s.consejo.intencion : null))

/** ¿Debe brillar el elemento con esta clave? */
export const useBrilla = (clave: string) => {
  const i = useConsejo()
  return i !== null && clavesConsejo(i).includes(clave)
}

/** Clase CSS para un elemento resaltado por el consejero. */
export const brillo = (activo: boolean) => (activo ? 'brilla-consejo' : '')
