import { useEffect, useState } from 'react'
import { NOMBRE_RECURSO, TERRENOS, type Combate } from '../motor'
import { COLOR_CSS } from './arte'
import { HUMANO, useTienda } from './tienda'

const PUNTOS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }

function Dado({ valor, rodando, color }: { valor: number; rodando: boolean; color: string }) {
  return (
    <div className={`dado ${rodando ? 'dado-rodando' : 'dado-cae'}`} style={{ borderColor: color }}>
      {Array.from({ length: 9 }, (_, k) => (
        <span key={k} className={PUNTOS[valor].includes(k) ? 'punto' : ''} />
      ))}
    </div>
  )
}

const DURACION_TIRADA = 1100
const DURACION_TOTAL = 5000

/** Muestra la tirada de cada ataque o saqueo: los dados ruedan, caen y se anuncia el resultado. */
export function TiradaDados() {
  const e = useTienda((s) => s.estado)!
  const c = e.ultimoCombate
  const [visto, setVisto] = useState(c?.entrada ?? -1)
  const [actual, setActual] = useState<Combate | null>(null)
  const [rodando, setRodando] = useState(false)
  const [caras, setCaras] = useState([1, 1])

  // Un combate nuevo (con dados): se ajusta el estado durante el render.
  if (c && c.entrada !== visto) {
    setVisto(c.entrada)
    if (c.dadoAtaque !== null) {
      setActual(c)
      setRodando(true)
    }
  }

  useEffect(() => {
    if (!actual) return
    const giro = setInterval(() => setCaras([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]), 90)
    const para = setTimeout(() => {
      clearInterval(giro)
      setRodando(false)
    }, DURACION_TIRADA)
    const cierra = setTimeout(() => setActual(null), DURACION_TOTAL)
    return () => {
      clearInterval(giro)
      clearTimeout(para)
      clearTimeout(cierra)
    }
  }, [actual])

  if (!actual || actual.dadoAtaque === null || actual.dadoDefensa === null) return null
  const atq = e.jugadores[actual.atacante]
  const def = e.jugadores[actual.defensor]
  const obj = e.territorios.find((t) => t.id === actual.objetivo)
  const nombreObj = obj ? `${TERRENOS[obj.terreno].nombre} (${obj.numero})` : ''
  const da = rodando ? caras[0] : actual.dadoAtaque
  const dd = rodando ? caras[1] : actual.dadoDefensa
  const humanoGana = (actual.atacante === HUMANO) === actual.gana
  const implicado = actual.atacante === HUMANO || actual.defensor === HUMANO
  const botin = actual.botin.map((k) => NOMBRE_RECURSO[k]).join(' y ')

  let resultado: string
  if (actual.tipo === 'saqueo') resultado = actual.gana ? (botin ? `¡Saqueo con éxito! Se lleva ${botin}.` : '¡Saqueo con éxito, pero no había nada!') : 'Rechazado: el saqueador vuelve congelado.'
  else if (actual.conquista) resultado = `¡Conquista!${botin ? ` Y saquea ${botin}.` : ''}`
  else resultado = actual.gana ? 'Gana el atacante, pero no le quedan unidades para entrar.' : 'Resiste el defensor: el atacante pierde 1 unidad.'

  return (
    <button
      type="button"
      onClick={() => setActual(null)}
      className="tirada panel absolute top-1/2 left-1/2 z-30 w-[440px] max-w-[95%] -translate-x-1/2 -translate-y-1/2 px-5 py-4 text-center"
      role="status"
    >
      <div className="titulo-panel text-lg text-oro">{actual.tipo === 'saqueo' ? '¡Saqueo!' : '¡Ataque!'}</div>
      <div className="mb-3 text-sm text-hielo-200">{nombreObj}</div>
      <div className="flex items-center justify-around">
        <Lado nombre={atq.nombre} color={COLOR_CSS[atq.color]} etiqueta="Ataca" fuerza={actual.fuerzaAtaque} dado={da} rodando={rodando} />
        <span className="titulo-panel text-2xl text-hielo-200">vs</span>
        <Lado nombre={def.nombre} color={COLOR_CSS[def.color]} etiqueta="Defiende" fuerza={actual.fuerzaDefensa} dado={dd} rodando={rodando} />
      </div>
      <div className={`mt-3 min-h-6 text-base font-semibold transition-opacity ${rodando ? 'opacity-0' : 'opacity-100'} ${implicado ? (humanoGana ? 'text-emerald-300' : 'text-red-300') : 'text-hielo-50'}`}>
        {resultado}
      </div>
    </button>
  )
}

function Lado(p: { nombre: string; color: string; etiqueta: string; fuerza: number; dado: number; rodando: boolean }) {
  return (
    <div className="flex w-36 flex-col items-center gap-1">
      <span className="truncate text-sm font-bold" style={{ color: p.color }}>
        {p.nombre}
      </span>
      <span className="text-[11px] text-hielo-200 uppercase">{p.etiqueta}</span>
      <Dado valor={p.dado} rodando={p.rodando} color={p.color} />
      <span className="text-sm">
        fuerza {p.fuerza} + {p.dado} = <b className="titulo-panel text-xl text-white">{p.rodando ? '?' : p.fuerza + p.dado}</b>
      </span>
    </div>
  )
}
