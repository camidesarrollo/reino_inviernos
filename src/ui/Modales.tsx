import { useEffect, useState } from 'react'
import {
  probabilidadVictoria,
  activas,
  activasDesplegadas,
  adyacentes,
  buscar,
  CONTRATOS,
  costeEdificio,
  EDIFICIOS,
  faltaEntregar,
  propuestaMantenimiento,
  territoriosDe,
  formatearRecursos,
  fuerzaAtaque,
  fuerzaDefensa,
  RECURSOS,
  TERRENOS,
  validar,
  vacio,
  type ContratoId,
  type DecisionMantenimiento,
  type Edificio,
  type Recursos,
} from '../motor'
import { AYUDAS, img } from './arte'
import { falta } from './ayuda'
import { Stepper } from './Mando'
import { maxAtaque } from './objetivos'
import { HUMANO, useTienda } from './tienda'

export function Modales() {
  const { modal, cerrar } = useTienda()
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => ev.key === 'Escape' && cerrar()
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [cerrar])
  if (!modal) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={cerrar}>
      <div role="dialog" aria-modal="true" className="panel aparecer max-h-[90vh] max-w-[92vw] overflow-auto p-5" onClick={(ev) => ev.stopPropagation()}>
        {modal.tipo === 'construir' && <Construir territorio={modal.territorio} />}
        {modal.tipo === 'atacar' && <Atacar objetivo={modal.objetivo} />}
        {modal.tipo === 'mover' && <Mover desde={modal.desde} hacia={modal.hacia} />}
        {modal.tipo === 'abandonar' && <Abandonar territorio={modal.territorio} />}
        {modal.tipo === 'entregar' && <Entregar contrato={modal.contrato} />}
        {modal.tipo === 'carta' && (
          <figure className="flex flex-col items-center gap-2">
            <img src={modal.src} alt={modal.titulo} className="max-h-[75vh] rounded-lg" />
            <figcaption className="titulo-panel">{modal.titulo}</figcaption>
          </figure>
        )}
        {modal.tipo === 'ayudas' && <Ayudas />}
        {modal.tipo === 'introduccion' && <Introduccion />}
        {modal.tipo === 'mantenimiento' && <AjustarMantenimiento />}
      </div>
    </div>
  )
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <h2 className="titulo-panel mb-3 text-lg">{children}</h2>
}

function Pie({ children, texto = 'Cancelar' }: { children?: React.ReactNode; texto?: string }) {
  const cerrar = useTienda((s) => s.cerrar)
  return (
    <div className="mt-4 flex justify-end gap-2">
      <button type="button" className="boton" onClick={cerrar}>
        {texto}
      </button>
      {children}
    </div>
  )
}

function Construir({ territorio }: { territorio: string }) {
  const { estado, enviar } = useTienda()
  const e = estado!
  const t = buscar(e, territorio)!
  return (
    <div className="w-[560px] max-w-full">
      <Titulo>
        Construir en {TERRENOS[t.terreno].nombre} ({t.numero})
      </Titulo>
      <div className="grid grid-cols-3 gap-3">
        {(Object.keys(EDIFICIOS) as Edificio[]).map((ed) => {
          const v = validar(e, HUMANO, { tipo: 'construir', territorio, edificio: ed })
          return (
            <button
              key={ed}
              type="button"
              disabled={!v.ok}
              onClick={() => enviar({ tipo: 'construir', territorio, edificio: ed })}
              title={v.ok ? '' : v.motivo}
              className="flex flex-col items-center rounded-lg border border-hielo-300/30 bg-pizarra-950/60 p-2 transition enabled:hover:border-oro disabled:opacity-40"
            >
              <img src={img.edificioGrande(ed)} alt="" className="h-20 object-contain" />
              <span className="font-semibold">{EDIFICIOS[ed].nombre}</span>
              <span className="text-xs text-hielo-200">{EDIFICIOS[ed].efecto}</span>
              <span className="mt-1 text-xs text-oro">{formatearRecursos(costeEdificio(e, ed))}</span>
              {!v.ok && <span className="text-[11px] text-red-300">{falta(e.jugadores[HUMANO].recursos, costeEdificio(e, ed)) ? `Te falta ${falta(e.jugadores[HUMANO].recursos, costeEdificio(e, ed))}` : v.motivo}</span>}
            </button>
          )
        })}
      </div>
      <p className="mt-3 text-xs text-hielo-200">Cada edificio vale 1 de prestigio al final mientras esté en un territorio tuyo.</p>
      <Pie />
    </div>
  )
}

function Atacar({ objetivo }: { objetivo: string }) {
  const { estado, enviar } = useTienda()
  const e = estado!
  const obj = buscar(e, objetivo)!
  const origenes = adyacentes(e, obj).filter((t) => t.duenio === HUMANO && maxAtaque(t) > 0)
  const [reparto, setReparto] = useState<Record<string, number>>(() => {
    // Propuesta inicial: lo mínimo para ganar dejando un superviviente, si se puede.
    const r: Record<string, number> = {}
    // Con dados, todo lo disponible (más fuerza = más opciones); sin dados, lo justo para ganar.
    let falta = e.variantes.dados ? 3 : Math.max(2, fuerzaDefensa(obj) + 1 + (e.eventoActual === 'vientos_helados' ? 1 : 0))
    for (const o of origenes) {
      r[o.id] = Math.min(maxAtaque(o), falta)
      falta -= r[o.id]
    }
    return r
  })
  const n = Object.values(reparto).reduce((s, x) => s + x, 0)
  const fa = fuerzaAtaque(e, n)
  const fd = fuerzaDefensa(obj)
  const intencion = { tipo: 'atacar' as const, objetivo, origenes: Object.entries(reparto).map(([territorio, unidades]) => ({ territorio, unidades })) }
  const v = validar(e, HUMANO, intencion)
  let prevision = 'Elige al menos 1 unidad.'
  const pct = Math.round(probabilidadVictoria(fa, fd) * 100)
  if (n > 0 && e.variantes.dados) {
    prevision = `Ganas ${pct} de cada 100 veces. Si ganas: conquistas, entran tus ${Math.min(3, n)} y saqueas 1 recurso. Si pierdes: pierdes 1 unidad.`
  } else if (n > 0) {
    if (fa <= fd) prevision = `Ganaría el defensor (empate o menos). Perderías 1 unidad.`
    else if (n - 1 === 0) prevision = 'Ganarías, pero sin supervivientes no hay conquista: el defensor pierde 1 unidad.'
    else prevision = `¡Conquista! Entran ${Math.min(3, n - 1)} unidades; pierdes 1 y el defensor pierde 1.`
  }
  return (
    <div className="w-[520px] max-w-full">
      <Titulo>
        Atacar {TERRENOS[obj.terreno].nombre} ({obj.numero})
      </Titulo>
      <div className="mb-3 grid grid-cols-2 gap-3 text-center">
        <div className="rounded-lg bg-pizarra-950/60 p-2">
          <div className="text-xs text-hielo-200">Fuerza atacante</div>
          <div className="titulo-panel text-3xl">{fa}</div>
          <div className="text-xs text-hielo-200">
            {n} {n === 1 ? 'unidad' : 'unidades'}{e.eventoActual === 'vientos_helados' ? ' − 1 (Vientos helados)' : ''}
          </div>
        </div>
        <div className="rounded-lg bg-pizarra-950/60 p-2">
          <div className="text-xs text-hielo-200">Fuerza defensora</div>
          <div className="titulo-panel text-3xl">{fd}</div>
          <div className="text-xs text-hielo-200">
            {activas(obj).length} activas{obj.edificio === 'fortaleza' ? ' + 1 (Fortaleza)' : ''}
          </div>
        </div>
      </div>
      <div className="space-y-2">
        {origenes.map((o) => (
          <div key={o.id} className="flex items-center justify-between rounded-lg bg-pizarra-950/40 px-3 py-2">
            <span>
              Desde {TERRENOS[o.terreno].nombre} ({o.numero}) · {o.unidades.length} unidades
            </span>
            <span className="flex items-center gap-2">
              <button type="button" className="boton px-2 py-0" disabled={(reparto[o.id] ?? 0) === 0} onClick={() => setReparto({ ...reparto, [o.id]: (reparto[o.id] ?? 0) - 1 })}>
                −
              </button>
              <b className="w-4 text-center">{reparto[o.id] ?? 0}</b>
              <button type="button" className="boton px-2 py-0" disabled={(reparto[o.id] ?? 0) >= maxAtaque(o)} onClick={() => setReparto({ ...reparto, [o.id]: (reparto[o.id] ?? 0) + 1 })}>
                +
              </button>
            </span>
          </div>
        ))}
      </div>
      {e.variantes.dados && n > 0 && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-red-900/60" title={`${pct} % de victoria`}>
          <div className="h-full bg-emerald-400" style={{ width: `${pct}%` }} />
        </div>
      )}
      <p className={`mt-2 text-sm ${(e.variantes.dados ? pct >= 50 : n > 0 && fa > fd && n > 1) ? 'text-emerald-300' : 'text-amber-200'}`}>{prevision}</p>
      <p className="mt-1 text-xs text-hielo-200">
        Máximo 2 unidades por origen; cada origen conserva al menos 1.{' '}
        {e.variantes.dados ? 'Cada bando suma 1 dado (1–6) a su fuerza; el empate lo gana el defensor.' : 'El empate lo gana el defensor.'}
      </p>
      <Pie>
        <button type="button" className="boton boton-oro" disabled={!v.ok} title={v.ok ? '' : v.motivo} onClick={() => enviar(intencion)}>
          Atacar (1 acción)
        </button>
      </Pie>
    </div>
  )
}

function Mover({ desde, hacia }: { desde: string; hacia: string }) {
  const enviar = useTienda((s) => s.enviar)
  return (
    <div>
      <Titulo>Movimiento gratuito</Titulo>
      <p className="text-sm">¿Cuántas unidades mueves?</p>
      <Pie>
        {[1, 2].map((n) => (
          <button key={n} type="button" className="boton boton-oro" onClick={() => enviar({ tipo: 'mover', desde, hacia, unidades: n })}>
            {n} {n === 1 ? 'unidad' : 'unidades'}
          </button>
        ))}
      </Pie>
    </div>
  )
}

function Abandonar({ territorio }: { territorio: string }) {
  const { estado, enviar } = useTienda()
  const t = buscar(estado!, territorio)!
  return (
    <div className="w-[420px] max-w-full">
      <Titulo>
        Abandonar {TERRENOS[t.terreno].nombre} ({t.numero})
      </Titulo>
      <p className="text-sm">
        Pasa a neutral, sus {t.unidades.length} unidades vuelven a tu reserva{t.edificio ? ` y el ${EDIFICIOS[t.edificio].nombre} se retira sin dar prestigio` : ''}.
      </p>
      <Pie>
        <button type="button" className="boton boton-oro" onClick={() => enviar({ tipo: 'abandonar', territorio })}>
          Abandonar
        </button>
      </Pie>
    </div>
  )
}

function Entregar({ contrato }: { contrato: ContratoId }) {
  const { estado, enviar } = useTienda()
  const e = estado!
  const jug = e.jugadores[HUMANO]
  const c = jug.contratos.find((x) => x.id === contrato)!
  const falta = faltaEntregar(contrato, c.entregado)
  const [cant, setCant] = useState<Recursos>(() => {
    const r = vacio()
    for (const k of RECURSOS) r[k] = Math.min(falta[k], jug.recursos[k])
    return r
  })
  const v = validar(e, HUMANO, { tipo: 'entregar_contrato', contrato, recursos: cant })
  return (
    <div className="w-[460px] max-w-full">
      <Titulo>Entregar a «{CONTRATOS[contrato].nombre}»</Titulo>
      <p className="mb-2 text-sm text-hielo-200">
        Falta: {formatearRecursos(falta)}. Entregas hechas: {c.entregas}/2 (la segunda tiene que completarlo).
      </p>
      <div className="space-y-2">
        {RECURSOS.filter((k) => falta[k] > 0).map((k) => (
          <div key={k} className="flex items-center justify-between rounded-lg bg-pizarra-950/40 px-3 py-1.5">
            <span className="flex items-center gap-2 capitalize">
              <img src={img.recurso(k)} alt="" className="h-7 w-7" /> {k} (tienes {jug.recursos[k]})
            </span>
            <span className="flex items-center gap-2">
              <button type="button" className="boton px-2 py-0" disabled={cant[k] === 0} onClick={() => setCant({ ...cant, [k]: cant[k] - 1 })}>
                −
              </button>
              <b className="w-4 text-center">{cant[k]}</b>
              <button type="button" className="boton px-2 py-0" disabled={cant[k] >= Math.min(falta[k], jug.recursos[k])} onClick={() => setCant({ ...cant, [k]: cant[k] + 1 })}>
                +
              </button>
            </span>
          </div>
        ))}
      </div>
      {!v.ok && <p className="mt-2 text-sm text-amber-200">{v.motivo}</p>}
      <Pie>
        <button type="button" className="boton boton-oro" disabled={!v.ok} onClick={() => enviar({ tipo: 'entregar_contrato', contrato, recursos: cant })}>
          Entregar (1 acción)
        </button>
      </Pie>
    </div>
  )
}

function Ayudas() {
  const [sel, setSel] = useState(AYUDAS[0].id)
  return (
    <div className="w-[1000px] max-w-full">
      <div className="mb-3 flex flex-wrap gap-1.5">
        {AYUDAS.map((a) => (
          <button key={a.id} type="button" className={`boton text-sm ${sel === a.id ? 'boton-oro' : ''}`} onClick={() => setSel(a.id)}>
            {a.nombre}
          </button>
        ))}
      </div>
      <img src={img.ayuda(sel)} alt={AYUDAS.find((a) => a.id === sel)!.nombre} className="max-h-[72vh] w-full rounded-lg object-contain" />
      <Pie texto="Cerrar" />
    </div>
  )
}

function Introduccion() {
  const cerrar = useTienda((s) => s.cerrar)
  const e = useTienda((s) => s.estado)
  const v = e?.variantes
  const pasos: [string, string, string][] = [
    ['prestigio', 'El objetivo', 'Gana quien tenga más prestigio al final de la ronda 6: 1 por territorio (3 por el Santuario), 1 por edificio, 1 por reliquia y lo que den los contratos.'],
    ['ronda', 'Cada ronda', 'Sale un evento, eliges 1 recurso gratis, usas el Fuego del hogar (tu territorio elegido produce otra vez), alimentas a tus unidades, comercias y por último cada jugador juega su turno.'],
    [
      'fichas/ficha_6',
      'Producir',
      v?.revelarPorTurno
        ? 'Cada territorio tiene un número. Al empezar cada turno salen 2 cartas y producen todos los jugadores: si coincide con tu territorio, te da sus recursos. Del 3 al 11 hay 2 cartas de cada número; del 2 y del 12, solo una.'
        : 'Cada territorio tiene un número. Cada ronda salen 3 cartas: si coincide con tu territorio, te da sus recursos. Del 3 al 11 hay 2 cartas de cada número; del 2 y del 12, solo una.',
    ],
    ...(v?.ventisca
      ? ([['ventisca', 'La Ventisca', 'Hay 2 cartas de Ventisca (el 7). Quien la revela la lleva a otro territorio: allí no se produce, su dueño le da 1 recurso al azar y se congela 1 unidad. Nunca va al último territorio de nadie.']] as [string, string, string][])
      : []),
    ['caballero', 'Tu turno', '3 acciones: explorar, expandirte a territorios neutrales, reclutar, construir, atacar o entregar contratos. Además, 1 movimiento gratis y aceptar 1 contrato gratis.'],
    ...(v?.dados || v?.saqueo
      ? ([
          [
            'combate',
            'Combate y saqueo',
            'Atacar: tus unidades + 1 dado contra su defensa + 1 dado; si ganas conquistas y te llevas 1 recurso, si pierdes pierdes 1 unidad. Saquear: 1 sola unidad tira el dado y, si gana, roba 2 recursos sin moverse; si pierde, se congela.',
          ],
        ] as [string, string, string][])
      : []),
    ...(v?.hallazgos
      ? ([['hallazgo', 'Explorar y hallazgos', 'Cada loseta oculta esconde un hallazgo: tesoro (+2 recursos), reliquia (+1 prestigio), refugio (la ocupas gratis), emboscada (pierdes 1 unidad vecina) o nada.']] as [string, string, string][])
      : []),
    ...(v?.invierno
      ? ([['invierno', 'El invierno avanza', 'Al cerrar las rondas 2, 3 y 4 se hiela 1 territorio del borde del mapa, y 2 al cerrar la 5. Un territorio helado no produce y nadie entra en él. Deshelar cuesta 1 acción y 2 alimentos.']] as [string, string, string][])
      : []),
    ['contrato', 'Contratos', 'Acepta contratos del mercado y cúmplelos para ganar prestigio extra. Puedes tener 2 a la vez.'],
  ]
  const src = (k: string) =>
    k === 'prestigio' ? img.marcador('prestigio') : k === 'ronda' ? img.marcador('ronda') : k === 'caballero' ? img.caballero('azul') : k === 'contrato' ? img.reversoContrato() : img.ficha(6)
  const icono = (k: string) =>
    k === 'ventisca' ? (
      <span className="ficha-ventisca h-12 w-12 shrink-0 text-3xl" />
    ) : k === 'hallazgo' ? (
      <span className="medalla medalla-hallazgo h-12! w-12! text-2xl">✦</span>
    ) : k === 'combate' ? (
      <span className="medalla medalla-hallazgo h-12! w-12! text-2xl">⚔</span>
    ) : k === 'invierno' ? (
      <span className="medalla medalla-invierno h-12! w-12! text-2xl">❅</span>
    ) : (
      <img src={src(k)} alt="" className="h-12 w-12 shrink-0 object-contain" />
    )
  return (
    <div className="w-[640px] max-w-full">
      <Titulo>Cómo se juega</Titulo>
      <ol className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
        {pasos.map(([k, t, texto], n) => (
          <li key={k} className="flex items-start gap-3">
            {icono(k)}
            <div>
              <div className="font-semibold">
                {n + 1}. {t}
              </div>
              <p className="text-sm text-hielo-100">{texto}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 rounded-lg bg-oro/15 p-2 text-sm">
        En cada momento, el recuadro <b className="text-oro">¿Qué hago ahora?</b> te explica la fase y te sugiere una jugada (pulsa «Pedir consejo»). Pasa el ratón, o toca en el móvil, las acciones y los territorios para ver qué cuestan y qué te darán.
      </p>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          className="boton boton-oro"
          onClick={() => {
            localStorage.setItem('reino.introduccion', 'vista')
            cerrar()
          }}
        >
          ¡A jugar!
        </button>
      </div>
    </div>
  )
}

function AjustarMantenimiento() {
  const { estado, enviar } = useTienda()
  const e = estado!
  const [d, setD] = useState<DecisionMantenimiento>(() => propuestaMantenimiento(e, HUMANO))
  const v = validar(e, HUMANO, { tipo: 'mantenimiento', decision: d })
  const comida = e.jugadores[HUMANO].recursos.alimentos
  const nActivas = activasDesplegadas(e, HUMANO)
  const cambiar = (parte: keyof DecisionMantenimiento, id: string, n: number) => setD({ ...d, [parte]: { ...d[parte], [id]: n } })
  return (
    <div className="w-[640px] max-w-full">
      <Titulo>Mantenimiento</Titulo>
      <p className="mb-3 text-sm text-hielo-200">
        Tienes {nActivas} unidades activas y {comida} alimentos. Cada alimento cubre 2 activas; el pago es obligatorio. Puedes disolver activas (vuelven a la reserva) para comer menos, elegir dónde se congelan las que no cubras y qué congeladas de antes reactivas (1 alimento cada una).
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-hielo-200">
            <th>Territorio</th>
            <th>Activas</th>
            <th>Congeladas</th>
            <th>Disolver</th>
            <th>Congelar</th>
            <th>Reactivar</th>
          </tr>
        </thead>
        <tbody>
          {territoriosDe(e, HUMANO).map((t) => {
            const a = activas(t).length
            const c = t.unidades.length - a
            return (
              <tr key={t.id} className="border-t border-hielo-300/20">
                <td className="py-1.5">
                  {TERRENOS[t.terreno].nombre} ({t.numero})
                </td>
                <td>{a}</td>
                <td>{c}</td>
                <td>
                  <Stepper valor={d.disolver[t.id] ?? 0} max={Math.min(a, t.unidades.length - 1)} onChange={(n) => cambiar('disolver', t.id, n)} />
                </td>
                <td>
                  <Stepper valor={d.congelar[t.id] ?? 0} max={a - (d.disolver[t.id] ?? 0)} onChange={(n) => cambiar('congelar', t.id, n)} />
                </td>
                <td>
                  <Stepper valor={d.reactivar[t.id] ?? 0} max={c} onChange={(n) => cambiar('reactivar', t.id, n)} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className={`mt-3 text-sm ${v.ok ? 'text-emerald-300' : 'text-amber-200'}`}>{v.ok ? 'Decisión válida.' : v.motivo}</p>
      <Pie>
        <button type="button" className="boton" onClick={() => setD(propuestaMantenimiento(e, HUMANO))}>
          Recomendado
        </button>
        <button type="button" className="boton boton-oro" disabled={!v.ok} onClick={() => enviar({ tipo: 'mantenimiento', decision: d })}>
          Confirmar
        </button>
      </Pie>
    </div>
  )
}
