import { useState } from 'react'
import { capacidad, prestigio, RECURSOS, total } from '../motor'
import { COLOR_CSS, img } from './arte'
import { AvisoDestacado } from './AvisoDestacado'
import { TiradaDados } from './TiradaDados'
import { BarraSuperior, Guia, Mando } from './Mando'
import { Mapa } from './Mapa'
import { Modales } from './Modales'
import { useApaisado, useEsMovil } from './movil'
import { CartasRonda, MercadoContratos, PanelJugador, Registro } from './Paneles'
import { PantallaFinal } from './Pantallas'
import { UltimoTurnoRival } from './rival'
import { brillo, clavesConsejo, useConsejo } from './resaltado'
import { HUMANO, useTienda } from './tienda'

export function Juego() {
  const fin = useTienda((s) => s.estado?.fase === 'fin')
  const setModo = useTienda((s) => s.setModo)
  const movil = useEsMovil()
  return (
    <div className="relative h-full overflow-hidden">
      <img src={img.pantalla('sala_espera')} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35 blur-[2px]" />
      <div className="absolute inset-0 bg-gradient-to-b from-pizarra-950/40 to-pizarra-950/80" />
      {movil ? (
        <JuegoMovil />
      ) : (
        <div className="relative grid h-full grid-cols-[300px_1fr_320px] grid-rows-[auto_1fr_auto] gap-3 p-3">
          <div className="col-span-3">
            <BarraSuperior />
          </div>
          <aside className="row-span-2 flex min-h-0 flex-col gap-3">
            <PanelJugador j={HUMANO} />
            <Registro />
          </aside>
          <main className="flex min-h-0 flex-col gap-2" onContextMenu={(ev) => (ev.preventDefault(), setModo(null))}>
            <Guia />
            <div className="relative min-h-0 flex-1">
              <Mapa />
              <AvisoDestacado />
              <TiradaDados />
            </div>
          </main>
          <aside className="row-span-2 flex min-h-0 flex-col gap-3 overflow-y-auto">
            <PanelJugador j={1 - HUMANO} />
            <UltimoTurnoRival />
            <CartasRonda />
            <MercadoContratos />
          </aside>
          <div>
            <Mando />
          </div>
        </div>
      )}
      <Modales />
      {fin && <PantallaFinal />}
    </div>
  )
}

type Hoja = 'reino' | 'rival' | 'cartas' | 'cronica'

/** Móvil y tableta en vertical: el mapa ocupa el centro y los paneles se abren en una hoja desde abajo. */
function JuegoMovil() {
  const [hoja, setHoja] = useState<Hoja | null>(null)
  const apaisado = useApaisado()
  const pestanias = <Pestanias abierta={hoja} onAbrir={(h) => setHoja(hoja === h ? null : h)} />
  const mapa = (
    <main className="relative min-h-0 flex-1">
      <Mapa />
      <AvisoDestacado />
      <TiradaDados />
    </main>
  )
  const margen = 'pt-[max(0.375rem,env(safe-area-inset-top))] pb-[max(0.375rem,env(safe-area-inset-bottom))]'
  return (
    <>
      {apaisado ? (
        // Horizontal: el mapa a la izquierda con todo el alto; a la derecha, controles con desplazamiento.
        <div className={`relative flex h-full gap-1.5 pr-[max(0.375rem,env(safe-area-inset-right))] pl-[max(0.375rem,env(safe-area-inset-left))] ${margen}`}>
          <div className="flex min-w-0 flex-1 flex-col">{mapa}</div>
          <div className="flex w-[min(52%,440px)] shrink-0 flex-col gap-1.5 overflow-y-auto">
            <BarraSuperior />
            {pestanias}
            <Guia />
            <Mando />
          </div>
        </div>
      ) : (
        <div className={`relative flex h-full flex-col gap-1.5 px-1.5 ${margen}`}>
          <BarraSuperior />
          {pestanias}
          <Guia />
          {mapa}
          <Mando />
        </div>
      )}
      {hoja && <HojaMovil hoja={hoja} onCerrar={() => setHoja(null)} />}
    </>
  )
}

const TITULOS: Record<Hoja, string> = { reino: 'Tu reino', rival: 'Rival', cartas: 'Cartas y contratos', cronica: 'Crónica' }

/** Tira con tus recursos y el prestigio de cada uno; cada parte abre su panel. */
function Pestanias({ abierta, onAbrir }: { abierta: Hoja | null; onAbrir: (h: Hoja) => void }) {
  const e = useTienda((s) => s.estado)!
  const consejo = useConsejo()
  const claves = consejo ? clavesConsejo(consejo) : []
  const yo = e.jugadores[HUMANO]
  const rival = e.jugadores[1 - HUMANO]
  const tot = total(yo.recursos)
  const cap = capacidad(e, HUMANO)
  const turnoRival = e.turno?.jugador === 1 - HUMANO
  const clase = (h: Hoja, extra = '') =>
    `flex items-center gap-1 rounded-lg border px-1.5 py-1 text-xs ${abierta === h ? 'border-oro bg-oro/20' : 'border-hielo-300/25 bg-pizarra-950/70'} ${extra}`
  return (
    <nav className="flex items-stretch gap-1" aria-label="Paneles">
      <button
        type="button"
        className={clase('reino', `min-w-0 flex-1 justify-between ${brillo(claves.some((c) => c.startsWith('entregar:')))}`)}
        onClick={() => onAbrir('reino')}
        aria-label={`Tu reino: ${RECURSOS.map((r) => `${yo.recursos[r]} ${r}`).join(', ')}`}
      >
        {RECURSOS.map((r) => (
          <span key={r} className="flex items-center">
            <img src={img.recurso(r)} alt="" className="h-5 w-5" />
            <b className="tabular-nums">{yo.recursos[r]}</b>
          </span>
        ))}
        <span className={`tabular-nums ${tot > cap ? 'font-bold text-amber-300' : 'text-hielo-200'}`}>
          {tot}/{cap}
        </span>
        <b className="text-oro" style={{ color: COLOR_CSS[yo.color] }}>
          ★{prestigio(e, HUMANO).total}
        </b>
      </button>
      <button type="button" className={clase('rival', turnoRival ? 'ring-1 ring-oro/70' : '')} onClick={() => onAbrir('rival')} aria-label="Panel del rival">
        <img src={img.escudo(rival.color)} alt="" className="h-5 w-5 object-contain" />
        <b style={{ color: COLOR_CSS[rival.color] }}>★{prestigio(e, 1 - HUMANO).total}</b>
      </button>
      <button type="button" className={clase('cartas', brillo(claves.some((c) => c.startsWith('aceptar:'))))} onClick={() => onAbrir('cartas')} aria-label="Cartas y contratos">
        <img src={img.contrato(e.mercadoContratos[0] ?? 'reserva_alimentos')} alt="" className="h-5 rounded-sm" />
      </button>
      <button type="button" className={clase('cronica')} onClick={() => onAbrir('cronica')} aria-label="Crónica">
        📜
      </button>
    </nav>
  )
}

function HojaMovil({ hoja, onCerrar }: { hoja: Hoja; onCerrar: () => void }) {
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end bg-black/50" onClick={onCerrar}>
      <section
        role="dialog"
        aria-label={TITULOS[hoja]}
        className="hoja-movil flex max-h-[80dvh] flex-col rounded-t-2xl border-t border-hielo-300/30 bg-pizarra-900 pb-[env(safe-area-inset-bottom)] shadow-2xl"
        onClick={(ev) => ev.stopPropagation()}
      >
        <header className="flex items-center justify-between px-3 pt-2 pb-1">
          <span className="titulo-panel text-sm text-oro">{TITULOS[hoja]}</span>
          <button type="button" className="boton px-3 py-1 text-sm" onClick={onCerrar}>
            Cerrar
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
          {hoja === 'reino' && <PanelJugador j={HUMANO} />}
          {hoja === 'rival' && (
            <>
              <PanelJugador j={1 - HUMANO} />
              <UltimoTurnoRival />
            </>
          )}
          {hoja === 'cartas' && (
            <>
              <CartasRonda />
              <MercadoContratos />
            </>
          )}
          {hoja === 'cronica' && (
            <div className="flex h-[60dvh] flex-col">
              <Registro />
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
