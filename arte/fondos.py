"""Quitar fondos planos (blanco o damero falso) conectados al borde de la imagen."""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi


def _border_labels(lab):
    b = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    return b[b > 0]


def _flood(mask):
    lab, _ = ndi.label(mask)
    return np.isin(lab, _border_labels(lab))


def _close(mask, it):
    if not it:
        return mask
    p = np.pad(mask, it, constant_values=True)
    return ndi.binary_closing(p, iterations=it)[it:-it, it:-it]


def remove_bg(img, mode="white", feather=1.0, grow=6, min_island=60, holes=0):
    rgb = np.asarray(img.convert("RGB")).astype(np.int16)
    mx, mn = rgb.max(-1), rgb.min(-1)
    sat = mx - mn
    if mode == "white":
        broad = (mn >= 236) & (sat <= 16)
        bg = _flood(_close(broad, 1)) & broad
        if holes:
            # Huecos de fondo encerrados (p. ej. entre mástil y bandera): grandes y casi blanco puro.
            lab, n = ndi.label(broad & ~bg)
            for i, sl in enumerate(ndi.find_objects(lab), start=1):
                comp = lab[sl] == i
                if comp.sum() >= holes and mn[sl][comp].mean() >= 246:
                    bg[sl] |= comp
    elif mode == "checker":
        broad = (sat <= 14) & (mn >= 186)
        gray = rgb.mean(-1).astype(np.float32)
        m = ndi.uniform_filter(gray, 5)
        var = ndi.uniform_filter(gray * gray, 5) - m * m
        strict = broad & (var < 6)  # el damero es plano; la nieve tiene textura
        core = _flood(_close(strict, 4)) & broad
        # Crecer unos píxeles por el criterio amplio para cubrir esquinas y líneas entre casillas.
        bg = core.copy()
        for _ in range(grow):
            bg = (ndi.binary_dilation(bg) & broad) | bg
    else:
        raise ValueError(mode)

    fg = ~bg
    lab, n = ndi.label(fg)
    if n:
        sizes = ndi.sum(fg, lab, range(1, n + 1))
        fg = np.isin(lab, np.nonzero(sizes >= min_island)[0] + 1)

    alpha = fg.astype(np.float32)
    if feather:
        soft = ndi.gaussian_filter(alpha, feather)
        alpha = np.where(fg, np.maximum(soft * 1.6, 0.6), soft * 0.6).clip(0, 1)
    out = np.dstack([np.asarray(img.convert("RGB")), (alpha * 255).astype(np.uint8)])
    return Image.fromarray(out, "RGBA")


def trim(img, pad=4):
    bbox = img.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    if not bbox:
        return img
    l, t, r, b = bbox
    return img.crop((max(0, l - pad), max(0, t - pad), min(img.width, r + pad), min(img.height, b + pad)))


def components(img, min_area=2000):
    """Recortes de cada objeto separado (hojas con varias piezas), ordenados por filas."""
    a = np.asarray(img.getchannel("A")) > 20
    a = ndi.binary_closing(a, iterations=3)
    lab, n = ndi.label(a)
    boxes = []
    for i, sl in enumerate(ndi.find_objects(lab), start=1):
        if (lab[sl] == i).sum() >= min_area:
            boxes.append((sl[0].start, sl[1].start, sl[0].stop, sl[1].stop))
    if not boxes:
        return []
    h = np.median([b[2] - b[0] for b in boxes])
    boxes.sort(key=lambda b: (round(b[0] / (h * 0.6)), b[1]))
    return [img.crop((x0, y0, x1, y1)) for (y0, x0, y1, x1) in boxes]


def preview(img, path, color=(30, 40, 60)):
    bg = Image.new("RGBA", img.size, color + (255,))
    bg.alpha_composite(img)
    bg.convert("RGB").save(path, quality=85)


def clean_alpha(img, min_island=400):
    """Elimina motas sueltas en imágenes que ya traen transparencia."""
    img = img.convert("RGBA")
    a = np.asarray(img.getchannel("A"))
    fg = a > 20
    lab, n = ndi.label(fg)
    if n:
        sizes = ndi.sum(fg, lab, range(1, n + 1))
        keep = np.isin(lab, np.nonzero(sizes >= min_island)[0] + 1)
        img.putalpha(Image.fromarray(np.where(keep, a, 0).astype(np.uint8)))
    return img
