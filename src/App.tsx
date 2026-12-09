import { Juego } from './ui/Juego'
import { PantallaInicio } from './ui/Pantallas'
import { useTienda } from './ui/tienda'

export default function App() {
  const enPartida = useTienda((s) => s.estado !== null)
  return enPartida ? <Juego /> : <PantallaInicio />
}
