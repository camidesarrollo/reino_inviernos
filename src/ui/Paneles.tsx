import { useEffect, useRef } from 'react'
import {
  activasDesplegadas,
  capacidad,
  congeladasDesplegadas,
  CONTRATOS,
  EVENTOS,
  PARAMETROS,
  VENTISCA,
  faltaEntregar,
  formatearRecursos,
  limiteIntercambios,
  prestigio,
  RECURSOS,
  reserva,
  territoriosDe,
  total,
  validar,
  type ContratoActivo,
  type ContratoId,
  type Estado,
} from '../motor'
import { COLOR_CSS, img } from './arte'
import { brillo, clavesConsejo, useBrilla, useConsejo } from './resaltado'
import { HUMANO, useTienda } from './tienda'

const USOS: Record<string, string> = {
  madera: 'expandir, construir y reclutar',
  cristales: 'edificios avanzados y contratos',
  alimentos: 'explorar, reclutar, mantenimiento y reactivación',
  monedas: 'reclutar y contratos',
}

export function PanelJugador({ j }: { j: number }) {
  const e = useTienda((s) => s.estado)!
  const jug = e.jugadores[j]
  const p = prestigio(e, j)
  const cap = capacidad(e, j)
  const tot = total(jug.recursos)
  const esHumano = j === HUMANO
  const enTurno = e.turno?.jugador === j

  return (
    <section className={`panel p-3 ${enTurno ? 'ring-2 ring-oro/70' : ''}`} aria-label={`Reino de ${jug.nombre}`}>
      <header className="mb-2 flex items-center gap-2">
        <img src={img.escudo(jug.color)} alt="" className="h-10 w-10 object-contain" />
        <div className="min-w-0 flex-1">
          <div className="titulo-panel truncate text-sm" style={{ color: COLOR_CSS[jug.color] }}>
            {jug.nombre}
          </div>
          <div className="text-xs text-hielo-200">
            {esHumano ? 'Tu reino' : 'Rival (ordenador)'}
            {jug.reliquias > 0 && <span className="ml-1 text-oro">· {jug.reliquias} {jug.reliquias === 1 ? 'reliquia' : 'reliquias'}</span>}
          </div>
        </div>
        <div className="text-center" title={`Territorios ${p.territorios} · Edificios ${p.edificios} · Contratos ${p.contratos} · Reliquias ${p.reliquias}`}>
          <img src={img.marcador('prestigio')} alt="" className="mx-auto h-8 w-8 object-contain" />
          <div className="titulo-panel text-lg leading-none text-oro">{p.total}</div>
        </div>
      </header>

      <div className="grid grid-cols-4 gap-1.5">
        {RECURSOS.map((r) => (
          <div key={r} className="flex flex-col items-center rounded-md bg-pizarra-950/60 py-1" title={`${r}: ${USOS[r]}`}>
            <img src={img.recurso(r)} alt={r} className="h-8 w-8 object-contain" />
            <span className="text-base font-bold tabular-nums">{jug.recursos[r]}</span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex items-center gap-2 text-xs text-hielo-200" title="Capacidad del almacén: el exceso se descarta al cierre de la ronda">
        <span>Almacén</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-pizarra-950">
          <div className={`h-full rounded-full ${tot > cap ? 'bg-amber-400' : 'bg-hielo-300'}`} style={{ width: `${Math.min(100, (tot / cap) * 100)}%` }} />
        </div>
        <span className={`tabular-nums ${tot > cap ? 'font-bold text-amber-300' : ''}`}>
          {tot}/{cap}
        </span>
      </div>
      {tot > cap && <div className="text-[11px] text-amber-200">Te sobran {tot - cap}: gástalos o se descartarán al cierre de la ronda.</div>}

      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center text-xs">
        <Contador icono={img.caballero(jug.color)} valor={activasDesplegadas(e, j)} texto="Activas" />
        <Contador icono={img.caballero(jug.color, true)} valor={congeladasDesplegadas(e, j)} texto="Congeladas" />
        <Contador icono={img.caballero(jug.color)} valor={reserva(e, j)} texto="Reserva" apagado />
      </div>

      <div className="mt-2 flex justify-between text-xs text-hielo-200">
        <span>Territorios: {territoriosDe(e, j).length}</span>
        <span>
          Intercambios: {jug.intercambiosUsados}/{limiteIntercambios(e, j)}
        </span>
      </div>

      <div className="mt-2 space-y-1.5">
        <div className="titulo-panel text-xs">Contratos activos ({jug.contratos.length}/2)</div>
        {jug.contratos.length === 0 && <div className="text-xs text-hielo-200/70">Ninguno</div>}
        {jug.contratos.map((c) => (
          <ContratoEnCurso key={c.id} c={c} j={j} />
        ))}
        {jug.completados.length > 0 && (
          <div className="text-xs text-hielo-200">
            Completados: {jug.completados.map((c) => CONTRATOS[c].nombre).join(', ')}
          </div>
        )}
      </div>
    </section>
  )
}

function Contador({ icono, valor, texto, apagado }: { icono: string; valor: number; texto: string; apagado?: boolean }) {
  return (
    <div className="flex items-center justify-center gap-1 rounded-md bg-pizarra-950/60 py-1">
      <img src={icono} alt="" className={`h-7 object-contain ${apagado ? 'opacity-40 grayscale' : ''}`} />
      <div className="text-left leading-tight">
        <div className="text-sm font-bold tabular-nums">{valor}</div>
        <div className="text-[10px] text-hielo-200">{texto}</div>
      </div>
    </div>
  )
}

function ContratoEnCurso({ c, j }: { c: ContratoActivo; j: number }) {
  const { estado, enviar, abrir } = useTienda()
  const e = estado!
  const def = CONTRATOS[c.id]
  const miTurno = j === HUMANO && e.turno?.jugador === HUMANO
  const falta = def.tipo === 'entrega' ? faltaEntregar(c.id, c.entregado) : null
  const brillaEntregar = useBrilla(`entregar:${c.id}`)
  return (
    <div className="flex gap-2 rounded-md bg-pizarra-950/60 p-1.5">
      <button type="button" onClick={() => abrir({ tipo: 'carta', src: img.contrato(c.id), titulo: def.nombre })} className="shrink-0">
        <img src={img.contrato(c.id)} alt={def.nombre} className="h-16 rounded" />
      </button>
      <div className="min-w-0 flex-1 text-xs">
        <div className="font-semibold">
          {def.nombre} <span className="text-oro">+{def.prestigio}</span>
        </div>
        <div className="text-hielo-200">{def.requisito}</div>
        {falta && (
          <div className="text-hielo-200">
            Falta: {formatearRecursos(falta)} · entregas {c.entregas}/2
          </div>
        )}
        {miTurno && (
          <div className="mt-1 flex gap-1">
            {def.tipo === 'entrega' && (
              <button type="button" className={`boton px-2 py-0.5 text-xs ${brillo(brillaEntregar)}`} onClick={() => abrir({ tipo: 'entregar', contrato: c.id })}>
                Entregar
              </button>
            )}
            <button
              type="button"
              className="boton px-2 py-0.5 text-xs"
              disabled={!validar(e, HUMANO, { tipo: 'descartar_contrato', contrato: c.id }).ok}
              title={validar(e, HUMANO, { tipo: 'descartar_contrato', contrato: c.id }).ok ? 'Cuesta 1 acción' : 'No se puede en el turno en que lo aceptaste'}
              onClick={() => enviar({ tipo: 'descartar_contrato', contrato: c.id })}
            >
              Descartar
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export function MercadoContratos() {
  const { estado, enviar, abrir } = useTienda()
  const e = estado!
  const consejo = useConsejo()
  const brilla = (c: ContratoId) => consejo !== null && clavesConsejo(consejo).includes(`aceptar:${c}`)
  return (
    <section className="panel p-3" aria-label="Mercado de contratos">
      <div className="titulo-panel mb-2 flex justify-between text-xs">
        <span>Mercado de contratos</span>
        <span className="text-hielo-200 normal-case">mazo: {e.mazoContratos.length}</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {e.mercadoContratos.map((c) => {
          const v = validar(e, HUMANO, { tipo: 'aceptar_contrato', contrato: c })
          return (
            <div key={c} className="flex h-full flex-col items-center gap-1">
              <button type="button" onClick={() => abrir({ tipo: 'carta', src: img.contrato(c), titulo: CONTRATOS[c].nombre })} title={`${CONTRATOS[c].nombre}: ${CONTRATOS[c].requisito} (+${CONTRATOS[c].prestigio})`}>
                <img src={img.contrato(c)} alt={CONTRATOS[c].nombre} className="w-full rounded shadow-lg transition hover:scale-105" />
              </button>
              <span className="text-center text-[10px] leading-tight text-hielo-100">
                {CONTRATOS[c].requisito} <b className="text-oro">+{CONTRATOS[c].prestigio}</b>
              </span>
              {e.turno?.jugador === HUMANO && (
                <button type="button" className={`boton mt-auto w-full px-1 py-0.5 text-[11px] ${brillo(brilla(c))}`} disabled={!v.ok} title={v.ok ? 'Gratis, 1 por turno' : v.motivo} onClick={() => enviar({ tipo: 'aceptar_contrato', contrato: c })}>
                  Aceptar
                </button>
              )}
            </div>
          )
        })}
        {e.mercadoContratos.length === 0 && <div className="col-span-3 text-xs text-hielo-200">No quedan contratos.</div>}
      </div>
    </section>
  )
}

export function CartasRonda() {
  const { estado, abrir } = useTienda()
  const e = estado!
  return (
    <section className="panel p-3" aria-label="Cartas de la ronda">
      <div className="grid grid-cols-[1fr_3fr] gap-3">
        <div>
          <div className="titulo-panel mb-1 text-xs">Evento</div>
          {e.eventoActual ? (
            <button type="button" onClick={() => abrir({ tipo: 'carta', src: img.evento(e.eventoActual!), titulo: EVENTOS[e.eventoActual!].nombre })} title={`${EVENTOS[e.eventoActual].nombre}: ${EVENTOS[e.eventoActual].efecto}`}>
              <img src={img.evento(e.eventoActual)} alt={EVENTOS[e.eventoActual].nombre} className="w-full rounded shadow-lg transition hover:scale-105" />
            </button>
          ) : (
            <img src={img.reversoEvento()} alt="" className="w-full rounded opacity-60" />
          )}
        </div>
        <div>
          <div className="titulo-panel mb-1 text-xs">{e.variantes.revelarPorTurno ? 'Producción del turno' : 'Producción'}</div>
          <div className="grid grid-cols-3 gap-1.5">
            {Array.from({ length: e.variantes.revelarPorTurno ? PARAMETROS.cartasProduccionPorTurno : PARAMETROS.cartasProduccionPorRonda }, (_, k) => {
              const n = e.cartasProduccion[k]
              return n === VENTISCA ? (
                <div key={k} className="carta-ventisca" title="Ventisca: quien la revela la mueve a otro territorio. Allí no se produce, su dueño le da 1 recurso y se congela 1 unidad.">
                  <span className="text-[10px] tracking-widest">7</span>
                  <span className="ficha-ventisca h-7 w-7 text-lg" />
                  <span className="text-[9px] tracking-wider uppercase">Ventisca</span>
                </div>
              ) : n ? (
                <button key={k} type="button" onClick={() => abrir({ tipo: 'carta', src: img.produccion(n), titulo: `Producción ${n}` })}>
                  <img src={img.produccion(n)} alt={`Carta ${n}`} className="w-full rounded shadow-lg transition hover:scale-105" />
                </button>
              ) : (
                <img key={k} src={img.reversoProduccion()} alt="" className="w-full rounded opacity-60" />
              )
            })}
          </div>
        </div>
      </div>
      {e.eventoActual && <p className="mt-2 text-xs text-hielo-200">{EVENTOS[e.eventoActual].efecto}</p>}
    </section>
  )
}

export function Registro() {
  const e = useTienda((s) => s.estado)!
  const fin = useRef<HTMLDivElement>(null)
  useEffect(() => {
    fin.current?.scrollIntoView({ block: 'end' })
  }, [e.registro.length])
  return (
    <section className="panel flex min-h-[140px] flex-1 flex-col p-3" aria-label="Registro de la partida">
      <div className="titulo-panel mb-1 text-xs">Crónica</div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1 text-xs leading-snug" aria-live="polite">
        {e.registro.slice(-80).map((r, k) => (
          <LineaRegistro key={e.registro.length - 80 + k} e={e} r={r} />
        ))}
        <div ref={fin} />
      </div>
    </section>
  )
}

function LineaRegistro({ e, r }: { e: Estado; r: Estado['registro'][number] }) {
  const separador = r.texto.startsWith('—')
  if (separador) return <div className="titulo-panel pt-1.5 text-[11px] text-oro">{r.texto.replace('— ', '')}</div>
  if (r.jugador === null) return <div className="text-hielo-200">{r.texto}</div>
  const jug = e.jugadores[r.jugador]
  const empiezaConNombre = r.texto.startsWith('Turno de')
  return (
    <div className={empiezaConNombre ? 'pt-0.5 font-semibold' : ''}>
      {!empiezaConNombre && <span style={{ color: COLOR_CSS[jug.color] }}>{jug.nombre}: </span>}
      <span className={empiezaConNombre ? '' : 'text-hielo-100'} style={empiezaConNombre ? { color: COLOR_CSS[jug.color] } : undefined}>
        {r.texto}
      </span>
    </div>
  )
}
