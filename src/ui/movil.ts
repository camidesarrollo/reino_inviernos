// Detección del tipo de pantalla: cambia la distribución del juego.
import { useSyncExternalStore } from 'react'

function useMedia(consulta: string) {
  return useSyncExternalStore(
    (aviso) => {
      const m = window.matchMedia(consulta)
      m.addEventListener('change', aviso)
      return () => m.removeEventListener('change', aviso)
    },
    () => window.matchMedia(consulta).matches,
  )
}

/** true en pantallas de menos de 1024 px de ancho (el corte `lg` de Tailwind): móvil o tableta en vertical. */
export const useEsMovil = () => useMedia('(max-width: 1023px)')

/** Móvil en horizontal: tan poco alto que el mapa y los controles van en dos columnas. */
export const useApaisado = () => useMedia('(max-width: 1023px) and (orientation: landscape) and (max-height: 600px)')
