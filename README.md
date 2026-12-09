# El Reino de los Inviernos

Juego de estrategia por turnos en un mapa de losetas hexagonales: explora, expándete, construye, comercia, saquea y conquista durante seis rondas de invierno. Gana quien tenga más prestigio al final.

**Jugar en el navegador:** https://camidesarrollo.github.io/reino_inviernos/

Esta demo es para 2 jugadores: tú contra el ordenador. El reglamento completo está en [docs/game.md](docs/game.md).

## Desarrollo

```bash
npm install
npm run dev      # servidor local en http://localhost:5173
npx vitest run   # pruebas del motor y 200 partidas IA contra IA
npm run build    # build estática en dist/
```

- `src/motor/`: reglas puras y deterministas (sin React) y la IA del rival.
- `src/ui/`: interfaz en React con Tailwind y Zustand.
- `arte/original/`: arte original. `src/assets/` se genera con `arte/procesar.py`.

Cada push a `main` publica la demo en GitHub Pages (`.github/workflows/pages.yml`).
