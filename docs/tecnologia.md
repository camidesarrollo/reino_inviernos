# Documento Técnico Definitivo — El Reino de los Inviernos (v2.6)

**Autor:** Documento de arquitectura
**Fecha:** 2026-12-08
**Estado:** Aprobado para implementación del MVP
**Alcance:** Prototipo jugable en navegador, partidas online en tiempo real, 2–4 jugadores, salas privadas, 6 rondas.

---

## 0. Decisión definitiva (resumen ejecutivo)

Se construye **un monorepo TypeScript** con tres paquetes: **motor de juego puro**, **servidor autoritativo** y **cliente React PWA**. El servidor es la única autoridad: recibe intenciones, valida, aplica reducers deterministas y difunde el nuevo estado. El estado se guarda como **event log + snapshot** en PostgreSQL; WebSocket (Socket.IO) transporta intenciones y eventos. La UI es React + Vite + Tailwind, empaquetada como PWA con Workbox. Todo el motor se testea con Vitest; la integración con Playwright. Despliegue en **Fly.io** con PostgreSQL y Redis gestionados.

**Stack cerrado:**

| Capa | Tecnología | Versión objetivo |
|---|---|---|
| Lenguaje | TypeScript | 5.6+ (strict) |
| Runtime | Node.js | 22 LTS |
| Monorepo | pnpm workspaces + Turborepo | pnpm 9, Turbo 2 |
| Servidor HTTP | Fastify | 5.x |
| WebSocket | Socket.IO | 4.8+ |
| Validación de entrada | Zod | 3.23+ |
| ORM / query builder | Kysely | 0.27+ |
| Base de datos | PostgreSQL | 16 |
| Caché / pub-sub | Redis | 7 |
| Frontend | React | 18.3+ |
| Bundler | Vite | 5.x |
| Estilos | Tailwind CSS | 3.4+ |
| Estado cliente | Zustand | 4.5+ |
| PWA | Workbox | 7.x |
| Tests unitarios | Vitest | 2.x |
| Tests E2E | Playwright | 1.48+ |
| Logs | Pino | 9.x |
| Errores | Sentry (o GlitchTip self-hosted) | — |
| CI/CD | GitHub Actions | — |
| Hosting | Fly.io (región única `mad`) | — |

**Qué no se usa y por qué:** Godot/Unity (el juego es de reglas, no de motor gráfico), boardgame.io (su modelo de fases no encaja con la secuencia de 8 fases por ronda ni con contratos con progreso; el coste de adaptarlo supera el de un servidor mínimo), Colyseus (orientado a tick rate, innecesario para turnos), Elixir/Phoenix (curva de aprendizaje alta para MVP; migrable después si la concurrencia lo exige).

---

## 1. Principios rectores

1. **Determinismo total.** Dado un estado inicial (seed) y una secuencia de acciones, el resultado es único. Esto permite replay, anti-cheat, tests y reconexión sin guardar estado intermedio.
2. **El servidor es la única autoridad.** El cliente nunca aplica reglas; solo envía intenciones y renderiza el estado confirmado. La validación optimista existe solo como predicado local para UX (deshabilitar botones), nunca como fuente de verdad.
3. **Separación estricta motor / transporte / UI.** El motor no importa nada de Fastify, Socket.IO ni React. Se puede ejecutar en un test, en un script de simulación o en el servidor sin cambios.
4. **Inmutabilidad del estado.** Los reducers reciben un `GameState` y devuelven uno nuevo; nunca mutan. Se puede usar `structuredClone` o `immer` internamente, pero el contrato es inmutable.
5. **Idempotencia de las intenciones.** Cada intención lleva un `clientSeq`; reenviar la misma intención no duplica el efecto.
6. **Trazabilidad.** Cada acción se registra con timestamp, jugador, payload y resultado (aceptada/rechazada + motivo). Esto es requisito del reglamento (§21.1: métricas de prueba) y del soporte.

---

## 2. Arquitectura del sistema

```
┌──────────────────────────────────────────────────────────────────┐
│                        NAVEGADOR / PWA                           │
│  ┌────────────────┐  ┌────────────────┐  ┌──────────────────┐   │
│  │  React + Vite  │  │  Zustand store │  │  Service Worker  │   │
│  │  (vistas)      │◄─┤  (estado UI)   │  │  (Workbox, cache)│   │
│  └───────┬────────┘  └───────┬────────┘  └──────────────────┘   │
│          │                   │                                   │
│          └─────────┬─────────┘                                   │
│                    │ Socket.IO client + HTTP fetch                │
└────────────────────┼──────────────────────────────────────────────┘
                     │ WSS / HTTPS
┌────────────────────▼──────────────────────────────────────────────┐
│                        SERVIDOR (Node.js)                         │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │  Fastify (HTTP)                                             │ │
│  │   • /auth    • /lobby    • /static    • /health             │ │
│  └────────────────────────┬────────────────────────────────────┘ │
│  ┌────────────────────────▼────────────────────────────────────┐ │
│  │  Socket.IO Gateway                                          │ │
│  │   • autenticación por JWT                                   │ │
│  │   • rooms por matchId                                       │ │
│  │   • rate limiting por socket                                │ │
│  └────────────────────────┬────────────────────────────────────┘ │
│  ┌────────────────────────▼────────────────────────────────────┐ │
│  │  Match Manager                                              │ │
│  │   • carga/crea MatchState                                   │ │
│  │   • aplica reducers del motor                               │ │
│  │   • valida intenciones con Zod                              │ │
│  │   • persiste event log                                      │ │
│  │   • difunde nuevo estado a los sockets del room             │ │
│  └──────┬───────────────────────────────┬─────────────────────┘ │
│         │                               │                       │
│  ┌──────▼──────┐                 ┌──────▼──────┐                │
│  │  Motor puro │                 │  Replay /   │                │
│  │  (paquete   │                 │  verificación│               │
│  │  engine)    │                 │              │               │
│  └─────────────┘                 └─────────────┘                │
└──────────┬────────────────────────────────────┬──────────────────┘
           │                                    │
   ┌───────▼────────┐                  ┌────────▼────────┐
   │  PostgreSQL    │                  │     Redis       │
   │  (matches,     │                  │  (pub/sub       │
   │   events,      │                  │   entre         │
   │   users)       │                  │   instancias)   │
   └────────────────┘                  └─────────────────┘
```

**Flujo de una acción:**

1. Cliente envía `intent` por Socket.IO con `{matchId, clientSeq, type, payload}`.
2. Gateway autentica, valida con Zod, enruta al `MatchManager` de la sala.
3. `MatchManager` carga el estado en memoria (o lo reconstruye desde el log si no está).
4. Motor valida la intención (`validate(state, intent)`).
5. Si es válida, motor aplica `apply(state, intent) → newState`.
6. `MatchManager` persiste el evento (`event_log.append`) de forma asíncrona.
7. `MatchManager` difunde `{type: 'state', state: newState, lastEventId}` al room.
8. Clientes reciben y renderizan.

Si el motor rechaza, se devuelve `{type: 'reject', intentId, reason}` solo al emisor.

---

## 3. Motor de juego (`packages/engine`)

### 3.1 Modelo de estado

El estado es un objeto inmutable y serializable. Contiene todo lo necesario para renderizar y para validar la siguiente acción. **No contiene información oculta** (losetas sin descubrir, mazos, etc.) en la copia pública; el servidor mantiene una copia completa y una vista filtrada por jugador.

```ts
// packages/engine/src/types.ts
export type Resource = 'wood' | 'crystal' | 'food' | 'coin';
export type Terrain =
  | 'enchanted_forest' | 'crystal_mountain' | 'frozen_lake'
  | 'magic_village' | 'ancient_ruins' | 'winter_sanctuary';
export type BuildingKind =
  | 'sawmill' | 'mine' | 'farm' | 'market' | 'warehouse' | 'fortress';
export type Phase = 'start' | 'event' | 'base_income' | 'production'
  | 'maintenance' | 'negotiation' | 'turns' | 'closing';

export interface Unit { id: string; state: 'active' | 'frozen'; }

export interface Territory {
  id: string;
  terrain: Terrain;
  number: number;           // ficha numérica 2..12 sin 7
  ownerId: PlayerId | null; // null = neutral
  units: Unit[];            // máximo 3
  building: BuildingKind | null;
  revealed: boolean;        // false = boca abajo (solo en copia privada)
  changedOwnerOnRound: number | null; // protección
  attackedThisRound: boolean;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  resources: Record<Resource, number>;
  storageCapacity: number;
  reserve: number;          // unidades en reserva personal
  activeContracts: Contract[];
  completedContracts: Contract[];
  tradeCount: number;       // intercambios usados esta ronda
  exploredThisTurn: number;
  abandonedThisTurn: boolean;
  lastBastionEver: boolean; // para métricas §21.1
  prestigeAtLastBastion: number | null;
  disconnectedUntil: number | null;
}

export interface Contract {
  id: string;
  kind: 'delivery' | 'exploration' | 'buildings' | 'units' | 'control';
  tier: 'simple' | 'intermediate' | 'hard';
  prestige: number;
  requirement: ContractRequirement;
  progress: ContractProgress; // p.ej. entregas hechas
  acceptedOnRound: number;
  baselineTerritories: number; // para control
  baselineBuildings: number;   // para buildings
}

export interface GameState {
  matchId: string;
  seed: number;
  round: number;            // 1..6 (o 1..8)
  phase: Phase;
  currentTurnPlayerId: PlayerId | null;
  firstPlayerThisRound: PlayerId;
  players: PlayerState[];
  territories: Record<string, Territory>;
  revealedNeutralTerritories: string[]; // ids de territorios neutrales revelados
  explorationReserve: string[];          // ids de territorios boca abajo
  productionDeck: number[];
  productionDiscard: number[];
  currentProductionCards: number[];      // 3 cartas reveladas
  contractDeck: string[];
  contractMarket: string[];              // hasta 3
  eventDeck: string[];
  currentEvent: EventId | null;
  rngState: number;         // para determinismo del RNG
}
```

**Vista pública vs privada.** El servidor mantiene `GameState` completo. Para cada jugador emite `PublicGameState` que:
- Oculta `explorationReserve` (solo cuenta cuántas quedan).
- Oculta `productionDeck`, `productionDiscard`, `contractDeck`, `eventDeck` (solo tamaños).
- Expone `currentProductionCards` (son públicas al revelarse).
- Expone todo lo demás: territorios revelados, unidades, recursos, contratos activos, progreso de entregas, prestigio. **(Regla 19: información pública.)**

### 3.2 Reducers y validación

Cada acción tiene dos funciones:

```ts
export type Intent =
  | { type: 'explore'; territoryId: string }
  | { type: 'expand'; fromTerritoryId: string; toNeutralTerritoryId: string }
  | { type: 'recruit'; territoryId: string }
  | { type: 'build'; territoryId: string; building: BuildingKind }
  | { type: 'attack'; targetTerritoryId: string; fromTerritoryIds: string[]; unitsPerOrigin: number[] }
  | { type: 'deliver_contract'; contractId: string; resources: Partial<Record<Resource, number>> }
  | { type: 'discard_contract'; contractId: string }
  | { type: 'free_move'; fromTerritoryId: string; toTerritoryId: string; count: number }
  | { type: 'accept_contract'; contractId: string }
  | { type: 'abandon_territory'; territoryId: string }
  | { type: 'end_turn' }
  | { type: 'use_hearth'; territoryId: string }  // Fuego del hogar, en fase producción
  | { type: 'choose_event_payment' }             // si aplica
  ;

export function validate(state: GameState, playerId: PlayerId, intent: Intent):
  { ok: true } | { ok: false; reason: string; code: RejectCode };

export function apply(state: GameState, playerId: PlayerId, intent: Intent):
  GameState; // estado nuevo
```

**Regla de diseño:** `apply` **asume** que `validate` ya pasó. No vuelve a validar (salvo invariantes internos que lanzan excepción y se reportan como bug). Esto mantiene los reducers pequeños y testeables.

### 3.3 Fases y máquina de estados

La ronda tiene 8 fases (§6). La máquina de estados vive en el motor:

```ts
export function advancePhase(state: GameState): GameState;
export function isPhaseComplete(state: GameState): boolean;
```

- `start`: rota el jugador inicial. Si `round > 6` (o 8), termina la partida.
- `event`: roba 1 carta de `eventDeck` y la fija en `currentEvent`.
- `base_income`: espera a que cada jugador elija 1 recurso. Timeout global de 30 s; al expirar, se aplica la elección por defecto (el recurso más escaso).
- `production`: revela 3 cartas de `productionDeck`, aplica producción a cada territorio coincidente + edificio, aplica evento. Luego espera a que cada jugador use `use_hearth` una vez. Timeout de 30 s.
- `maintenance`: aplica el orden de §10.1: disolución (interactiva) → pago → congelación → reactivación (interactiva) → neutralización. La disolución y la reactivación requieren input; el resto es automático.
- `negotiation`: fase de 90 s. Los jugadores pueden hacer `trade` (banco o jugador-a-jugador). El servidor valida límites de §14.
- `turns`: turnos individuales. Cada jugador tiene hasta 3 acciones + 1 free move + 1 accept_contract + abandon (antes de la primera acción). Termina con `end_turn`.
- `closing`: comprueba fin de partida, descarta evento, repone mercado hasta 3, actualiza protecciones y desconexiones. Vuelve a `start` (o termina).

**Importante:** las fases `base_income`, `production`, `maintenance` y `negotiation` son **simultáneas** (todos los jugadores a la vez), no secuenciales por turno. La fase `turns` es la única estrictamente secuencial. Esto afecta al diseño de timeouts y al modelo de eventos.

### 3.4 Determinismo y RNG

Todo el azar (barajado de mazos, asignación de números, robo de cartas, tirada de dados si la hubiera) usa un **PRNG determinista** con estado serializable:

```ts
import { mulberry32 } from './rng';
export function nextRandom(state: GameState): [number, GameState] {
  const rng = mulberry32(state.rngState);
  const value = rng();
  return [value, { ...state, rngState: rng.state }];
}
```

El `seed` inicial se genera al crear la partida y se guarda en `GameState`. **Ningún `Math.random()` en el motor.**

### 3.5 Cálculo de prestigio

`computePrestige(state, playerId): number` sigue §19:
- +1 por territorio controlado.
- +3 por Santuario controlado (en lugar de +1).
- +1 por edificio en territorio propio.
- + suma de prestigio de contratos completados.

Es una función pura del estado, testeable por separado.

### 3.6 Tests unitarios del motor

- Cada reducer: 2–3 tests positivos, 1 test de validación que rechaza.
- Cada invariante: `validate` nunca lanza; `apply` siempre devuelve estado válido (invariantes: 6 unidades por jugador, ≤3 por territorio, ≥1 por territorio controlado, almacenamiento ≤ capacidad, etc.).
- **Replays**: 100 partidas aleatorias con `seed` fijo; el estado final se compara con un snapshot. Cualquier cambio de regla rompe el test y obliga a regenerar snapshots.

---

## 4. Modelo de datos (PostgreSQL)

### 4.1 Esquema

```sql
-- users: autenticación mínima (magic link o anónimo con cookie firmada)
CREATE TABLE users (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- matches: metadata + estado materializado (snapshot periódico)
CREATE TABLE matches (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status          TEXT NOT NULL CHECK (status IN ('lobby','playing','finished','abandoned')),
  seed            BIGINT NOT NULL,
  player_ids      UUID[] NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at      TIMESTAMPTZ,
  finished_at     TIMESTAMPTZ,
  current_round   INT NOT NULL DEFAULT 0,
  current_phase   TEXT,
  snapshot        JSONB,               -- GameState público completo (o privado, ver §8)
  winner_ids      UUID[],
  rules_version   TEXT NOT NULL        -- p.ej. 'v2.6'
);

-- events: log append-only de acciones
CREATE TABLE events (
  id           BIGSERIAL PRIMARY KEY,
  match_id     UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq          INT NOT NULL,           -- secuencia por partida
  player_id    UUID,
  type         TEXT NOT NULL,          -- tipo de intent o evento de sistema
  payload      JSONB NOT NULL,
  result       TEXT NOT NULL CHECK (result IN ('applied','rejected','system')),
  reason       TEXT,                   -- si rejected
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, seq)
);

-- sessions: para reconexión y desconexión temporal (§18.2)
CREATE TABLE sessions (
  id           UUID PRIMARY KEY,
  user_id      UUID NOT NULL REFERENCES users(id),
  match_id     UUID NOT NULL REFERENCES matches(id),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_events_match_seq ON events(match_id, seq);
CREATE INDEX idx_matches_status ON matches(status);
```

### 4.2 Snapshots

- Snapshot inicial al `started_at`.
- Snapshot cada 5 eventos o al final de cada ronda (lo que ocurra primero).
- Snapshot final al `finished_at`.

Los snapshots permiten reconexión rápida sin replay completo. El replay completo (desde `events`) se usa para:
- Anti-cheat: verificar que el snapshot coincide con el log.
- Debug de bugs reportados.
- Métricas de balance (§21.1).

### 4.3 Eventos especiales

Además de las intenciones de jugador, se registran:
- `system.phase_advanced`
- `system.event_revealed`
- `system.production_resolved`
- `system.maintenance_resolved`
- `system.disconnected` / `system.reconnected`
- `system.turn_timeout`
- `system.match_finished`

---

## 5. Servidor (Fastify + Socket.IO)

### 5.1 Endpoints HTTP

```
POST /auth/anonymous            → { userId, token }   (JWT firmado, 7 días)
GET  /lobby                     → listado de salas abiertas
POST /matches                   → crea partida (body: { playerCount })
POST /matches/:id/join          → une a partida existente
GET  /matches/:id/replay        → descarga log completo (JSON) si terminó
GET  /health                    → { ok: true }
```

### 5.2 Protocolo Socket.IO

**Namespace:** `/game`. **Autenticación:** handshake con `auth.token` (JWT).

**Eventos cliente → servidor:**

| Evento | Payload | Respuesta |
|---|---|---|
| `join` | `{ matchId }` | `joined` con `PublicGameState` |
| `intent` | `{ clientSeq, intent }` | `applied` o `rejected` |
| `ping` | `{}` | `pong` |

**Eventos servidor → cliente:**

| Evento | Payload |
|---|---|
| `joined` | `{ state: PublicGameState, serverTime }` |
| `state` | `{ state: PublicGameState, lastEventSeq }` |
| `applied` | `{ clientSeq, eventSeq }` |
| `rejected` | `{ clientSeq, code, reason }` |
| `player_joined` | `{ playerId, name }` |
| `player_left` | `{ playerId }` |
| `phase` | `{ round, phase, deadline }` |
| `match_finished` | `{ ranking: [{ playerId, prestige, tiebreaks }] }` |

**Backpressure:** el servidor emite como máximo un `state` por jugador por tick de 100 ms. Si hay muchos cambios en un tick, se coalescen. Para un juego por turnos es más que suficiente.

### 5.3 MatchManager

```ts
class MatchManager {
  private matches = new Map<string, LoadedMatch>();

  async load(matchId: string): Promise<LoadedMatch>;
  async applyIntent(matchId: string, playerId: string, intent: Intent): Promise<Result>;
  async advancePhase(matchId: string): Promise<void>;
  async onDisconnect(matchId: string, playerId: string): Promise<void>;
}
```

`LoadedMatch` contiene:
- `state: GameState`
- `events: Event[]` (buffer de eventos pendientes de persistir)
- `io: Server` (para emitir)
- `timers: Map<string, NodeJS.Timeout>` (timeouts de fase)

**Persistencia asíncrona:** el estado se actualiza en memoria primero; el evento se persiste en background. Si la persistencia falla, el evento se reintenta con backoff exponencial y, si supera 5 reintentos, se marca la partida como `degraded` y se registra en Sentry. El estado en memoria sigue siendo autoritativo para los jugadores conectados.

### 5.4 Timeouts

| Fase | Timeout | Comportamiento al expirar |
|---|---|---|
| `base_income` | 30 s | Se aplica el recurso más escaso para cada jugador. |
| `production` (Fuego) | 30 s | Se aplica el Fuego al territorio con mayor probabilidad de producción. |
| `maintenance` (disolución) | 30 s | Se disuelven unidades activas hasta que el pago sea posible. |
| `maintenance` (reactivación) | 30 s | Las unidades congeladas vuelven a la reserva (excepto el último bastión). |
| `negotiation` | 90 s (reglamento) | Se cierra la fase. |
| `turns` (por jugador) | 90 s | Se aplica `end_turn` automáticamente. Si el jugador está desconectado, se salta el turno (§18.2). |

Los timeouts se configuran por entorno (`TIMEOUT_TURN_MS`, etc.) y se exponen al cliente en `phase.deadline` para que muestre cuenta atrás.

### 5.5 Reconexión

- Al conectar, el cliente envía `join` con `matchId` y `token`.
- Servidor valida, recarga el match (si no está en memoria), emite `joined` con `state` completo.
- Si el jugador tenía un turno activo, recibe `phase` con `deadline`.
- Si el jugador estaba desconectado y hay una acción pendiente (p. ej. elegir Fuego), se le notifica.

**Desconexión temporal (§18.2):** al desconectar, se guarda `disconnectedUntil = now + 3 min`. Si reconecta antes, se limpia. Si no, su turno se salta. Tras 2 rondas completas sin volver, se abandona la partida (§18.3): sus territorios pasan a neutrales y se retiran unidades y edificios, y sus contratos activos se cancelan.

---

## 6. Cliente React PWA

### 6.1 Estructura de paquetes

```
packages/
  engine/        # motor puro (sin deps de React/Node)
  server/        # Fastify + Socket.IO
  client/        # React + Vite
  shared/        # tipos, constantes, zod schemas (compartidos server↔client)
```

### 6.2 Estado del cliente (Zustand)

```ts
interface ClientStore {
  session: { userId: string; token: string } | null;
  match: PublicGameState | null;
  lobby: MatchSummary[];
  ui: {
    selectedTerritory: string | null;
    pendingIntent: Intent | null;
    notifications: Notification[];
    error: string | null;
    connectionStatus: 'connected' | 'reconnecting' | 'disconnected';
  };
  // acciones
  connect: (token: string) => void;
  joinMatch: (matchId: string) => void;
  sendIntent: (intent: Intent) => void;
  // selectores
  canPerform: (intent: Intent) => { ok: boolean; reason?: string };
}
```

`canPerform` **no** decide si la acción es legal (eso es del servidor). Solo consulta al motor (`engine.validate`) **localmente** para UX: deshabilitar el botón, mostrar tooltip explicativo. Si hay discrepancia (versión de motor distinta), el servidor rechaza y el cliente notifica.

### 6.3 Vistas principales

| Vista | Descripción |
|---|---|
| `Lobby` | Lista de salas abiertas, crear partida, unirse. |
| `Table` | Tablero con territorios, unidades, recursos, contratos. Es la vista principal. |
| `PhaseHeader` | Muestra ronda, fase, deadline, jugador activo. |
| `ActionBar` | Botones de acción contextuales según fase y estado. |
| `ContractPanel` | Mercado, contratos activos, progreso. |
| `TradeModal` | Negociación entre jugadores y con banco. |
| `ScorePanel` | Prestigio, desempates, ranking en vivo. |
| `ReplayViewer` | Si la partida terminó, permite ver el replay desde el log. |

### 6.4 PWA

- `manifest.webmanifest` con nombre, iconos, `display: standalone`, `theme_color`.
- `service-worker.js` (Workbox):
  - Precachea assets estáticos (HTML, JS, CSS, fuentes, iconos).
  - `NetworkFirst` para `/api/*` y `/socket.io/*` (no se cachean respuestas de juego).
  - `CacheFirst` para assets con hash.
- **El juego no funciona offline** (necesita servidor autoritativo). Pero la PWA permite "instalar" y carga instantánea desde caché en la segunda visita.
- Actualización: `workbox-window` notifica al usuario cuando hay nueva versión; se aplica al recargar.

### 6.5 Renderizado del tablero

- El tablero es una **cuadrícula de territorios** (no un grafo arbitrario, salvo que el diseño lo requiera). Para el MVP, cuadrícula con posiciones fijas por `territoryId` y adyacencias predefinidas por mapa.
- SVG o CSS Grid. Recomendación: **CSS Grid con `position: relative`** para territorios; cada territorio es un componente con su número, terreno, unidades, edificio y dueño.
- Accesibilidad: cada territorio es un `button` con `aria-label` descriptivo. Navegación por teclado.

---

## 7. Seguridad y anti-cheat

### 7.1 Validación de entrada

- **Zod** en el borde: cada `intent` se valida contra un schema discriminado por `type`. Payloads malformados se rechazan con `code: 'INVALID_PAYLOAD'` sin tocar el motor.
- El servidor **nunca** confía en el cliente para: identidad del jugador (se deriva del JWT, no del payload), estado (se mantiene en servidor), reglas (se aplican en servidor).

### 7.2 Replay verification

Cada noche (o bajo demanda), un job:
1. Carga una partida terminada.
2. Reproduce todos los eventos desde `seed` inicial con el motor actual.
3. Compara el `GameState` final con el snapshot persistido.
4. Si difieren, alerta a Sentry (posible bug de motor, corrupción o manipulación).

Esto es posible porque el motor es determinista y el log es append-only.

### 7.3 Rate limiting

- Socket.IO: máximo 10 intents por segundo por socket. Exceso: desconexión temporal.
- HTTP: estándar por IP con `@fastify/rate-limit`.

### 7.4 Información oculta

- El servidor emite **siempre** `PublicGameState` por socket, nunca el estado completo. El estado completo solo se usa internamente y para el job de verificación.
- Los mazos (producción, contratos, eventos) se envían como `{ remaining: number }`, nunca con contenido.
- Las losetas sin descubrir se envían como `{ hiddenCount: number }`, no con terreno/número.

### 7.5 Autenticación

- MVP: **cookie firmada + JWT** con `userId` anónimo. No hay registro con email/contraseña.
- Persistencia de sesión: `localStorage` con el JWT. Expira a los 7 días; se renueva al reconectar.
- Para versión completa: magic link (email) o OAuth (Google/Apple). Fuera del MVP.

---

## 8. Escalabilidad

### 8.1 Modelo de escalado

- **Vertical primero**: un solo proceso Node.js en Fly.io con 2 vCPU / 4 GB sostiene ~200 partidas concurrentes con turnos cada 90 s. Es de sobra para el prototipo.
- **Horizontal después**: cuando se supere ese umbral, añadir instancias detrás de un balanceador (Fly.io lo hace con `fly scale count N`). Requiere:
  - **Sticky sessions** en Socket.IO (`transports: ['websocket']` sin polling, o con `connection.state.recovery`).
  - **Redis pub/sub** para que `MatchManager` de una instancia reciba eventos de otra (si un jugador reconecta a otra instancia).
  - **PostgreSQL** con pool compartido.

### 8.2 Redis Pub/Sub

Canales:
- `match:{matchId}:state` — emitido cuando cambia el estado.
- `match:{matchId}:presence` — jugadores conectados/desconectados.

Cada instancia se suscribe a los canales de los matches que aloja. Si recibe un evento de otro match, lo ignora.

### 8.3 Capacidad estimada

| Métrica | Valor |
|---|---|
| Partidas concurrentes por instancia (2 vCPU) | ~200 |
| Eventos por partida (6 rondas) | ~300–500 |
| Estado por partida (JSON) | 20–50 KB |
| Crecimiento de PostgreSQL por partida | ~100 KB (con snapshots) |
| Ancho de banda por partida (turnos) | ~5 KB/s por jugador conectado |

Para 1.000 partidas concurrentes: 5 instancias + PostgreSQL con 10 GB + Redis con 100 MB. Coste estimado en Fly.io: ~150 €/mes.

---

## 9. Testing

### 9.1 Unitarios (Vitest)

- Motor: cobertura >90 % de líneas y ramas.
- Cada reducer: casos felices, casos de rechazo, casos límite (último bastión, congelación, conquista, saqueo eliminado → ahora "no se puede atacar último territorio").
- Contratos: todos los 12 contratos con sus requisitos y su baseline.
- Determinismo: 100 partidas con seed fijo; snapshot del estado final.

### 9.2 Integración (Vitest + servidor en memoria)

- `MatchManager` con Socket.IO en modo test: simular 2–4 clientes, enviar intents, verificar `state` emitido y eventos persistidos.
- Timeouts: usar `vi.useFakeTimers()` para verificar expiraciones.

### 9.3 E2E (Playwright)

- Flujo completo: crear sala → unirse 2 jugadores → jugar 1 ronda → verificar estado.
- Reconexión: cerrar pestaña, reabrir, verificar que el estado se restaura.
- PWA: verificar que el service worker se registra y que la app carga offline (con caché).

### 9.4 Carga (k6)

- 100 partidas concurrentes, 4 jugadores cada una, 6 rondas, con intents cada 5 s. Medir latencia p95 de `applied` y throughput de `state`.

---

## 10. Despliegue

### 10.1 Entornos

| Entorno | Propósito | Configuración |
|---|---|---|
| `local` | Desarrollo | Docker Compose (Postgres + Redis + server + client) |
| `staging` | QA, demo | Fly.io, 1 instancia, BD pequeña, seed de prueba |
| `production` | Jugadores reales | Fly.io, 2+ instancias, BD con backups diarios |

### 10.2 Docker Compose local

```yaml
services:
  postgres:
    image: postgres:16
    environment: { POSTGRES_PASSWORD: dev, POSTGRES_DB: reino }
    ports: ["5432:5432"]
  redis:
    image: redis:7
    ports: ["6379:6379"]
  server:
    build: ./packages/server
    environment: { DATABASE_URL, REDIS_URL, JWT_SECRET }
    ports: ["3000:3000"]
    depends_on: [postgres, redis]
  client:
    build: ./packages/client
    ports: ["5173:5173"]
    depends_on: [server]
```

### 10.3 CI/CD (GitHub Actions)

Workflow `.github/workflows/ci.yml`:
1. `pnpm install --frozen-lockfile`
2. `pnpm -r typecheck`
3. `pnpm -r lint`
4. `pnpm -r test` (unitarios)
5. `pnpm -r build`
6. Playwright E2E (solo en PRs a `main`)
7. En `main`: `fly deploy` a staging.

Workflow `.github/workflows/deploy.yml`: manual, requiere aprobación, despliega a producción.

### 10.4 Observabilidad

- **Logs:** Pino → stdout → Fly.io log drain → Better Stack (o Grafana Loki).
- **Métricas:** OpenTelemetry → Prometheus → Grafana. Métricas clave: partidas activas, eventos/minuto, latencia p95 de `applied`, tasa de rechazo por código, reconexiones.
- **Errores:** Sentry (o GlitchTip self-hosted).
- **Alertas:** Slack/Telegram si tasa de rechazo > 5 %, si latencia p95 > 500 ms, o si replay verification falla.

---

## 11. Roadmap de implementación

### Semana 1–2: Motor
- Tipos (`types.ts`), estado inicial, RNG determinista.
- Reducers de: expand, recruit, build, attack, deliver, discard, free_move, accept_contract, abandon.
- Fases: start, event, base_income, production, maintenance, negotiation, turns, closing.
- Cálculo de prestigio.
- Tests unitarios: >80 % cobertura.
- **Entregable:** motor que reproduce una partida completa por consola desde un JSON de intents.

### Semana 3: Servidor
- Fastify + Socket.IO + MatchManager.
- Persistencia de eventos y snapshots.
- Protocolo de join/intent/state.
- Timeouts.
- **Entregable:** dos clientes de consola pueden jugar una partida completa.

### Semana 4: Cliente
- Lobby, Table, ActionBar, ContractPanel.
- Zustand store, conexión Socket.IO.
- **Entregable:** partida jugable en navegador (sin estilos finales).

### Semana 5: Pulido
- PWA (manifest, service worker).
- Estilos finales con Tailwind.
- Reconexión, notificaciones.
- Tests E2E.

### Semana 6: Beta cerrada
- Despliegue en staging.
- 10 partidas de prueba con jugadores reales.
- Recogida de métricas de §21.1 (prestigio, victorias, recursos/ronda, Fuego del hogar, acciones usadas, uso de banco y Mercado, ocupación de almacén).

---

## 12. Riesgos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Bug en el motor que corrompe estado | Media | Alto | Replay verification nocturna; snapshots; tests >90 %. |
| Cambio de reglas tras el MVP | Alta | Medio | `rulesVersion` en `matches`; el motor lee la versión y aplica la lógica correspondiente. Replay reproducible por versión. |
| WebSocket bloqueado en redes corporativas | Baja | Medio | Socket.IO hace fallback a long-polling automáticamente. |
| Timeouts demasiado cortos en móvil | Media | Bajo | 90 s para turno, 30 s para fases simultáneas; configurable; tests en dispositivos reales. |
| PostgreSQL caído | Baja | Alto | Fly.io Postgres con réplica; reconexión automática; el estado en memoria sigue sirviendo a jugadores conectados. |
| Escalado horizontal complicado | Media | Medio | Diseño con Redis pub/sub desde el inicio; tests de carga con 2 instancias antes de producción. |
| Jugadores hacen trampa (cliente modificado) | Media | Bajo | Servidor autoritativo + replay verification; el cliente no puede alterar estado. |
| Fatiga de decisión por 3 acciones con economía pobre | Alta | Medio | Es exactamente lo que prueba la Prueba 1 (§21.1). El MVP se lanza con 3 acciones y se ajusta tras la primera tanda. |

---

## 13. Definiciones cerradas (lo que no se negocia en implementación)

1. **TypeScript en todo el stack.** Sin JavaScript suelto.
2. **Motor puro sin dependencias de framework.** Solo `zod` para validación de schemas en el borde; el motor en sí no importa `zod`.
3. **Servidor autoritativo.** El cliente nunca aplica reglas; solo renderiza.
4. **PostgreSQL + event log + snapshots.** No se usa solo en memoria; no se usa NoSQL.
5. **Socket.IO.** No se usa raw WebSocket ni WebRTC en el MVP.
6. **React + Vite + Tailwind + Zustand.** No se usa Next.js (no hay SSR que justifique), ni Redux (Zustand es suficiente), ni CSS-in-JS (Tailwind).
7. **PWA con Workbox.** Instalable en móvil; offline no es requisito (el juego es online).
8. **Fly.io + PostgreSQL + Redis gestionados.** No se usan contenedores propios en el MVP.
9. **`rulesVersion` en cada partida.** El motor puede convivir con v2.5, v2.6 y futuras versiones en paralelo.
10. **Determinismo total.** Cualquier `Math.random()` en el motor es un bug que rompe el build.

---

## 14. Cierre

Este documento cierra la decisión técnica para el MVP de *El Reino de los Inviernos* v2.6. El motor está diseñado para que el reglamento se pueda iterar sin tocar el servidor ni el cliente; el servidor está diseñado para que la partida sobreviva a desconexiones, reinicios y escalado horizontal; el cliente está diseñado para que la misma base de código sirva en navegador y móvil vía PWA.

El siguiente paso es **implementar el motor (Semanas 1–2)** y validar que reproduce una partida completa desde un JSON de intenciones. Sin ese hito, no se avanza al servidor.

**Aprobado para implementación.**