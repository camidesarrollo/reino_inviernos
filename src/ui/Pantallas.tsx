import { useState } from 'react'
import { clasificacion, CONTRATOS } from '../motor'
import { COLOR_CSS, img } from './arte'
import { HUMANO, useTienda } from './tienda'

export function PantallaInicio() {
  const nueva = useTienda((s) => s.nueva)
  const [nombre, setNombre] = useState('')
  return (
    <main className="relative flex h-full items-center justify-center overflow-hidden">
      <img src={img.pantalla('lobby')} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-b from-pizarra-950/30 via-pizarra-950/20 to-pizarra-950/85" />
      <section className="panel aparecer relative w-[min(92vw,480px)] p-6 text-center">
        <img src={img.portada()} alt="El Reino de los Inviernos" className="mx-auto mb-4 w-64 rounded-lg shadow-2xl" />
        <h1 className="titulo-panel text-2xl text-hielo-50">El Reino de los Inviernos</h1>
        <p className="mt-1 text-sm text-hielo-200">Demo · 2 jugadores contra el ordenador · 6 rondas</p>
        <form
          className="mt-5 flex flex-col gap-3"
          onSubmit={(ev) => {
            ev.preventDefault()
            nueva(nombre)
          }}
        >
          <label className="text-left text-sm">
            <span className="text-hielo-200">Nombre de tu reino</span>
            <input
              value={nombre}
              onChange={(ev) => setNombre(ev.target.value)}
              placeholder="Tú"
              maxLength={24}
              className="mt-1 w-full rounded-lg border border-hielo-300/40 bg-pizarra-950/70 px-3 py-2 text-hielo-50 outline-none focus:border-oro"
            />
          </label>
          <button type="submit" className="boton boton-oro py-2.5 text-lg">
            Nueva partida
          </button>
        </form>
        <p className="mt-4 text-xs text-hielo-200/80">
          Juegas con el azul. El rival rojo lo controla el ordenador. Gana quien tenga más prestigio al terminar la ronda 6.
        </p>
      </section>
    </main>
  )
}

export function PantallaFinal() {
  const { estado, nueva, salir } = useTienda()
  const e = estado!
  const { filas, ganadores } = clasificacion(e)
  const ganaste = ganadores.includes(HUMANO)
  const titulo = ganadores.length > 1 ? 'Victoria compartida' : ganaste ? '¡Victoria!' : 'Derrota'
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center">
      <img src={img.pantalla('victoria')} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-pizarra-950/55" />
      <section className="panel aparecer relative w-[min(94vw,640px)] p-6">
        <h2 className="titulo-panel text-center text-3xl text-oro">{titulo}</h2>
        <p className="mb-4 text-center text-sm text-hielo-200">Fin de la ronda {e.ronda}. Puntos de prestigio por fuente (§19).</p>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-hielo-200">
              <th className="py-1">Reino</th>
              <th className="text-right">Territorios</th>
              <th className="text-right">Edificios</th>
              <th className="text-right">Contratos</th>
              <th className="text-right">Reliquias</th>
              <th className="text-right">Prestigio</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.jugador} className="border-t border-hielo-300/20">
                <td className="py-2 font-semibold" style={{ color: COLOR_CSS[e.jugadores[f.jugador].color] }}>
                  {ganadores.includes(f.jugador) ? '👑 ' : ''}
                  {f.nombre}
                </td>
                <td className="text-right">{f.territorios}</td>
                <td className="text-right">{f.edificios}</td>
                <td className="text-right" title={e.jugadores[f.jugador].completados.map((c) => CONTRATOS[c].nombre).join(', ')}>
                  {f.contratos} <span className="text-xs text-hielo-200">({f.nContratos})</span>
                </td>
                <td className="text-right">{f.reliquias}</td>
                <td className="titulo-panel text-right text-xl text-oro">{f.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-hielo-200">Desempates: más contratos, más Santuarios, más territorios y más edificios.</p>
        <div className="mt-5 flex justify-center gap-3">
          <button type="button" className="boton" onClick={salir}>
            Menú
          </button>
          <button type="button" className="boton boton-oro" onClick={() => nueva(e.jugadores[HUMANO].nombre)}>
            Jugar otra vez
          </button>
        </div>
      </section>
    </div>
  )
}
