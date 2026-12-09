"""Genera src/assets (versiones web) a partir de arte/original.

- Normaliza nombres (minúsculas, sin espacios, nombres del reglamento).
- Quita fondos blancos y dameros falsos -> PNG/WebP con transparencia real.
- Recorta las hojas con varias piezas (fichas numéricas, escudos).
- Reduce tamaños y convierte a WebP.
- Genera iconos pequeños para la interfaz e iconos de la PWA.

Uso (necesita numpy, scipy y Pillow):
    python arte/procesar.py
Es idempotente: borra y vuelve a crear las carpetas que genera.
"""
from pathlib import Path
import shutil
import sys

from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from fondos import remove_bg, trim, components, clean_alpha  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
ORIG = RAIZ / "arte" / "original"
DEST = RAIZ / "src" / "assets"
PUBLIC = RAIZ / "public"
Q = 82  # calidad WebP

COLORES = ["amarillo", "azul", "morado", "rojo", "verde"]
GENERADAS = ["aldeas", "ayudas", "caballeros", "cartas_contrato", "cartas_evento", "cartas_produccion",
             "edificios", "fichas", "iconos", "losetas", "marcadores", "pantallas", "recursos", "tableros"]


def abrir(rel):
    return Image.open(ORIG / rel)


def guardar(img, rel, max_size=None, lossless=False):
    out = DEST / rel
    out.parent.mkdir(parents=True, exist_ok=True)
    if max_size:
        img = img.copy()
        img.thumbnail(max_size, Image.LANCZOS)
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA")
    if img.mode == "RGBA" and img.getchannel("A").getextrema()[0] == 255:
        img = img.convert("RGB")
    img.save(out, "WEBP", quality=Q, method=6, lossless=lossless)
    return out


def sin_fondo(rel, modo="white", recortar=True, huecos=0):
    img = remove_bg(abrir(rel), modo, holes=huecos)
    return trim(img) if recortar else img


def caja(img):
    return img.getchannel("A").point(lambda a: 255 if a > 128 else 0).getbbox()


def encajar_en(img, modelo):
    """Ajusta img (estirando) a la silueta de modelo, en su misma posición del lienzo.
    El reverso de loseta está dibujado casi de frente; aplastado a la huella de una loseta
    isométrica, coincide con su contorno y el giro al explorar no cambia de forma."""
    c, m = caja(img), caja(modelo)
    pieza = img.crop(c).resize((m[2] - m[0], m[3] - m[1]), Image.LANCZOS)
    out = Image.new("RGBA", modelo.size, (0, 0, 0, 0))
    out.paste(pieza, m[:2], pieza)
    return out


def cartas(origen, destino, nombres, tam=(560, 840)):
    for viejo, nuevo in nombres.items():
        # Las cartas tienen esquinas redondeadas sobre blanco: se vuelven transparentes.
        guardar(sin_fondo(f"{origen}/{viejo}", recortar=True), f"{destino}/{nuevo}.webp", tam)


def main():
    for d in GENERADAS:
        shutil.rmtree(DEST / d, ignore_errors=True)

    # --- Caballeros e indicadores (fondo blanco) ---
    for c in COLORES:
        guardar(sin_fondo(f"cabelleros/caballero_{c}.webp"), f"caballeros/caballero_{c}.webp", (400, 800))
        guardar(sin_fondo(f"cabelleros/caballero_{c}_congelado.webp"),
                f"caballeros/caballero_{c}_congelado.webp", (400, 800))
        guardar(sin_fondo(f"cabelleros/indicador_combate_{c}.webp"),
                f"caballeros/indicador_combate_{c}.webp", (512, 512))
    guarnicion = {"amarillo": "amarilla", "azul": "azul", "morado": "morada", "rojo": "roja", "verde": "verde"}
    for c, viejo in guarnicion.items():
        guardar(sin_fondo(f"cabelleros/Indicador_guarnicion_{viejo}.webp"),
                f"caballeros/indicador_guarnicion_{c}.webp", (512, 512))

    # --- Losetas: mismo lienzo para todas (sin recortar) para que encajen en el mapa ---
    losetas = {
        "aldea_encantada.webp": ("aldea_magica", "checker"),
        "ruinas_antiguas.webp": ("ruinas_antiguas", "checker"),
        "bosque_encantado.webp": ("bosque_encantado", None),
        "lago_congelado.webp": ("lago_congelado", None),
        "montana_cristal.webp": ("montana_cristal", None),
        "santuario_invernal.webp": ("santuario_invierno", None),
        "reverso de las locetas.webp": ("reverso_loseta", None),
    }
    for viejo, (nuevo, modo) in losetas.items():
        img = sin_fondo(f"locetas/{viejo}", modo, recortar=False) if modo else clean_alpha(abrir(f"locetas/{viejo}"))
        if nuevo == "reverso_loseta":
            img = encajar_en(img, clean_alpha(abrir("locetas/lago_congelado.webp")))
        guardar(img, f"losetas/{nuevo}.webp", (512, 512))

    # --- Aldeas iniciales por color (mismo lienzo que las losetas) ---
    aldeas = {"amarillo": "amarilla", "azul": "azul", "morado": "modara", "rojo": "roja", "verde": "verde"}
    for c, viejo in aldeas.items():
        guardar(clean_alpha(abrir(f"aldea/aldea_{viejo}.webp")), f"aldeas/aldea_{c}.webp", (512, 512))

    # --- Iconos de las 8 fases de la ronda (§6) ---
    fases = {"inicio": "inicio", "evento": "evento", "ingreso_fase": "ingreso_base", "produccion": "produccion",
             "mantenimiento": "mantenimiento", "negociacion": "negociacion", "turnos": "turnos", "cierre": "cierre"}
    for viejo, nuevo in fases.items():
        guardar(trim(clean_alpha(abrir(f"iconos_fase_ronda/{viejo}.webp"))), f"iconos/fases/{nuevo}.webp", (192, 192))

    # --- Iconos de acciones del turno (§7) y de la interfaz ---
    acciones = {"explorador": "explorar", "expandir": "expandir", "reclutar": "reclutar", "construir": "construir",
                "atacar": "atacar", "movimiento_gratuito": "movimiento_gratuito",
                "aceptar_contrato": "aceptar_contrato", "entregar_contrato": "entregar_contrato",
                "descartar_contrato": "descartar_contrato", "abandonar_territorio": "abandonar_territorio",
                "terminar_turno": "terminar_turno"}
    for viejo, nuevo in acciones.items():
        guardar(trim(clean_alpha(abrir(f"iconos_accion/{viejo}.webp"))), f"iconos/acciones/{nuevo}.webp", (192, 192))
    for f in sorted((ORIG / "iconos").glob("*.webp")):
        guardar(trim(clean_alpha(abrir(f"iconos/{f.name}"))), f"iconos/interfaz/{f.stem}.webp", (192, 192))

    # --- Edificios y recursos (ya tienen transparencia) + iconos pequeños ---
    for grupo in ("edificios", "recursos"):
        for f in sorted((ORIG / grupo).glob("*.webp")):
            img = trim(clean_alpha(abrir(f"{grupo}/{f.name}")))
            guardar(img, f"{grupo}/{f.stem}.webp", (512, 512))
            guardar(img, f"iconos/{grupo}/{f.stem}.webp", (128, 128))

    # --- Cartas ---
    cartas("carta de produccion", "cartas_produccion",
           {**{f"{n}.jpeg": f"produccion_{n}" for n in (2, 3, 4, 5, 6, 8, 9, 10, 11, 12)},
            "reverso.webp": "reverso_produccion"})
    cartas("cartas contrato", "cartas_contrato", {
        "reserva_alimentos.jpeg": "reserva_alimentos",
        "madera_reino.jpeg": "madera_reino",
        "comercio_local.jpeg": "comercio_local",
        "exploradores_invierno.jpeg": "exploradores_invierno",
        "arquitectura_reino.jpeg": "arquitectos_reino",
        "ejercito_preparado.jpeg": "ejercito_preparado",
        "dominio_territorial.jpeg": "dominio_territorial",
        "abastecimiento_mixto.jpeg": "abastecimiento_mixto",
        "poder_militar.jpeg": "poder_militar",
        "gran_consquistador.jpeg": "gran_conquistador",
        "gran_arquitectura.jpeg": "gran_arquitectura",
        "propiedad_reino.jpeg": "prosperidad_reino",
        "contrato.jpeg": "reverso_contrato",
    })
    cartas("cartas de eventos", "cartas_evento", {
        "nevadas.jpeg": "nevadas",
        "cosecha.jpeg": "cosecha",
        "mercado_invernal.jpeg": "mercado_invernal",
        "viento_helado.jpeg": "vientos_helados",
        "temporada de construccion.jpeg": "temporada_construccion",
        "deshielo.jpeg": "deshielo",
        "evento.jpeg": "reverso_evento",
    })

    # --- Fichas numéricas: una hoja de 2x5 -> 10 fichas ---
    piezas = components(remove_bg(abrir("marcadores/fichas_numericas.jpeg"), "white"))
    numeros = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12]
    assert len(piezas) == len(numeros), f"fichas: esperaba 10 piezas, hay {len(piezas)}"
    for n, p in zip(numeros, piezas):
        guardar(p, f"fichas/ficha_{n}.webp", (256, 256))

    # --- Escudos de jugador: una hoja con 5 -> 5 escudos ---
    piezas = components(remove_bg(abrir("marcadores/marcador_jugador.jpeg"), "white"))
    orden = ["azul", "verde", "amarillo", "rojo", "morado"]  # de izquierda a derecha en la hoja
    assert len(piezas) == len(orden), f"escudos: esperaba 5 piezas, hay {len(piezas)}"
    for c, p in zip(orden, piezas):
        guardar(p, f"marcadores/escudo_{c}.webp", (384, 384))

    # --- Marcadores sueltos ---
    for c in COLORES:
        guardar(sin_fondo(f"marcadores/propiedad_{c}.jpeg", huecos=2000), f"marcadores/propiedad_{c}.webp", (384, 384))
    guardar(sin_fondo("marcadores/marcador_prestigio.jpeg"), "marcadores/prestigio.webp", (384, 384))
    guardar(sin_fondo("marcadores/marcador_ronda.jpeg"), "marcadores/ronda.webp", (384, 384))
    guardar(sin_fondo("marcadores/marcador_capacidad_almacen.jpeg", "checker"),
            "marcadores/capacidad_almacen.webp", (384, 384))

    # Marcadores de estado (ya tienen transparencia)
    estado = {"marcador_explorador": "prioridad_explorador", "marcador_territorio_atacado": "territorio_atacado",
              "ultimo_bastion": "ultimo_bastion", "fuego_hogar": "fuego_hogar", "territorio_neutral": "territorio_neutral"}
    for viejo, nuevo in estado.items():
        guardar(trim(clean_alpha(abrir(f"marcadores/{viejo}.webp"))), f"marcadores/{nuevo}.webp", (384, 384))

    # --- Pantallas de fondo (lobby, sala de espera, victoria) ---
    pantallas = {"lobby": "lobby", "sala_espera": "sala_espera", "victorias_clasificacion": "victoria"}
    for viejo, nuevo in pantallas.items():
        guardar(abrir(f"pantallas/{viejo}.webp"), f"pantallas/{nuevo}.webp", (1920, 1920))

    # --- Tableros, ayudas y portada (opacos, solo se reducen) ---
    guardar(abrir("tablero/tablero_principal.webp"), "tableros/tablero_principal.webp", (1600, 1600))
    guardar(abrir("tablero/tablero_jugador.webp"), "tableros/tablero_jugador.webp", (1600, 1600))
    guardar(abrir("marcadores/marcador_contratos.jpeg"), "tableros/mercado_contratos.webp", (1600, 1600))
    for f in sorted((ORIG / "ayudas").glob("*.jpeg")):
        guardar(abrir(f"ayudas/{f.name}"), f"ayudas/{f.stem}.webp", (1600, 1600))
    guardar(abrir("portada.jpeg"), "portada.webp", (1200, 1200))

    # --- Iconos de la PWA y favicon (a partir del castillo de la portada) ---
    portada = abrir("portada.jpeg").convert("RGB")
    castillo = portada.crop((540, 460, 1060, 980))  # cuadrado centrado en el castillo, sin el título
    for size, name in [(512, "pwa-512x512.png"), (192, "pwa-192x192.png"),
                       (180, "apple-touch-icon.png"), (64, "favicon-64.png"), (32, "favicon-32.png")]:
        castillo.resize((size, size), Image.LANCZOS).save(PUBLIC / name, optimize=True)
    # Maskable: a sangre completa, con el castillo dentro del 80 % central (zona segura).
    amplio = portada.crop((470, 455, 1130, 1115))
    amplio.resize((512, 512), Image.LANCZOS).save(PUBLIC / "pwa-maskable-512x512.png", optimize=True)
    castillo.save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

    total = sum(p.stat().st_size for p in DEST.rglob("*") if p.is_file())
    print(f"src/assets: {sum(1 for p in DEST.rglob('*') if p.is_file())} archivos, {total / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
