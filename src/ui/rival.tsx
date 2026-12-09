// Qué está haciendo el rival: sus pasos del turno (de la crónica etiquetada por el motor),
// resaltados en el mapa y listados en los paneles.
import { PARAMETROS } from '../motor'
import { COLOR_CSS, img } from './arte'
import { pasosDelTurno, RIVAL, useResalteRival, useSenalado, VISIBLES, type Accion } from './pasosRival'
import { useTienda } from './tienda'

function Icono({ accion, grande }: { accion: Accion; grande?: boolean }) {
  const v = VISIBLES[accion]!
  const tam = grande ? 'h-11 w-11' : 'h-7 w-7'
  if (v.icono) return <img src={img.accion(v.icono)} alt="" className={`${tam} shrink-0 object-contain`} />
  return <span className={`${v.css} ${tam} shrink-0 text-base`} style={{ display: 'inline-flex' }} />
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Barra inferior durante el turno del rival: lo que acaba de hacer, en grande, y el contador de acciones. */
export function TurnoRival() {
  const e = useTienda((s) => s.estado)!
  const rival = e.jugadores[RIVAL]
  const { pasos } = pasosDelTurno(e, RIVAL)
  const ultimo = pasos.at(-1)
  const usadas = e.turno?.accionesUsadas ?? 0
  return (
    <div className="flex items-center gap-3 max-lg:gap-2" aria-live="polite">
      {ultimo ? <Icono accion={ultimo.accion} grande /> : <img src={img.escudo(rival.color)} alt="" className="h-11 w-11 object-contain" />}
      <div className="min-w-0 flex-1">
        <div className="titulo-panel text-sm max-lg:text-xs">
          Turno de <span style={{ color: COLOR_CSS[rival.color] }}>{rival.nombre}</span>
          <span className="ml-2 text-xs text-hielo-200 normal-case">
            {usadas}/{PARAMETROS.acciones} acciones
          </span>
        </div>
        <div key={ultimo?.indice} className="paso-rival truncate text-sm text-hielo-50 max-lg:text-xs">
          {ultimo ? (
            <>
              <b>{capital(ultimo.texto)}</b>
            </>
          ) : (
            'Está pensando su primera jugada…'
          )}
        </div>
      </div>
      <div className="flex gap-1 max-lg:hidden" aria-label="Acciones del rival este turno">
        {pasos.map((p) => (
          <span key={p.indice} title={capital(p.texto)} className={p === ultimo ? '' : 'opacity-50'}>
            <Icono accion={p.accion} />
          </span>
        ))}
      </div>
    </div>
  )
}

/** Panel con los pasos del turno del rival (en curso o el último); al pasar el ratón se señalan en el mapa. */
export function UltimoTurnoRival() {
  const e = useTienda((s) => s.estado)!
  const senalar = useSenalado((s) => s.set)
  const rival = e.jugadores[RIVAL]
  const { pasos, ronda } = pasosDelTurno(e, RIVAL)
  const enTurno = e.fase === 'turnos' && e.turno?.jugador === RIVAL
  if (ronda === null) return null
  return (
    <section className={`panel p-3 ${enTurno ? 'ring-2 ring-oro/60' : ''}`} aria-label="Turno del rival">
      <div className="titulo-panel mb-1 text-xs">
        {enTurno ? 'Su turno, ahora' : `Su último turno (ronda ${ronda})`}
      </div>
      {pasos.length === 0 && <div className="text-xs text-hielo-200">{enTurno ? 'Pensando…' : `${rival.nombre} no hizo ninguna acción.`}</div>}
      <ol className="space-y-1">
        {pasos.map((p, k) => (
          <li
            key={p.indice}
            className={`paso-rival flex cursor-default items-start gap-2 rounded-md px-1 py-0.5 text-xs hover:bg-hielo-300/10 ${enTurno && k === pasos.length - 1 ? 'bg-oro/15' : ''}`}
            onMouseEnter={() => senalar(p.territorios)}
            onMouseLeave={() => senalar([])}
          >
            <Icono accion={p.accion} />
            <span>
              <span className="text-hielo-100">{capital(p.texto)}</span>
            </span>
          </li>
        ))}
      </ol>
      {pasos.some((p) => p.territorios.length) && <p className="mt-1 text-[10px] text-hielo-200/70">Pasa el ratón por una acción para verla en el mapa.</p>}
    </section>
  )
}

/** Contorno de la silueta de la loseta (mismos puntos que el recorte HEX_CLIP del mapa). */
const SILUETA = '50,11.9 90.8,32.2 90.8,72.7 50,91.6 9,72.7 9,32.2'

/** Contorno sobre una loseta afectada por el rival, con la etiqueta de la acción. Va en una capa sobre el mapa. */
export function AnilloRival({ id, left, top, ancho }: { id: string; left: number; top: number; ancho: number }) {
  const r = useResalteRival(id)
  const color = useTienda((s) => COLOR_CSS[s.estado!.jugadores[RIVAL].color])
  if (!r) return null
  return (
    <div className="pointer-events-none absolute" style={{ left, top, width: ancho, height: ancho }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <polygon
          points={SILUETA}
          className={r.actual ? 'anillo-rival' : 'anillo-rival-tenue'}
          style={{ ['--color-rival' as string]: color }}
          fill={color}
          stroke={color}
          strokeLinejoin="round"
        />
      </svg>
      {r.principal && r.verbo && (
        <span className="etiqueta-rival absolute left-1/2 -translate-x-1/2 whitespace-nowrap" style={{ top: ancho * 0.44, background: color }}>
          {r.verbo}
        </span>
      )}
    </div>
  )
}
