import { img } from './arte'
import { AvisoDestacado } from './AvisoDestacado'
import { TiradaDados } from './TiradaDados'
import { BarraSuperior, Guia, Mando } from './Mando'
import { Mapa } from './Mapa'
import { Modales } from './Modales'
import { CartasRonda, MercadoContratos, PanelJugador, Registro } from './Paneles'
import { PantallaFinal } from './Pantallas'
import { HUMANO, useTienda } from './tienda'

export function Juego() {
  const fin = useTienda((s) => s.estado?.fase === 'fin')
  const setModo = useTienda((s) => s.setModo)
  return (
    <div className="relative h-full overflow-hidden">
      <img src={img.pantalla('sala_espera')} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35 blur-[2px]" />
      <div className="absolute inset-0 bg-gradient-to-b from-pizarra-950/40 to-pizarra-950/80" />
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
          <CartasRonda />
          <MercadoContratos />
        </aside>
        <div>
          <Mando />
        </div>
      </div>
      <Modales />
      {fin && <PantallaFinal />}
    </div>
  )
}
