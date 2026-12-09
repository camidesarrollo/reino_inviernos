import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  bloqueo,
  CARTAS_PRODUCCION,
  claveHex,
  EDIFICIOS,
  huecosExplorables,
  produccionDe,
  PARAMETROS,
  proteccion,
  RECURSOS,
  TERRENOS,
  validar,
  type Estado,
  type Hex,
  type Territorio,
} from '../motor'
import { img } from './arte'
import { calcularObjetivos, origenExpansion, origenSaqueo } from './objetivos'
import { useEsMovil } from './movil'
import { useBrilla, useConsejo } from './resaltado'
import { AnilloRival } from './rival'
import { HUMANO, useTienda } from './tienda'

// Geometría medida sobre las losetas (lienzo de 512): silueta de 420×408, centro en (256, 265).
const S = 168 // ancho de la loseta en pantalla
const ANCHO_HEX = S * (420 / 512)
const PASO_FILA = S * (306 / 512)
const CENTRO_Y = 265 / 512
const HEX_CLIP = 'polygon(50% 11.9%, 90.8% 32.2%, 90.8% 72.7%, 50% 91.6%, 9% 72.7%, 9% 32.2%)'

const posicion = (h: Hex) => ({ x: ANCHO_HEX * (h.q + h.r / 2), y: PASO_FILA * h.r })

export function Mapa() {
  const estado = useTienda((s) => s.estado)!
  const modo = useTienda((s) => s.modo)
  const origen = useTienda((s) => s.origen)
  const objetivos = useMemo(() => calcularObjetivos(estado, modo, origen), [estado, modo, origen])
  const consejo = useConsejo()
  // Casilla que sugiere explorar el consejero: se muestra aunque no esté activo el modo Explorar.
  const huecoConsejo = consejo?.tipo === 'explorar' && !objetivos.huecos.some((h) => claveHex(h) === claveHex(consejo.hex)) ? consejo.hex : null

  // Encaja el mapa (más los huecos explorables, para que no salte al explorar) en el contenedor.
  const caja = useRef<HTMLDivElement>(null)
  const [tam, setTam] = useState({ w: 800, h: 600 })
  useLayoutEffect(() => {
    const el = caja.current
    if (!el) return
    const ro = new ResizeObserver(([entrada]) => setTam({ w: entrada.contentRect.width, h: entrada.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const todos = [...estado.territorios.map((t) => t.hex), ...huecosExplorables(estado)]
  const xs = todos.map((h) => posicion(h).x)
  const ys = todos.map((h) => posicion(h).y)
  const minX = Math.min(...xs) - S / 2
  const maxX = Math.max(...xs) + S / 2
  const minY = Math.min(...ys) - S * CENTRO_Y
  const maxY = Math.max(...ys) + S * (1 - CENTRO_Y)
  const ancho = maxX - minX
  const alto = maxY - minY
  const ajuste = Math.min(tam.w / ancho, tam.h / alto)
  // En el móvil (vertical) el mapa entero quedaría diminuto: se amplía hasta llenar el alto y se arrastra con el dedo.
  const movil = useEsMovil()
  const escala = movil ? Math.max(ajuste, Math.min(tam.h / alto, ajuste * 1.7, 1.1)) : Math.min(ajuste, 1.25)
  const lienzo = { w: Math.max(tam.w, ancho * escala), h: Math.max(tam.h, alto * escala) }

  // Al cambiar el tamaño, el mapa empieza centrado.
  const desplazable = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = desplazable.current
    if (!el) return
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
  }, [escala])

  const [encima, setEncima] = useState<string | null>(null)
  const ordenados = [...estado.territorios].sort((a, b) => a.hex.r - b.hex.r || a.hex.q - b.hex.q)
  const hayModo = objetivos.territorios.size > 0 || objetivos.huecos.length > 0

  return (
    <div ref={caja} className="relative h-full w-full overflow-hidden">
      <div
        ref={desplazable}
        className="absolute inset-0 overflow-auto [scrollbar-width:none]"
        onClick={(ev) => !(ev.target as HTMLElement).closest('button') && setEncima(null)}
      >
        <div className="relative" style={{ width: lienzo.w, height: lienzo.h }}>
          <div
            className="absolute origin-top-left"
            style={{
              left: (lienzo.w - ancho * escala) / 2,
              top: (lienzo.h - alto * escala) / 2,
              width: ancho,
              height: alto,
              transform: `scale(${escala})`,
            }}
          >
            {ordenados.map((t) => (
              <Loseta
                key={t.id}
                t={t}
                x={posicion(t.hex).x - minX}
                y={posicion(t.hex).y - minY}
                objetivo={objetivos.territorios.has(t.id)}
                atenuada={hayModo && !objetivos.territorios.has(t.id)}
                seleccionada={origen === t.id}
                onEncima={setEncima}
              />
            ))}
            {objetivos.huecos.map((h) => (
              <Hueco key={claveHex(h)} h={h} x={posicion(h).x - minX} y={posicion(h).y - minY} />
            ))}
            {huecoConsejo && <Hueco h={huecoConsejo} x={posicion(huecoConsejo).x - minX} y={posicion(huecoConsejo).y - minY} />}
            {/* Capa por encima de todas las losetas: lo que está haciendo el rival. */}
            {ordenados.map((t) => (
              <AnilloRival key={`r${t.id}`} id={t.id} left={posicion(t.hex).x - minX - S / 2} top={posicion(t.hex).y - minY - S * CENTRO_Y} ancho={S} />
            ))}
          </div>
        </div>
      </div>
      {encima && <FichaTerritorio id={encima} />}
    </div>
  )
}

/** Probabilidad de que un número salga en al menos 1 de las cartas de una ronda. */
function probabilidad(e: Estado, n: number) {
  const copias = n === 2 || n === 12 ? 1 : 2
  const mazo = CARTAS_PRODUCCION.length + (e.variantes.ventisca ? 2 : 0)
  const cartas = e.variantes.revelarPorTurno ? PARAMETROS.cartasProduccionPorTurno * e.jugadores.length : PARAMETROS.cartasProduccionPorRonda
  let ninguna = 1
  for (let k = 0; k < cartas; k++) ninguna *= (mazo - copias - k) / (mazo - k)
  return Math.round((1 - ninguna) * 100)
}

function FichaTerritorio({ id }: { id: string }) {
  const e = useTienda((s) => s.estado)!
  const t = e.territorios.find((x) => x.id === id)
  if (!t) return null
  const prod = produccionDe(e, t)
  const jug = t.duenio !== null ? e.jugadores[t.duenio] : null
  const p = jug ? proteccion(e, t) : null
  const b = bloqueo(e, t)
  return (
    <div className="panel pointer-events-none absolute bottom-2 left-2 z-10 w-72 max-w-[calc(100%-1rem)] p-3 text-sm max-lg:p-2 max-lg:text-xs">
      <div className="titulo-panel text-sm text-oro">
        {TERRENOS[t.terreno].nombre} · {t.numero}
      </div>
      <div className="mt-1 flex items-center gap-1">
        Produce
        {b && <b className="text-hielo-200">nada</b>}
        {RECURSOS.filter((k) => prod[k] > 0).map((k) => (
          <span key={k} className="flex items-center">
            <b>{prod[k]}</b>
            <img src={img.recurso(k)} alt={k} className="h-5 w-5" />
          </span>
        ))}
        <span className="text-hielo-200">cuando sale el {t.numero}</span>
      </div>
      <div className="text-xs text-hielo-200">Sale en el {probabilidad(e, t.numero)} % de las rondas · vale {TERRENOS[t.terreno].prestigio} de prestigio</div>
      {b && <div className="text-xs font-semibold text-sky-200">{b}{t.helada ? ' (Deshelar: 1 acción + 2 alimentos)' : ''}</div>}
      <div className="mt-1">{jug ? <span>De <b>{jug.nombre}</b></span> : <span className="text-hielo-200">Neutral: se puede ocupar con Expandir</span>}</div>
      {t.unidades.length > 0 && (
        <div className="text-xs">
          {t.unidades.filter((u) => !u.congelada).length} activas, {t.unidades.filter((u) => u.congelada).length} congeladas
        </div>
      )}
      {t.edificio && (
        <div className="text-xs">
          {EDIFICIOS[t.edificio].nombre}: {EDIFICIOS[t.edificio].efecto}
        </div>
      )}
      {p && <div className="text-xs text-amber-200">{p}</div>}
      {t.prioridadDe !== null && <div className="text-xs text-amber-200">Solo {e.jugadores[t.prioridadDe].nombre} puede reclamarlo este turno</div>}
    </div>
  )
}

function useClicTerritorio() {
  const { estado, modo, origen, enviar, abrir, setOrigen } = useTienda()
  return (t: Territorio) => {
    const e = estado!
    if (e.ventiscaPendiente === HUMANO) return enviar({ tipo: 'mover_ventisca', territorio: t.id })
    if (e.fase === 'produccion') return enviar({ tipo: 'fuego_hogar', territorio: t.id })
    switch (modo) {
      case 'expandir': {
        const desde = origenExpansion(e, t)
        if (desde) enviar({ tipo: 'expandir', desde: desde.id, hacia: t.id })
        return
      }
      case 'reclutar':
        return enviar({ tipo: 'reclutar', territorio: t.id })
      case 'construir':
        return abrir({ tipo: 'construir', territorio: t.id })
      case 'atacar':
        return abrir({ tipo: 'atacar', objetivo: t.id })
      case 'abandonar':
        return abrir({ tipo: 'abandonar', territorio: t.id })
      case 'deshelar':
        return enviar({ tipo: 'deshelar', territorio: t.id })
      case 'saquear': {
        const desde = origenSaqueo(e, t)
        if (desde) enviar({ tipo: 'saquear', desde: desde.id, objetivo: t.id })
        return
      }
      case 'mover':
        if (!origen) return setOrigen(t.id)
        if (validar(e, HUMANO, { tipo: 'mover', desde: origen, hacia: t.id, unidades: 2 }).ok) {
          return abrir({ tipo: 'mover', desde: origen, hacia: t.id })
        }
        return enviar({ tipo: 'mover', desde: origen, hacia: t.id, unidades: 1 })
    }
  }
}

function describir(e: Estado, t: Territorio) {
  const partes = [`${TERRENOS[t.terreno].nombre}, número ${t.numero}`]
  partes.push(t.duenio === null ? 'neutral' : `de ${e.jugadores[t.duenio].nombre}`)
  if (t.unidades.length) {
    const c = t.unidades.filter((u) => u.congelada).length
    partes.push(`${t.unidades.length} unidades${c ? ` (${c} congeladas)` : ''}`)
  }
  if (t.edificio) partes.push(EDIFICIOS[t.edificio].nombre)
  if (t.helada) partes.push('helado: no produce')
  if (e.ventisca === t.id) partes.push('la Ventisca está aquí: no produce')
  if (t.terreno === 'santuario_invierno') partes.push('vale 3 de prestigio')
  const p = t.duenio !== null ? proteccion(e, t) : null
  if (p) partes.push(p)
  if (t.prioridadDe !== null) partes.push(`prioridad del explorador: ${e.jugadores[t.prioridadDe].nombre}`)
  return partes.join(' · ')
}

function Loseta(props: { t: Territorio; x: number; y: number; objetivo: boolean; atenuada: boolean; seleccionada: boolean; onEncima: (id: string | null) => void }) {
  const { t, x, y, objetivo, atenuada, seleccionada, onEncima } = props
  const e = useTienda((s) => s.estado)!
  const clic = useClicTerritorio()
  const jug = t.duenio !== null ? e.jugadores[t.duenio] : null
  const proteg = t.duenio !== null ? proteccion(e, t) : null
  const ultimoBastion = proteg === 'Es el último bastión de su dueño'
  const fondo = t.inicial && t.terreno === 'aldea_magica' && jug ? img.aldea(jug.color) : img.loseta(t.terreno)
  const descripcion = describir(e, t)
  const brilla = useBrilla(`t:${t.id}`)

  return (
    <div
      className="absolute transition-opacity duration-300"
      style={{ left: x - S / 2, top: y - S * CENTRO_Y, width: S, height: S, opacity: atenuada && !brilla ? 0.55 : 1 }}
    >
      <img
        src={fondo}
        alt=""
        draggable={false}
        className={`pointer-events-none absolute inset-0 h-full w-full select-none ${brilla ? 'brilla-loseta' : objetivo ? 'objetivo' : ''}`}
        style={seleccionada ? { filter: 'drop-shadow(0 0 10px #ffd479) brightness(1.15)' } : undefined}
      />

      {jug && (
        <img src={img.bandera(jug.color)} alt="" className="pointer-events-none absolute" style={{ left: S * 0.1, top: S * 0.14, width: S * 0.2 }} />
      )}
      {t.edificio && (
        <img
          src={img.edificio(t.edificio)}
          alt=""
          className="pointer-events-none absolute drop-shadow-[0_2px_3px_rgba(0,0,0,0.7)]"
          style={{ right: S * 0.1, top: S * 0.17, width: S * 0.24 }}
        />
      )}

      {jug && t.unidades.length > 0 && (
        <div className="pointer-events-none absolute flex justify-center" style={{ left: 0, right: 0, top: S * 0.36 }}>
          {t.unidades.map((u) => (
            <img
              key={u.id}
              src={img.caballero(jug.color, u.congelada)}
              alt=""
              className="drop-shadow-[0_3px_3px_rgba(0,0,0,0.8)]"
              style={{ width: S * 0.16, marginInline: -S * 0.01, opacity: u.comprometida ? 0.7 : 1 }}
            />
          ))}
        </div>
      )}

      {t.helada && (
        <div className="escarcha pointer-events-none absolute inset-0" style={{ clipPath: HEX_CLIP }}>
          <span className="etiqueta-hielo absolute left-1/2 -translate-x-1/2" style={{ top: S * 0.2 }}>
            helado
          </span>
        </div>
      )}

      <img src={img.ficha(t.numero)} alt="" className="pointer-events-none absolute" style={{ left: S * 0.4, top: S * 0.66, width: S * 0.2 }} />

      {e.ventisca === t.id && (
        <span
          className="ficha-ventisca pointer-events-none absolute"
          title="Ventisca"
          style={{ left: S * 0.64, top: S * 0.64, width: S * 0.2, height: S * 0.2, fontSize: S * 0.16 }}
        />
      )}

      <div className="pointer-events-none absolute flex gap-0.5" style={{ left: S * 0.12, top: S * 0.6 }}>
        {t.atacadoEnRonda === e.ronda && <img src={img.marcador('territorio_atacado')} alt="" style={{ width: S * 0.15 }} />}
        {t.prioridadDe !== null && <img src={img.marcador('prioridad_explorador')} alt="" style={{ width: S * 0.15 }} />}
        {ultimoBastion && <img src={img.marcador('ultimo_bastion')} alt="" style={{ width: S * 0.15 }} />}
      </div>
      {proteg && !ultimoBastion && t.atacadoEnRonda !== e.ronda && (
        <div
          className="pointer-events-none absolute rounded-full border border-hielo-200/70 bg-pizarra-900/80 px-1.5 text-[10px] leading-4 text-hielo-100"
          style={{ right: S * 0.1, top: S * 0.62 }}
        >
          protegido
        </div>
      )}

      {e.fase === 'produccion' && t.duenio === HUMANO && !e.jugadores[HUMANO].fuegoUsado && (
        <div className="pointer-events-none absolute flex justify-center" style={{ left: 0, right: 0, top: S * 0.24 }}>
          <span className="flex items-center rounded-full border border-oro bg-pizarra-950/90 px-1.5 text-sm font-bold text-oro">
            {bloqueo(e, t) ? (t.helada ? 'helado' : 'Ventisca') : '+'}
            {RECURSOS.filter((k) => produccionDe(e, t)[k] > 0).map((k) => (
              <span key={k} className="flex items-center">
                {produccionDe(e, t)[k]}
                <img src={img.recurso(k)} alt={k} className="h-5 w-5" />
              </span>
            ))}
          </span>
        </div>
      )}

      <button
        type="button"
        aria-label={objetivo ? `${descripcion} · se puede elegir` : descripcion}
        onPointerEnter={(ev) => ev.pointerType === 'mouse' && onEncima(t.id)}
        onPointerLeave={(ev) => ev.pointerType === 'mouse' && onEncima(null)}
        // Tocar una loseta que no es objetivo muestra su ficha (en el móvil no hay «pasar el ratón»).
        onClick={() => (objetivo ? clic(t) : onEncima(t.id))}
        className={`absolute inset-0 ${objetivo ? 'cursor-pointer' : 'cursor-help'}`}
        style={{ clipPath: HEX_CLIP }}
      />
    </div>
  )
}

function Hueco({ h, x, y }: { h: Hex; x: number; y: number }) {
  const enviar = useTienda((s) => s.enviar)
  const e = useTienda((s) => s.estado)!
  const brilla = useBrilla(`hex:${claveHex(h)}`)
  return (
    <button
      type="button"
      aria-label="Explorar aquí"
      title={e.variantes.hallazgos && e.reservaExploracion.length ? 'Explorar aquí: puede esconder un hallazgo' : 'Explorar aquí'}
      onClick={() => enviar({ tipo: 'explorar', hex: h })}
      className={`absolute transition-opacity hover:opacity-100 ${brilla ? 'brilla-loseta opacity-100' : 'objetivo opacity-60'}`}
      style={{ left: x - S / 2, top: y - S * CENTRO_Y, width: S, height: S, clipPath: HEX_CLIP }}
    >
      <img src={img.reversoLoseta()} alt="" draggable={false} className="h-full w-full" />
      <span className="titulo-panel absolute inset-0 flex items-center justify-center text-4xl text-white drop-shadow-[0_2px_4px_black]">?</span>
    </button>
  )
}

