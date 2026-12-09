import { useEffect, useState } from 'react'
import {
  aconsejar,
  excedente,
  NOMBRE_FASE,
  NOMBRE_RECURSO,
  PARAMETROS,
  propuestaDescarte,
  propuestaMantenimiento,
  RECURSOS,
  activasDesplegadas,
  limiteIntercambios,
  validar,
  vacio,
  type Fase,
  type Recurso,
  type Recursos,
} from '../motor'
import { img } from './arte'
import { describirIntencion, guiaFase, infoAccion, OBJETIVO } from './ayuda'
import { useEsMovil } from './movil'
import { calcularObjetivos } from './objetivos'
import { brillo, useBrilla, useConsejo } from './resaltado'
import { TurnoRival } from './rival'
import { HUMANO, useTienda, type Modo } from './tienda'

const FASES: Fase[] = ['inicio', 'evento', 'ingreso_base', 'produccion', 'mantenimiento', 'negociacion', 'turnos', 'cierre']
const SEGUNDOS_NEGOCIACION = 90

export function BarraSuperior() {
  const { estado, abrir, salir } = useTienda()
  const e = estado!
  const movil = useEsMovil()
  if (movil)
    return (
      <header className="panel flex items-center gap-2 px-2 py-1">
        <span className="titulo-panel shrink-0 text-xs" aria-label={`Ronda ${e.ronda} de ${e.rondas}`}>
          Ronda <b className="text-oro">{e.ronda}</b>/{e.rondas}
        </span>
        <span className="flex min-w-0 flex-1 items-center justify-center gap-1">
          <img src={img.fase(e.fase)} alt="" className="h-7 w-7 shrink-0 object-contain drop-shadow-[0_0_6px_#a9d0e6]" />
          <span className="truncate text-xs font-semibold text-hielo-100">{NOMBRE_FASE[e.fase]}</span>
        </span>
        <button type="button" className="boton px-2 py-1 text-xs" onClick={() => abrir({ tipo: 'introduccion' })} aria-label="Cómo se juega">
          ?
        </button>
        <button type="button" className="boton px-2 py-1 text-xs" onClick={() => abrir({ tipo: 'ayudas' })}>
          Ayudas
        </button>
        <button type="button" className="boton px-2 py-1 text-xs" onClick={() => confirm('¿Salir de la partida?') && salir()} aria-label="Salir">
          ✕
        </button>
      </header>
    )
  return (
    <header className="panel flex items-center gap-4 px-4 py-2">
      <h1 className="titulo-panel hidden text-lg whitespace-nowrap text-hielo-50 xl:block">El Reino de los Inviernos</h1>
      <div className="flex items-center gap-1.5" aria-label={`Ronda ${e.ronda} de ${e.rondas}`}>
        <span className="titulo-panel text-xs text-hielo-200">Ronda</span>
        {Array.from({ length: e.rondas }, (_, k) => (
          <span
            key={k}
            className={`flex h-7 w-7 items-center justify-center rounded-full border text-sm font-bold ${
              k + 1 === e.ronda ? 'border-oro bg-oro/30 text-white' : k + 1 < e.ronda ? 'border-hielo-300/40 bg-pizarra-950 text-hielo-200/60' : 'border-hielo-300/40 text-hielo-200'
            }`}
          >
            {k + 1}
          </span>
        ))}
      </div>
      <ol className="flex flex-1 items-center justify-center gap-1" aria-label="Fases de la ronda">
        {FASES.map((f) => {
          const actual = e.fase === f
          return (
            <li key={f} className="flex flex-col items-center" title={NOMBRE_FASE[f]} aria-current={actual ? 'step' : undefined}>
              <img src={img.fase(f)} alt={NOMBRE_FASE[f]} className={`h-9 w-9 object-contain transition ${actual ? 'scale-125 drop-shadow-[0_0_8px_#a9d0e6]' : 'opacity-45 grayscale-[60%]'}`} />
              {actual && <span className="text-[10px] font-semibold whitespace-nowrap text-hielo-100">{NOMBRE_FASE[f]}</span>}
            </li>
          )
        })}
      </ol>
      <button type="button" className="boton text-sm" onClick={() => abrir({ tipo: 'introduccion' })}>
        Cómo se juega
      </button>
      <button type="button" className="boton text-sm" onClick={() => abrir({ tipo: 'ayudas' })}>
        Ayudas
      </button>
      <button type="button" className="boton text-sm" onClick={() => confirm('¿Salir de la partida?') && salir()}>
        Salir
      </button>
    </header>
  )
}

/** Recuadro "¿Qué hago ahora?" sobre el mapa. */
export function Guia() {
  const { estado } = useTienda()
  const movil = useEsMovil()
  // En el móvil empieza plegada para dejar sitio al mapa; el consejero se ve siempre.
  const [abierta, setAbierta] = useState(!movil)
  const e = estado!
  const g = guiaFase(e)
  if (!g.titulo) return null
  return (
    <div className="panel mx-auto w-full max-w-3xl px-3 py-2 text-sm max-lg:max-h-[38vh] max-lg:overflow-y-auto max-lg:px-2 max-lg:py-1.5 max-lg:text-xs">
      <button type="button" className="flex w-full items-center justify-between gap-3" onClick={() => setAbierta(!abierta)} aria-expanded={abierta}>
        <span className="titulo-panel text-sm text-oro max-lg:text-xs">¿Qué hago ahora? · {g.titulo}</span>
        <span className="text-xs text-hielo-200">{abierta ? 'ocultar' : 'mostrar'}</span>
      </button>
      {abierta && (
        <div className="mt-1 space-y-0.5 text-hielo-100">
          {g.texto.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      )}
      <Consejero />
      {abierta && <p className="mt-0.5 text-xs text-hielo-200">{OBJETIVO}</p>}
    </div>
  )
}

/** Botón «Pedir consejo»: qué haría el consejero en tu lugar y por qué, con opción de hacerlo. */
function Consejero() {
  const { estado, iaPensando, enviar, pedirConsejo } = useTienda()
  const e = estado!
  // El consejo vale para el estado en que se pidió (está en la tienda para que brillen el mapa y los botones);
  // en cuanto cambia la partida, se oculta.
  const visible = useConsejo() !== null
  const enMiTurno = e.fase !== 'turnos' || e.turno?.jugador === HUMANO
  // Mientras el rival mueve, la partida cambia y el consejo quedaría viejo al instante: se espera a que termine.
  const consejo = enMiTurno && !iaPensando ? aconsejar(e, HUMANO) : null
  // Lleva a la vista lo que brilla si queda fuera (por ejemplo, un contrato en el panel lateral).
  useEffect(() => {
    if (visible) requestAnimationFrame(() => document.querySelector('.brilla-consejo')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }, [visible])
  if (!consejo) return null
  const { intencion: i, motivo } = consejo
  if (!visible)
    return (
      <button type="button" className="boton boton-oro mt-1 px-3 py-1 text-sm" onClick={() => pedirConsejo(i)}>
        💡 Pedir consejo
      </button>
    )
  return (
    <div className="mt-1 rounded-md bg-oro/15 px-2 py-1.5 text-hielo-50" role="status">
      <p>
        <b className="text-oro">Consejero:</b> {describirIntencion(e, i)}.
      </p>
      <p className="text-hielo-100">
        <b className="text-hielo-200">Por qué:</b> {motivo}
      </p>
      <div className="mt-1 flex gap-2">
        <button type="button" className="boton boton-oro px-3 py-0.5 text-sm" onClick={() => enviar(i)}>
          Hacerlo
        </button>
        <button type="button" className="boton px-3 py-0.5 text-sm" onClick={() => pedirConsejo(null)}>
          Cerrar
        </button>
        <span className="self-center text-xs text-hielo-200">Lo que te sugiero brilla en dorado: también puedes hacerlo tú.</span>
      </div>
    </div>
  )
}

const NOMBRES: Record<Exclude<Modo, null>, string> = {
  explorar: 'Explorar',
  expandir: 'Expandir',
  reclutar: 'Reclutar',
  construir: 'Construir',
  atacar: 'Atacar',
  mover: 'Mover',
  abandonar: 'Abandonar',
  deshelar: 'Deshelar',
  saquear: 'Saquear',
}

const ACCIONES: { modo: Exclude<Modo, null>; icono: string; nombre: string }[] = [
  { modo: 'explorar', icono: 'explorar', nombre: 'Explorar' },
  { modo: 'expandir', icono: 'expandir', nombre: 'Expandir' },
  { modo: 'reclutar', icono: 'reclutar', nombre: 'Reclutar' },
  { modo: 'construir', icono: 'construir', nombre: 'Construir' },
  { modo: 'atacar', icono: 'atacar', nombre: 'Atacar' },
]

export function Mando() {
  const { estado, aviso, iaPensando } = useTienda()
  const e = estado!
  const jug = e.jugadores[HUMANO]

  let contenido: React.ReactNode
  if (e.ventiscaPendiente === HUMANO)
    contenido = (
      <Fila
        icono={<span className="ficha-ventisca h-11 w-11 text-2xl" />}
        titulo="¡Ventisca!"
        texto="Pulsa en el mapa el territorio donde la dejas: no producirá mientras siga allí. Si es del rival, te da 1 recurso al azar y se le congela 1 unidad."
      />
    )
  else if (e.ventiscaPendiente !== null)
    contenido = <Fila icono={<span className="ficha-ventisca h-11 w-11 text-2xl" />} titulo="¡Ventisca!" texto={`${e.jugadores[e.ventiscaPendiente].nombre} está moviendo la Ventisca…`} />
  else if (e.fase === 'ingreso_base' && !jug.ingresoElegido) contenido = <IngresoBase />
  else if (e.fase === 'produccion' && !jug.fuegoUsado)
    contenido = <Fila icono={img.marcador('fuego_hogar')} titulo="Fuego del hogar" texto="Pulsa uno de tus territorios en el mapa: produce otra vez, con su edificio. Las cifras doradas indican lo que darían." />
  else if (e.fase === 'mantenimiento' && !jug.mantenimientoHecho) contenido = <Mantenimiento />
  else if (e.fase === 'negociacion' && !jug.negociacionTerminada) contenido = <Negociacion />
  else if (e.fase === 'turnos' && e.turno?.jugador === HUMANO) contenido = <MiTurno />
  else if (e.fase === 'cierre' && excedente(e, HUMANO) > 0) contenido = <Descarte />
  else if (e.fase === 'turnos') contenido = <TurnoRival />
  else if (e.fase !== 'fin') contenido = <Fila titulo={NOMBRE_FASE[e.fase]} texto={iaPensando ? 'El rival está decidiendo…' : 'Esperando…'} />

  return (
    <div className="panel px-4 py-2 max-lg:px-2 max-lg:py-1.5">
      {contenido}
      {aviso && (
        <div className="mt-1.5 text-sm text-red-300" role="alert">
          {aviso}
        </div>
      )}
    </div>
  )
}

function Fila({ titulo, texto, icono, children }: { titulo: string; texto: string; icono?: string | React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {typeof icono === 'string' ? <img src={icono} alt="" className="h-11 w-11 object-contain max-lg:h-8 max-lg:w-8" /> : icono}
      <div className="max-w-xl max-lg:min-w-0 max-lg:flex-1 max-lg:basis-48">
        <div className="titulo-panel text-sm max-lg:text-xs">{titulo}</div>
        <div className="text-sm text-hielo-200 max-lg:text-xs">{texto}</div>
      </div>
      {children}
    </div>
  )
}

function BotonRecurso({ r, onClick, disabled, extra, clave }: { r: Recurso; onClick: () => void; disabled?: boolean; extra?: string; clave?: string }) {
  const brilla = useBrilla(clave ?? '')
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`boton flex items-center gap-1.5 capitalize ${brillo(brilla)}`}>
      <img src={img.recurso(r)} alt="" className="h-7 w-7" />
      <span>
        {NOMBRE_RECURSO[r]}
        {extra && <span className="block text-[10px] font-normal text-hielo-200 normal-case">{extra}</span>}
      </span>
    </button>
  )
}

const USOS: Record<Recurso, string> = {
  madera: 'expandir, construir, reclutar',
  cristales: 'edificios, contratos',
  alimentos: 'explorar, reclutar, mantener',
  monedas: 'reclutar, contratos',
}

function IngresoBase() {
  const { estado, enviar } = useTienda()
  const r = estado!.jugadores[HUMANO].recursos
  return (
    <Fila titulo="Ingreso base" texto="Elige 1 recurso gratis para esta ronda.">
      <div className="flex gap-2 max-lg:grid max-lg:w-full max-lg:grid-cols-2">
        {RECURSOS.map((k) => (
          <BotonRecurso key={k} r={k} clave={`recurso:${k}`} extra={`tienes ${r[k]} · ${USOS[k]}`} onClick={() => enviar({ tipo: 'ingreso_base', recurso: k })} />
        ))}
      </div>
    </Fila>
  )
}

function Mantenimiento() {
  const { estado, enviar, abrir } = useTienda()
  const e = estado!
  const jug = e.jugadores[HUMANO]
  const activas = activasDesplegadas(e, HUMANO)
  const necesario = Math.ceil(activas / 2)
  const pago = Math.min(necesario, jug.recursos.alimentos)
  const congelar = Math.max(0, activas - 2 * pago)
  const propuesta = propuestaMantenimiento(e, HUMANO)
  const brillaConfirmar = useBrilla('boton:mantenimiento')
  const reactivar = Object.values(propuesta.reactivar).reduce((s, n) => s + n, 0)
  const previas = e.territorios.filter((t) => t.duenio === HUMANO).reduce((s, t) => s + t.unidades.filter((u) => u.congelada).length, 0)
  const partes = [`${activas} unidades activas comen ${necesario} ${necesario === 1 ? 'alimento' : 'alimentos'}; pagas ${pago} (tienes ${jug.recursos.alimentos}).`]
  if (congelar) partes.push(`Se congelarán ${congelar}.`)
  if (previas) partes.push(`Congeladas de antes: ${previas}; reactivas ${reactivar} y ${previas - reactivar} vuelven a la reserva.`)
  return (
    <Fila icono={img.interfaz('acciones_restantes')} titulo="Mantenimiento" texto={partes.join(' ')}>
      <div className="ml-auto flex gap-2">
        <button type="button" className="boton" onClick={() => abrir({ tipo: 'mantenimiento' })}>
          Ajustar…
        </button>
        <button type="button" className={`boton boton-oro ${brillo(brillaConfirmar)}`} onClick={() => enviar({ tipo: 'mantenimiento', decision: propuesta })}>
          Confirmar
        </button>
      </div>
    </Fila>
  )
}

function Negociacion() {
  const { estado, enviar } = useTienda()
  const e = estado!
  const jug = e.jugadores[HUMANO]
  const [pestania, setPestania] = useState<'banco' | 'rival'>('banco')
  const [quedan, setQuedan] = useState(SEGUNDOS_NEGOCIACION)
  useEffect(() => {
    const t = setInterval(() => setQuedan((q) => q - 1), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (quedan <= 0) enviar({ tipo: 'terminar_negociacion' })
  }, [quedan, enviar])
  const limite = limiteIntercambios(e, HUMANO)
  const brillaBanco = useBrilla('pestania:banco') && pestania !== 'banco'
  const brillaTerminar = useBrilla('boton:terminar_negociacion')
  return (
    <div className="flex items-start gap-3 max-lg:flex-col max-lg:gap-1.5">
      <div className="w-28 shrink-0 text-center max-lg:flex max-lg:w-full max-lg:items-center max-lg:gap-2 max-lg:text-left">
        <img src={img.interfaz('cuenta_atras')} alt="" className="mx-auto h-10 max-lg:mx-0 max-lg:h-7" />
        <div className="titulo-panel text-lg tabular-nums">{quedan} s</div>
        <div className="text-xs text-hielo-200">
          Intercambios {jug.intercambiosUsados}/{limite}
        </div>
      </div>
      <div className="min-w-0 flex-1 max-lg:w-full">
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          <button type="button" className={`boton px-3 py-1 text-sm ${pestania === 'banco' ? 'boton-oro' : ''} ${brillo(brillaBanco)}`} onClick={() => setPestania('banco')}>
            Banco 3:1
          </button>
          <button type="button" className={`boton px-3 py-1 text-sm ${pestania === 'rival' ? 'boton-oro' : ''}`} onClick={() => setPestania('rival')}>
            Ofrecer al rival
          </button>
          <button type="button" className={`boton boton-oro ml-auto px-3 py-1 text-sm ${brillo(brillaTerminar)}`} onClick={() => enviar({ tipo: 'terminar_negociacion' })}>
            Terminar negociación
          </button>
        </div>
        {pestania === 'banco' ? <Banco /> : <OfertaRival />}
      </div>
    </div>
  )
}

function Banco() {
  const { estado, enviar } = useTienda()
  const e = estado!
  const jug = e.jugadores[HUMANO]
  const [da, setDa] = useState<Recurso | null>(null)
  const sinIntercambios = jug.intercambiosUsados >= limiteIntercambios(e, HUMANO)
  if (sinIntercambios) return <p className="text-sm text-hielo-200">No te quedan intercambios esta ronda.</p>
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-sm text-hielo-200">{da ? `Das 3 de ${NOMBRE_RECURSO[da]}. Recibes:` : 'Das 3 de:'}</span>
      {!da && RECURSOS.map((r) => <BotonRecurso key={r} r={r} clave={`banco-da:${r}`} extra={`tienes ${jug.recursos[r]}`} disabled={jug.recursos[r] < PARAMETROS.banco} onClick={() => setDa(r)} />)}
      {da &&
        RECURSOS.filter((r) => r !== da).map((r) => (
          <BotonRecurso
            key={r}
            r={r}
            clave={`banco-recibe:${r}`}
            disabled={!validar(e, HUMANO, { tipo: 'comerciar_banco', da, recibe: r }).ok}
            onClick={() => {
              enviar({ tipo: 'comerciar_banco', da, recibe: r })
              setDa(null)
            }}
          />
        ))}
      {da && (
        <button type="button" className="boton" onClick={() => setDa(null)}>
          Volver
        </button>
      )}
    </div>
  )
}

export function Stepper({ valor, max, onChange }: { valor: number; max: number; onChange: (n: number) => void }) {
  return (
    <span className="flex items-center gap-1">
      <button type="button" className="boton px-1.5 py-0 text-sm" disabled={valor <= 0} onClick={() => onChange(valor - 1)} aria-label="menos">
        −
      </button>
      <b className="w-4 text-center tabular-nums">{valor}</b>
      <button type="button" className="boton px-1.5 py-0 text-sm" disabled={valor >= max} onClick={() => onChange(valor + 1)} aria-label="más">
        +
      </button>
    </span>
  )
}

function OfertaRival() {
  const { estado, enviar } = useTienda()
  const e = estado!
  const yo = e.jugadores[HUMANO]
  const rival = e.jugadores[1 - HUMANO]
  const [da, setDa] = useState<Recursos>(vacio())
  const [pide, setPide] = useState<Recursos>(vacio())
  const v = validar(e, HUMANO, { tipo: 'ofrecer', da, recibe: pide })
  const ultima = [...e.registro].reverse().find((r) => r.jugador === 1 - HUMANO && r.texto.includes('la oferta de'))
  return (
    <div className="space-y-1.5">
      <div className="grid w-fit grid-cols-[auto_repeat(4,auto)] items-center gap-x-5 gap-y-1 text-sm">
        <span className="text-hielo-200">Das</span>
        {RECURSOS.map((k) => (
          <span key={k} className="flex items-center gap-1">
            <img src={img.recurso(k)} alt={k} className="h-6 w-6" />
            <Stepper valor={da[k]} max={yo.recursos[k]} onChange={(n) => setDa({ ...da, [k]: n })} />
          </span>
        ))}
        <span className="text-hielo-200">Pides</span>
        {RECURSOS.map((k) => (
          <span key={k} className="flex items-center gap-1">
            <img src={img.recurso(k)} alt={k} className="h-6 w-6" />
            <Stepper valor={pide[k]} max={rival.recursos[k]} onChange={(n) => setPide({ ...pide, [k]: n })} />
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="boton boton-oro px-3 py-1 text-sm"
          disabled={!v.ok}
          title={v.ok ? 'El rival acepta si le conviene' : v.motivo}
          onClick={() => {
            if (enviar({ tipo: 'ofrecer', da, recibe: pide })) {
              setDa(vacio())
              setPide(vacio())
            }
          }}
        >
          Enviar oferta
        </button>
        <span className="text-xs text-hielo-200">{!v.ok ? v.motivo : 'El rival acepta si lo que recibe le hace más falta que lo que da.'}</span>
        {ultima && <span className={`text-xs ${ultima.texto.startsWith('acepta') ? 'text-emerald-300' : 'text-amber-200'}`}>Última: {ultima.texto}</span>}
      </div>
    </div>
  )
}

function MiTurno() {
  const { estado, modo, setModo, enviar, origen } = useTienda()
  const e = estado!
  const t = e.turno!
  const movil = useEsMovil()
  const [foco, setFoco] = useState<Exclude<Modo, null> | null>(null)
  // En pantallas táctiles no hay «pasar el ratón»: el toque emularía un foco que tapa la instrucción.
  const enfocar = movil ? () => {} : setFoco
  const quedan = PARAMETROS.acciones - t.accionesUsadas
  const instruccion = calcularObjetivos(e, modo, origen).instruccion
  const mostrado = movil ? modo : (foco ?? modo)
  const info = mostrado ? infoAccion(e, mostrado) : null
  const brillaTerminar = useBrilla('boton:terminar_turno')
  const alternar = (m: Exclude<Modo, null>) => setModo(modo === m ? null : m)

  const botones = (
    <>
      {ACCIONES.map((a) => (
        <BotonAccion key={a.modo} modo={a.modo} icono={a.icono} nombre={a.nombre} activo={modo === a.modo} onFoco={enfocar} onClick={() => alternar(a.modo)} />
      ))}
      {e.variantes.saqueo && <BotonAccion modo="saquear" icono="" nombre="Saquear" activo={modo === 'saquear'} onFoco={enfocar} onClick={() => alternar('saquear')} />}
      {e.variantes.invierno && <BotonAccion modo="deshelar" icono="" nombre="Deshelar" activo={modo === 'deshelar'} onFoco={enfocar} onClick={() => alternar('deshelar')} />}
      <span className="mx-0.5 h-12 w-px shrink-0 self-center bg-hielo-300/30" />
      <BotonAccion modo="mover" icono="movimiento_gratuito" nombre="Mover" activo={modo === 'mover'} onFoco={enfocar} onClick={() => alternar('mover')} />
      <BotonAccion modo="abandonar" icono="abandonar_territorio" nombre="Abandonar" activo={modo === 'abandonar'} onFoco={enfocar} onClick={() => alternar('abandonar')} />
    </>
  )

  const ayuda =
    modo && !(foco && !movil) && instruccion ? (
      <span className="text-hielo-50">
        {instruccion}{' '}
        <span className="text-hielo-200">{movil ? '(toca Cancelar para salir)' : '(clic derecho o vuelve a pulsar la acción para cancelar)'}</span>
      </span>
    ) : info && mostrado ? (
      <span>
        <b>{NOMBRES[mostrado]}</b> <span className="text-oro">· {info.coste}</span> · <span className="text-hielo-100">{info.efecto}</span>
        {info.motivo && <span className="block text-red-300">No disponible: {info.motivo}.</span>}
      </span>
    ) : (
      <span className="text-hielo-200">
        {movil ? 'Toca una acción y luego el mapa. Desliza la fila para ver todas.' : 'Elige una acción. Pasa el ratón por encima para ver qué cuesta y qué te dará.'}
      </span>
    )

  if (movil)
    return (
      <div>
        <div className="flex items-center gap-2">
          <img src={img.interfaz('acciones_restantes')} alt="" className="h-7 w-7" />
          <span className="text-xs whitespace-nowrap">
            <b className="text-base">{quedan}</b>/{PARAMETROS.acciones} acciones
          </span>
          {modo && (
            <button type="button" className="boton px-2.5 py-1 text-xs" onClick={() => setModo(null)}>
              Cancelar
            </button>
          )}
          <button
            type="button"
            className={`boton boton-oro ml-auto flex items-center gap-1.5 px-2.5 py-1 text-sm whitespace-nowrap ${brillo(brillaTerminar)}`}
            onClick={() => enviar({ tipo: 'terminar_turno' })}
          >
            <img src={img.accion('terminar_turno')} alt="" className="h-6 w-6" />
            Terminar turno
          </button>
        </div>
        <div className="-mx-2 mt-1 flex gap-1.5 overflow-x-auto px-2 pt-1 pb-1.5">{botones}</div>
        <div className="min-h-8 text-xs leading-snug">{ayuda}</div>
      </div>
    )

  return (
    <div>
      <div className="flex items-center gap-1.5">
        <div className="mr-1 shrink-0 text-center" title="Acciones principales que te quedan">
          <img src={img.interfaz('acciones_restantes')} alt="" className="mx-auto h-9 w-9" />
          <div className="text-xs">
            <b className="text-base">{quedan}</b>/{PARAMETROS.acciones} acciones
          </div>
        </div>
        {botones}
        <div className="ml-auto shrink-0">
          <button type="button" className={`boton boton-oro flex items-center gap-2 text-base whitespace-nowrap ${brillo(brillaTerminar)}`} onClick={() => enviar({ tipo: 'terminar_turno' })}>
            <img src={img.accion('terminar_turno')} alt="" className="h-8 w-8" />
            Terminar turno
          </button>
        </div>
      </div>
      <div className="mt-1.5 min-h-10 text-sm">{ayuda}</div>
    </div>
  )
}

/** Coste abreviado para el botón (el completo sale al pasar el ratón). */
function subtitulo(coste: string) {
  if (coste.startsWith('Gratis')) return 'gratis'
  return coste
    .replace('1 acción + ', '')
    .replace('1 acción ', '')
    .replace('coste del edificio (desde 2 maderas)', 'desde 2 maderas')
}

function BotonAccion(p: { modo: Exclude<Modo, null>; icono: string; nombre: string; activo: boolean; onClick: () => void; onFoco: (m: Exclude<Modo, null> | null) => void }) {
  const e = useTienda((s) => s.estado)!
  const info = infoAccion(e, p.modo)
  // Brilla si el consejero sugiere esta acción y aún no está elegida (ya elegida, lo que brilla es el mapa).
  const brilla = useBrilla(`accion:${p.modo}`) && !p.activo
  return (
    <button
      type="button"
      onClick={p.onClick}
      disabled={!info.ok && !p.activo}
      aria-pressed={p.activo}
      title={info.ok ? `${p.nombre}: ${info.coste}` : `${p.nombre}: ${info.motivo}`}
      onMouseEnter={() => p.onFoco(p.modo)}
      onMouseLeave={() => p.onFoco(null)}
      onFocus={() => p.onFoco(p.modo)}
      onBlur={() => p.onFoco(null)}
      className={`relative flex w-[66px] shrink-0 flex-col items-center rounded-lg border px-1 py-1 transition disabled:cursor-not-allowed ${
        p.activo ? 'border-oro bg-oro/20 shadow-[0_0_12px_rgba(217,181,106,0.5)]' : 'border-hielo-300/25 bg-pizarra-950/50 enabled:hover:border-hielo-200/70'
      } ${!info.ok ? 'opacity-40 grayscale' : ''} ${brillo(brilla)}`}
    >
      {p.icono ? <img src={img.accion(p.icono)} alt="" className="h-10 w-10 object-contain" /> : <span className={`icono-${p.modo} block`} />}
      <span className="text-xs font-semibold">{p.nombre}</span>
      <span className="text-[10px] leading-tight text-hielo-200">{info.ok ? subtitulo(info.coste) : 'no disponible'}</span>
    </button>
  )
}

function Descarte() {
  const { estado, enviar } = useTienda()
  const e = estado!
  const jug = e.jugadores[HUMANO]
  const ex = excedente(e, HUMANO)
  const [fuera, setFuera] = useState<Recursos>(() => propuestaDescarte(e, HUMANO))
  const n = RECURSOS.reduce((s, k) => s + fuera[k], 0)
  const brillaDescartar = useBrilla('boton:descartar')
  return (
    <Fila icono={img.marcador('capacidad_almacen')} titulo="Almacén lleno" texto={`Superas tu almacén en ${ex}. Elige qué descartas (llevas ${n} de ${ex}).`}>
      <div className="flex flex-wrap items-center gap-3">
        {RECURSOS.map((k) => (
          <span key={k} className="flex items-center gap-1 text-sm">
            <img src={img.recurso(k)} alt={k} className="h-7 w-7" />
            <Stepper valor={fuera[k]} max={jug.recursos[k]} onChange={(v) => setFuera({ ...fuera, [k]: v })} />
          </span>
        ))}
        <button type="button" className={`boton boton-oro ${brillo(brillaDescartar)}`} disabled={n !== ex} onClick={() => enviar({ tipo: 'descartar', recursos: fuera })}>
          Descartar
        </button>
      </div>
    </Fila>
  )
}

