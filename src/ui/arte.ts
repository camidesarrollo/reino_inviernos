// Acceso a las imágenes generadas por arte/procesar.py (src/assets).
import type { Color, ContratoId, Edificio, EventoId, Fase, Recurso, Terreno } from '../motor'

const archivos = import.meta.glob('../assets/**/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<
  string,
  string
>

export function arte(ruta: string): string {
  const url = archivos[`../assets/${ruta}.webp`]
  if (!url) console.warn(`Falta la imagen ${ruta}`)
  return url ?? ''
}

export const img = {
  loseta: (t: Terreno) => arte(`losetas/${t}`),
  reversoLoseta: () => arte('losetas/reverso_loseta'),
  aldea: (c: Color) => arte(`aldeas/aldea_${c}`),
  ficha: (n: number) => arte(`fichas/ficha_${n}`),
  caballero: (c: Color, congelado = false) => arte(`caballeros/caballero_${c}${congelado ? '_congelado' : ''}`),
  bandera: (c: Color) => arte(`marcadores/propiedad_${c}`),
  escudo: (c: Color) => arte(`marcadores/escudo_${c}`),
  recurso: (r: Recurso) => arte(`iconos/recursos/${r}`),
  edificio: (e: Edificio) => arte(`iconos/edificios/${e}`),
  edificioGrande: (e: Edificio) => arte(`edificios/${e}`),
  fase: (f: Fase) => arte(`iconos/fases/${f}`),
  accion: (a: string) => arte(`iconos/acciones/${a}`),
  interfaz: (a: string) => arte(`iconos/interfaz/${a}`),
  marcador: (m: string) => arte(`marcadores/${m}`),
  contrato: (c: ContratoId) => arte(`cartas_contrato/${c}`),
  reversoContrato: () => arte('cartas_contrato/reverso_contrato'),
  evento: (e: EventoId) => arte(`cartas_evento/${e}`),
  reversoEvento: () => arte('cartas_evento/reverso_evento'),
  produccion: (n: number) => arte(`cartas_produccion/produccion_${n}`),
  reversoProduccion: () => arte('cartas_produccion/reverso_produccion'),
  pantalla: (p: 'lobby' | 'sala_espera' | 'victoria') => arte(`pantallas/${p}`),
  ayuda: (a: string) => arte(`ayudas/${a}`),
  portada: () => arte('portada'),
}

export const AYUDAS = [
  { id: 'ayuda_turno', nombre: 'Turno' },
  { id: 'combate', nombre: 'Combate' },
  { id: 'coste_construccion', nombre: 'Construcción' },
  { id: 'mantenimiento_unidades', nombre: 'Mantenimiento' },
  { id: 'produccion_comercio', nombre: 'Producción y comercio' },
  { id: 'contrato_puntuacion', nombre: 'Contratos y puntuación' },
]

export const COLOR_CSS: Record<Color, string> = {
  azul: '#4f8fd8',
  rojo: '#d8574f',
  verde: '#58b26a',
  amarillo: '#e0b84a',
  morado: '#9b6bd3',
}
