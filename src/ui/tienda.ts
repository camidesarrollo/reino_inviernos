// Estado del cliente (Zustand). En la demo el motor corre en el navegador; con servidor,
// `enviar` mandará la intención por Socket.IO y el estado llegará confirmado (docs/tecnologia.md §6.2).
import { create } from 'zustand'
import { aplicar, crearPartida, decidir, PARAMETROS, validar, type ContratoId, type Estado, type Intencion } from '../motor'

export const HUMANO = 0
const PAUSA_IA = 1600 // ms entre acciones del rival en su turno, para poder seguirlas en el mapa
const PAUSA_COMBATE = 3200 // ms tras un ataque o saqueo del rival (dura la animación de los dados)

export type Modo =
  | null
  | 'explorar'
  | 'expandir'
  | 'reclutar'
  | 'construir'
  | 'atacar'
  | 'mover'
  | 'abandonar'
  | 'deshelar'
  | 'saquear'

export type Modal =
  | null
  | { tipo: 'construir'; territorio: string }
  | { tipo: 'atacar'; objetivo: string }
  | { tipo: 'mover'; desde: string; hacia: string }
  | { tipo: 'abandonar'; territorio: string }
  | { tipo: 'entregar'; contrato: ContratoId }
  | { tipo: 'carta'; src: string; titulo: string }
  | { tipo: 'ayudas' }
  | { tipo: 'introduccion' }
  | { tipo: 'mantenimiento' }

interface Tienda {
  estado: Estado | null
  modo: Modo
  origen: string | null // primer clic de "mover"
  modal: Modal
  aviso: string | null
  iaPensando: boolean
  /** Consejo pedido y el estado para el que vale: en cuanto la partida cambia, deja de mostrarse. */
  consejo: { intencion: Intencion; estado: Estado } | null
  nueva: (nombre: string) => void
  salir: () => void
  enviar: (i: Intencion) => boolean
  setModo: (m: Modo) => void
  setOrigen: (id: string | null) => void
  abrir: (m: Modal) => void
  cerrar: () => void
  avisar: (texto: string | null) => void
  pedirConsejo: (i: Intencion | null) => void
}

let temporizador: ReturnType<typeof setTimeout> | null = null

export const useTienda = create<Tienda>((set, get) => {
  /** Avanza al rival: en fases simultáneas decide al instante; en su turno, acción a acción con pausa. */
  function moverIA() {
    if (temporizador) return
    const paso = () => {
      temporizador = null
      const e = get().estado
      if (!e) return
      const j = e.jugadores.findIndex((jug, k) => jug.ia && decidir(e, k) !== null)
      if (j < 0) {
        set({ iaPensando: false })
        return
      }
      const i = decidir(e, j)!
      const ok = validar(e, j, i).ok
      const nuevo = aplicar(e, j, ok ? i : { tipo: 'terminar_turno' })
      const enTurno = e.fase === 'turnos'
      set({ estado: nuevo, iaPensando: true })
      // Tras un combate, pausa larga para ver la tirada de dados.
      const combate = ok && (i.tipo === 'atacar' || i.tipo === 'saquear')
      temporizador = setTimeout(paso, combate ? PAUSA_COMBATE : enTurno ? PAUSA_IA : 120)
    }
    set({ iaPensando: true })
    temporizador = setTimeout(paso, 350)
  }

  return {
    estado: null,
    modo: null,
    origen: null,
    modal: null,
    aviso: null,
    iaPensando: false,
    consejo: null,

    nueva(nombre) {
      if (temporizador) clearTimeout(temporizador)
      temporizador = null
      const estado = crearPartida({
        semilla: Math.floor(Math.random() * 2 ** 31),
        jugadores: [
          { nombre: nombre.trim() || 'Tú', color: 'azul', ia: false },
          { nombre: 'Reino del Norte', color: 'rojo', ia: true },
        ],
      })
      const vista = localStorage.getItem('reino.introduccion') === 'vista'
      set({ estado, modo: null, origen: null, modal: vista ? null : { tipo: 'introduccion' }, aviso: null })
      moverIA()
    },

    salir() {
      if (temporizador) clearTimeout(temporizador)
      temporizador = null
      set({ estado: null, modo: null, origen: null, modal: null, iaPensando: false })
    },

    enviar(i) {
      const e = get().estado
      if (!e) return false
      const v = validar(e, HUMANO, i)
      if (!v.ok) {
        set({ aviso: v.motivo })
        return false
      }
      const nuevo = aplicar(e, HUMANO, i)
      const sigueModo =
        nuevo.turno?.jugador === HUMANO &&
        nuevo.turno.accionesUsadas < PARAMETROS.acciones &&
        ['reclutar', 'explorar', 'expandir'].includes(get().modo ?? '')
      set({ estado: nuevo, modal: null, origen: null, aviso: null, modo: sigueModo ? get().modo : null })
      moverIA()
      return true
    },

    setModo: (modo) => set({ modo, origen: null, aviso: null }),
    setOrigen: (origen) => set({ origen }),
    abrir: (modal) => set({ modal }),
    cerrar: () => set({ modal: null }),
    avisar: (aviso) => set({ aviso }),
    pedirConsejo: (i) => set({ consejo: i && get().estado ? { intencion: i, estado: get().estado! } : null }),
  }
})
