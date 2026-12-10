"""
Lector de la lista de precios de EMMSA (PDF) -> CSV para el importador de Tuval + fotos y logos.
Uso: python3 -I leer_emmsa.py salida/ parte1.pdf [parte2.pdf ...]
Cada recuadro del PDF es una familia: título, atributos (extremos, tramo, color), tabla CÓDIGO/MEDIDA/PRECIO[/MT]/CMP,
foto y logo de marca. La foto se comparte entre todas las medidas de la familia.
"""
import math
import csv, hashlib, io, json, os, re, sys
import pdfplumber

salida = sys.argv[1]
pdfs = sys.argv[2:]
os.makedirs(os.path.join(salida, "fotos"), exist_ok=True)
os.makedirs(os.path.join(salida, "logos"), exist_ok=True)

MARCAS_TITULO = ["CRESCO", "WESTLAKE", "SPEARS", "NIBCO", "VIKING", "RELIABLE", "GUARDIAN", "REED", "TRUPER", "CORONA",
                 "RAIN BIRD", "HUNTER", "TORO", "WELD-ON", "OATEY", "E-Z WELD", "IUSA", "NACOBRE", "COFLEX", "URREA",
                 "RUGO", "FOSET", "TUBOPLUS", "ROTOPLAS", "DURMAN", "AMANCO", "WAVIN", "CHARLOTTE", "HAYWARD", "NETAFIM"]
SECCION_CATEGORIA = [("TUBER", "tuberia"), ("CONEXI", "conexiones"), ("VÁLVUL", "valvulas"), ("VALVUL", "valvulas"),
                     ("HERRAMIENT", "herramienta"), ("BOMBA", "equipos"), ("FILTRO", "equipos"), ("CONDUIT", "electrico")]

def lineas(words):
    """Agrupa palabras en renglones (misma altura ±2.5 pt)."""
    out = []
    for w in sorted(words, key=lambda w: (round(w["top"]), w["x0"])):
        if out and abs(out[-1]["top"] - w["top"]) <= 2.5:
            out[-1]["ws"].append(w)
        else:
            out.append({"top": w["top"], "ws": [w]})
    for l in out:
        l["ws"].sort(key=lambda w: w["x0"])
        l["texto"] = " ".join(w["text"] for w in l["ws"]).strip()
        l["negrita"] = all("Bold" in w["fontname"] for w in l["ws"])
        l["tam"] = max(w["size"] for w in l["ws"])
    return out

def es_titulo(l):
    t = l["texto"]
    if re.match(r"^(TUBER[IÍ]A|DI[AÁ]METRO|MATERIAL|PRESI[OÓ]N|CONEXI[OÓ]N)\s*:", t, re.I):
        return False
    return l["negrita"] and l["tam"] >= 8.8 and "CÓDIGO" not in t and not t.startswith("NOTA") and len(t) > 2 \
        and not re.fullmatch(r"[\d.,\s]+", t) and "Volver" not in t

# Renglones de atributos del bloque (no son subtítulo de una tablita).
ATRIBUTO = re.compile(r"^\s*(EXTREMOS?|TRAMOS?|COLOR|TUBER[IÍ]A\s*:|MATERIAL\s*:|DI[ÁA]METRO|NOTA|FAVOR|LISTA DE PRECIOS)", re.I)

def limpiar_titulo(t):
    t = re.sub(r"^Continuaci[oó]n\.*\s*", "", t, flags=re.I).strip()
    return re.sub(r"\s+", " ", t)

def marca_de_titulo(t):
    """Solo marcas conocidas: el texto después del guion a veces es otra cosa ("- TIPO 21", "- VITÓN")."""
    m = re.search(r"\s-\s*([A-Z0-9ÁÉÍÓÚÑ .&-]+)$", t)
    if m:
        cand = m.group(1).strip().upper()
        conocidas = {b.upper(): b for b in set(MARCAS_LOGO.values())}
        conocidas.update({b: (b.title() if b != "REED" else "Reed") for b in MARCAS_TITULO})
        for clave in sorted(conocidas, key=len, reverse=True):
            if re.search(rf"\b{re.escape(clave)}\b", cand):
                return conocidas[clave]
    return None

# Algunas celdas (primer renglón de ciertas tablas) usan una tipografía con otro mapa de caracteres.
# Equivalencias vistas en el PDF; lo que no esté aquí se marca para revisar.
# Verificadas contra la imagen del PDF (401-003 = ⅜", 402-071 = ½"x½"x⅛", 439-052 = ⅜"x¼", 439-099 = ¾"x⅜").
CIDS = {"242": "½", "243": "¼", "244": "¾", "489": "⅛", "490": "⅜", "91": "x"}
def arreglar_medida(m):
    if "(cid:" not in m:
        return m, False
    # En esa tipografía el carácter "⅛" es la marca de pulgadas: se cambia antes de traducir las fracciones.
    t = re.sub(r"\(cid:(\d+)\)", lambda x: CIDS.get(x.group(1), "\0"), m.replace("⅛", '"'))
    return t.replace("\0", "?"), "?" in t.replace("\0", "?") or "\0" in t

def parsear_precio(s):
    s = s.replace("$", "").replace(",", "").strip()
    try:
        return float(s)
    except ValueError:
        return None

def clave_imagen(im):
    try:
        return hashlib.sha1(im["stream"].get_rawdata()).hexdigest()[:12]
    except Exception:
        return None

def guardar_imagen(pagina, im, carpeta, prefijo):
    """Recorta la imagen de la página renderizada (respeta transparencias y colores) y la guarda como PNG.
    El nombre sale del contenido original en el PDF: la misma foto reutilizada da el mismo archivo."""
    x0, top, x1, bot = max(0, im["x0"]), max(0, im["top"]), min(pagina.width, im["x1"]), min(pagina.height, im["bottom"])
    if x1 - x0 < 4 or bot - top < 4:
        return None
    rec = pagina.crop((x0, top, x1, bot)).to_image(resolution=200)
    buf = io.BytesIO()
    rec.original.convert("RGB").save(buf, format="PNG", optimize=True)
    datos = buf.getvalue()
    h = clave_imagen(im) or hashlib.sha1(datos).hexdigest()[:12]
    nombre = f"{prefijo}-{h}.png"
    ruta = os.path.join(salida, carpeta, nombre)
    if not os.path.exists(ruta):
        with open(ruta, "wb") as f:
            f.write(datos)
    return nombre

RUTA_INSIGNIAS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "insignias_descuento.json")
INSIGNIAS = json.load(open(RUTA_INSIGNIAS)) if os.path.exists(RUTA_INSIGNIAS) else {}  # código -> [{bits, ancho}]
os.makedirs(os.path.join(salida, "insignias"), exist_ok=True)

def insignia(pagina, lado, top, abajo=30, arriba=22):
    """Código de descuento de Emmsa: insignia redonda azul dibujada (no es texto) junto al título del recuadro.
    Se aísla el círculo por su color (sin las líneas del recuadro), se toman sus letras blancas y se comparan
    contra plantillas ya identificadas (insignias_descuento.json: código -> huella). Si no se parece a ninguna,
    se guarda la imagen para identificarla y el producto sale con «revisar = descuento»."""
    from PIL import Image
    mitad = pagina.width / 2
    x1 = (mitad + 6) if lado == 0 else (pagina.width - 2)
    caja = (max(0, x1 - 62), max(0, top - arriba), x1, min(pagina.height, top + abajo))
    img = pagina.crop(caja).to_image(resolution=300).original.convert("RGB")
    px = img.load()
    W, H = img.size
    azul = lambda r, g, b: b > 140 and g > 90 and r < 90 and b - r > 70
    mapa = [[azul(*px[x, y]) for x in range(W)] for y in range(H)]
    filas_linea = {y for y in range(H) if sum(mapa[y]) > W * 0.55}
    cols_linea = {x for x in range(W) if sum(mapa[y][x] for y in range(H)) > H * 0.8}
    pts = [(x, y) for y in range(H) for x in range(W) if mapa[y][x] and y not in filas_linea and x not in cols_linea]
    if len(pts) < 300:
        return None, None
    xs = sorted(p[0] for p in pts); ys = sorted(p[1] for p in pts)
    cx, cy = xs[len(xs) // 2], ys[len(ys) // 2]
    r = int((len(pts) / 3.1416) ** 0.5)
    circ = img.crop((max(0, cx - r), max(0, cy - r), min(W, cx + r), min(H, cy + r)))
    w, h = circ.size
    centro = circ.crop((int(w * 0.18), int(h * 0.18), int(w * 0.82), int(h * 0.82))).convert("L")
    letras = centro.point(lambda v: 255 if v > 190 else 0)
    lb = letras.getbbox()
    if not lb:
        return None, None
    g = letras.crop(lb)
    ancho = round(g.size[0] / max(1, g.size[1]), 1)
    bits = "".join("1" if v > 127 else "0" for v in g.resize((12, 10)).getdata())
    return bits, (ancho, circ)

def codigo_insignia(bits, extra):
    """Compara con las plantillas conocidas (distancia de Hamming + proporción)."""
    if not bits:
        return "", None
    ancho, circ = extra
    mejor, dist = None, 999
    for cod, refs in INSIGNIAS.items():
        for ref in refs:
            d = sum(1 for a, b in zip(bits, ref["bits"]) if a != b) + int(abs(ancho - ref["ancho"]) * 30)
            if d < dist:
                mejor, dist = cod, d
    if mejor and dist <= 22:
        return mejor, None
    clave = hashlib.sha1(bits.encode()).hexdigest()[:8]
    ruta = os.path.join(salida, "insignias", f"{clave}.png")
    if not os.path.exists(ruta):
        circ.save(ruta)
        with open(os.path.join(salida, "insignias", f"{clave}.json"), "w") as f:
            json.dump({"bits": bits, "ancho": ancho}, f)
    return "", clave

RUTA_MARCAS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "marcas_logos.json")
MARCAS_LOGO = json.load(open(RUTA_MARCAS)) if os.path.exists(RUTA_MARCAS) else {}

ACRONIMOS = {"PVC", "CPVC", "PP", "PPR", "PEAD", "HDPE", "PEX", "CEM", "RH", "RM", "ESP", "IPS", "LD", "QTA", "EPDM", "PSI", "DWV", "CTS",
             "NPT", "SCI", "UL", "FM", "ABS", "CED", "C40", "C80", "C900", "BUNA-N", "FT", "MT", "AC", "TQ"}
# Nombres tal como los escribe el proveedor (en mayúsculas), como pidió Tuval. MAYUS = False vuelve a "Tee reducida (CEMxCEMxRH)".
MAYUS = True

def parte(t):
    """Pedazo del nombre (color, extremos, tramo…) con el mismo estilo que el título."""
    return t.upper() if MAYUS else t.lower()

def bonito(t):
    """'TEE REDUCIDA (CEMxCEMxRH)' -> 'Tee reducida (CEMxCEMxRH)'; respeta siglas y medidas. Con MAYUS, solo limpia."""
    if MAYUS:
        return re.sub(r"^[^\wÁÉÍÓÚÑáéíóúñ¿¡\"]+", "", re.sub(r"\s+", " ", t)).strip().upper()
    out = []
    for i, w in enumerate(t.split()):
        limpio = re.sub(r"[^\wÁÉÍÓÚÑáéíóúñ-]", "", w).upper()
        if limpio in ACRONIMOS or re.search(r"\d", w) or re.search(r"[a-z]x[A-Z]|[A-Z]x[A-Z]", w) or w.startswith("("):
            out.append(w)
        else:
            out.append(w.lower())
    r = re.sub(r"^[^\wÁÉÍÓÚÑáéíóúñ¿¡\"]+", "", " ".join(out))
    return r[:1].upper() + r[1:]

RUIDO = re.compile(r"^(C[ÓO]DIGO|DESCUENTO|CMP|LISTA DE PRECIOS|VOLVER|FAVOR|NOTA\b|PRECIOS? (SUJETOS|EN)|[A-Z]?\d?$)", re.I)

def etiquetas_legibles(a):
    """'COLOR: Transparente SECADO: Rápido' -> 'Color: transparente · Secado: rápido'."""
    partes = re.split(r"\b([A-ZÁÉÍÓÚÑ]{4,}(?: [A-ZÁÉÍÓÚÑ]{2,})?)\s*:\s*", a)
    if len(partes) < 3:
        return a
    out = [partes[0].strip()] if partes[0].strip() else []
    for k, v in zip(partes[1::2], partes[2::2]):
        v = v.strip()
        out.append(f"{k.capitalize()}: {v[:1].lower() + v[1:] if not v[:2].isupper() else v}")
    return " · ".join(out)

def largo_de_venta(textos):
    """Largo en metros con que se vende lo que el PDF cotiza por metro: ("tramo", 6.0) o ("rollo", 15.24); None si no lo dice.
    Formas del PDF: "TRAMOS 6 METROS", "tramos de 3.0 metros", "(Cem, 3.05 mts)", "TRAMOS 15 FT (4.57 mts.)", "(R-15.24 mts)",
    "(Rollo de 18.29 mts)"."""
    t = " ".join(textos).upper()
    if "IRREGULAR" in t:
        return None
    m = re.search(r"\(\s*(?:R-|ROLLO DE\s*)([\d.]+)\s*MTS?", t)
    if m:
        return ("rollo", float(m.group(1)))
    m = re.search(r"TRAMOS?\s*(?:DE\s*)?([\d.]+)\s*(?:FT|PIES)\s*\(\s*([\d.]+)\s*MTS?", t)
    if m:
        return ("tramo", float(m.group(2)))
    m = re.search(r"TRAMOS?\s*(?:DE\s*)?([\d.]+)\s*(M|MT|MTS|METROS?|PIES|FT)\b", t)
    if m:
        v = float(m.group(1))
        return ("tramo", round(v * 0.3048, 2) if m.group(2) in ("PIES", "FT") else v)
    m = re.search(r"\(\s*CEM,\s*([\d.]+)\s*MTS?", t)
    if m:
        return ("tramo", float(m.group(1)))
    return None

def describir_bloque(lineas_attr, titulo=""):
    """Texto descriptivo del recuadro (los renglones entre el título y la tabla), en párrafos.
    Un renglón que empieza en minúscula continúa el anterior (el PDF corta las frases)."""
    parrafos = []
    for a in lineas_attr:
        a = re.sub(r"\s+", " ", a).strip()
        if len(a) < 3 or RUIDO.match(a) or re.fullmatch(r"[\W\d]+", a):
            continue
        if titulo and set(re.findall(r"\w+", a.upper())) <= set(re.findall(r"\w+", titulo.upper())):
            continue  # repite el título
        a = etiquetas_legibles(a)
        if parrafos and (a[0].islower() or a[0] in "(,;" or parrafos[-1].endswith((",", " y", " de", " para", " con"))):
            parrafos[-1] += " " + a
        else:
            parrafos.append(a)
    return "\n".join(parrafos)

# Títulos que son solo un modelo ("ABS 773", "PVC 705 GRIS"): se les antepone el tipo de producto, para catalogar y buscar mejor.
TIPOS = r"CEMENTO|PRIMER|LIMPIADOR|LUBRICANTE|SELLADOR|APLICADOR|PASTA|SOLDADURA|PEGAMENTO|ADHESIVO|LIQUIDO|LÍQUIDO|KIT"
def con_tipo(titulo, seccion, descripcion):
    t = titulo.upper()
    if seccion.upper().startswith("CEMENTOS") and not re.search(r"\b(" + TIPOS + r")", t):
        d = descripcion.upper()
        tipo = "PRIMER" if "PRIMER" in d[:60] else "LIMPIADOR" if "LIMPIADOR" in d[:60] else "CEMENTO"
        return f"{tipo} {titulo}"
    return titulo

productos, avisos = [], []
cmp_fabricacion = {}
vigencia = None

for ruta_pdf in pdfs:
    pdf = pdfplumber.open(ruta_pdf)
    for np_, pg in enumerate(pdf.pages, start=1):
        words = pg.extract_words(extra_attrs=["size", "fontname"], keep_blank_chars=False)
        texto_pag = " ".join(w["text"] for w in words)
        mv = re.search(r"Vigente:\s*(\d{1,2})\s+de\s+([a-zé]+)\s+del?\s+(\d{4})", texto_pag, re.I)
        if mv and not vigencia:
            meses = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"]
            if mv.group(2).lower() in meses:
                vigencia = f"{mv.group(3)}-{meses.index(mv.group(2).lower())+1:02d}-{int(mv.group(1)):02d}"
        # Encabezado de página: sección grande (p. ej. "CONEXIÓN PVC C40") arriba a la derecha.
        cab = [w for w in words if w["top"] < 60 and w["size"] >= 16]
        seccion = " ".join(w["text"] for w in sorted(cab, key=lambda w: w["x0"])).strip()
        if not seccion or "CÓDIGO" not in texto_pag and "Código" not in texto_pag:
            continue
        cat_pag = next((c for k, c in SECCION_CATEGORIA if seccion.upper().startswith(k)), None)
        material = re.sub(r"^(TUBER[IÍ]A|CONEXI[OÓ]N(ES)?|V[AÁ]LVULAS?)\s+", "", seccion, flags=re.I).strip()
        mitad = pg.width / 2
        for lado in (0, 1):
            ws = [w for w in words if w["top"] > 82 and ((w["x0"] < mitad) if lado == 0 else (w["x0"] >= mitad))]
            ls = lineas(ws)
            imgs = [im for im in pg.images if ((im["x0"] + im["x1"]) / 2 < mitad) == (lado == 0) and im["top"] > 82]
            bloques, actual = [], None
            for i, l in enumerate(ls):
                t = l["texto"]
                if es_titulo(l) and actual is not None and actual["cols"] is None and not actual["attrs"] and l["top"] - actual["top"] < 16:
                    actual["titulo"] = limpiar_titulo(actual["titulo"] + " " + t)  # título en dos renglones
                    continue
                if es_titulo(l):
                    actual = {"titulo": limpiar_titulo(t), "top": l["top"], "attrs": [], "cols": None, "filas": [], "fin": None, "pend": [], "sub": None, "subtop": None, "previas": []}
                    bloques.append(actual)
                    continue
                if actual is None:
                    continue
                tu = t.upper()
                if re.search(r"\b(C[ÓO]DIGO|CLAVE)\b", tu) and "PRECIO" in tu:
                    # Subtítulo de la tablita (p. ej. "SOLENOIDE 9 V" dentro del bloque ACCESORIOS): el renglón justo arriba.
                    cand = [x for x in actual["pend"] if 0 < l["top"] - x["top"] < 24 and not ATRIBUTO.match(x["texto"])
                            and x["texto"].strip().upper() != actual["titulo"].upper() and not x["texto"].strip()[:1].islower() and re.search(r"[A-Za-zÁÉÍÓÚÑ]{3}", x["texto"])]
                    actual["sub"] = limpiar_titulo(cand[-1]["texto"]) if cand else None
                    actual["subtop"] = l["top"]
                    actual["pend"] = []
                    # Encabezados: palabras cercanas forman una sola etiqueta ("TEMP. °F", "PRECIO/MT").
                    grupos = []
                    for w in l["ws"]:
                        if grupos and w["x0"] - grupos[-1]["x1"] < 5:
                            grupos[-1] = {"text": grupos[-1]["text"] + " " + w["text"], "x0": grupos[-1]["x0"], "x1": w["x1"]}
                        else:
                            grupos.append({"text": w["text"], "x0": w["x0"], "x1": w["x1"]})
                    cols = {}
                    for w in grupos:
                        k = w["text"].upper()
                        if re.match(r"^(C[ÓO]DIGO|CLAVE)", k): cols["codigo"] = w
                        elif k.startswith("MEDIDA"): cols["medida"] = w
                        elif k.startswith("PRECIO") and "precio" not in cols: cols["precio"] = w; actual["por_metro"] = "/MT" in k or "/ MT" in k
                        elif k.startswith("CMP"): cols["cmp"] = w
                        elif k.startswith("DESCRIP"): cols["descripcion"] = w
                        else: cols["extra:" + w["text"].strip().rstrip(".").lower()] = w
                    actual["cols"] = cols
                    continue
                if actual["cols"] is None:
                    actual["previas"].append(t)
                    if not l["negrita"] or l["tam"] < 9.5:
                        actual["attrs"].append(t)
                    actual["pend"].append(l)
                    continue
                cols = actual["cols"]
                centros = {k: (w["x0"] + w["x1"]) / 2 for k, w in cols.items()}
                celdas = {k: [] for k in cols}
                for w in l["ws"]:
                    if w["text"] == "*":
                        continue
                    cx = (w["x0"] + w["x1"]) / 2
                    # Precio y CMP se alinean a la derecha: se asigna por cercanía al centro de su encabezado.
                    k = min(centros, key=lambda k: abs(centros[k] - cx))
                    celdas[k].append(w["text"])
                # Precio: solo los pedazos pegados al centro de su columna (evita sumar números de columnas vecinas).
                if "precio" in cols:
                    cp = cols["precio"]
                    piezas = [w for w in l["ws"] if w["text"] != "*" and min(centros, key=lambda k: abs(centros[k] - (w["x0"] + w["x1"]) / 2)) == "precio"]
                    piezas.sort(key=lambda w: w["x0"])
                    grupo = []
                    for w in piezas:
                        if grupo and w["x0"] - grupo[-1]["x1"] > 6: grupo = []
                        grupo.append(w)
                    celdas["precio"] = [w["text"] for w in grupo]
                cod = " ".join(celdas.get("codigo", [])).strip()
                pre = parsear_precio("".join(celdas.get("precio", [])))
                if not cod or pre is None or not re.match(r"^[A-Z0-9][A-Z0-9./-]{2,}$", cod, re.I) \
                        or not (re.search(r"[A-Z-]", cod, re.I) or len(cod) >= 5):
                    actual["pend"].append(l)
                    continue
                med, dudosa = arreglar_medida(" ".join(celdas.get("medida", [])).strip())
                cmp_ = "".join(celdas.get("cmp", [])).strip()
                desc = " ".join(celdas.get("descripcion", [])).strip()
                extras = {k[6:]: " ".join(v).strip() for k, v in celdas.items() if k.startswith("extra:") and v}
                if not med and extras:
                    # Sin columna MEDIDA: la primera columna extra describe la variante ("20 lbs", "modelo 8005", "165 temp. °f").
                    k0, v0 = next(iter(extras.items()))
                    med = f"{v0} {k0}".strip() if not re.search(r"[a-z]", v0, re.I) else v0
                actual["filas"].append({"codigo": cod, "medida": med, "precio": pre, "cmp": cmp_ if re.fullmatch(r"[\d.,]+", cmp_) else "", "desc": desc, "top": l["top"], "revisar": dudosa, "extras": extras, "sub": actual["sub"], "subtop": actual["subtop"]})
            # Tabla de "Pedido mínimo de fabricación" (Código / Cantidad mínima): CMP por código.
            for i, l in enumerate(ls):
                if re.search(r"^C[óo]digo\b", l["texto"]) and "Cantidad" in " ".join(x["texto"] for x in ls[max(0,i-1):i+2]):
                    for l2 in ls[i+1:i+15]:
                        m = re.match(r"^([0-9A-Z-]{5,})\s+([\d.,]+)$", l2["texto"])
                        if m: cmp_fabricacion[m.group(1)] = m.group(2).replace(".", "").replace(",", "")
            # Fotos y logos por bloque (por altura).
            for j, b in enumerate(bloques):
                fin = bloques[j + 1]["top"] if j + 1 < len(bloques) else pg.height
                b["fin"] = fin
                propias = [im for im in imgs if b["top"] - 5 <= (im["top"] + im["bottom"]) / 2 < fin]
                logos = [im for im in propias if (im["x1"] - im["x0"]) / max(1, im["bottom"] - im["top"]) > 2.2 and im["bottom"] - im["top"] < 30]
                fotos = [im for im in propias if im not in logos and (im["x1"] - im["x0"]) > 25 and (im["bottom"] - im["top"]) > 25]
                foto = max(fotos, key=lambda im: (im["x1"] - im["x0"]) * (im["bottom"] - im["top"]), default=None)
                b["foto"] = guardar_imagen(pg, foto, "fotos", "emmsa") if foto else None
                # Varias tablitas con subtítulo en el bloque: cada una con la foto más cercana a su altura.
                b["foto_sub"] = {}
                subtops = sorted({f["subtop"] for f in b["filas"] if f.get("sub")})
                if len(subtops) > 1 and len(fotos) > 1:
                    for st in subtops:
                        cerca = min(fotos, key=lambda im: abs((im["top"] + im["bottom"]) / 2 - (st + 12)))
                        b["foto_sub"][st] = guardar_imagen(pg, cerca, "fotos", "emmsa")
                b["logo"] = guardar_imagen(pg, logos[-1], "logos", "logo") if logos else None
                b["logo_clave"] = clave_imagen(logos[-1]) if logos else None
                b["descuento"], b["insignia"] = codigo_insignia(*insignia(pg, lado, b["top"]))
                if not b["descuento"]:
                    # A veces la insignia queda más abajo del título: segundo intento con un recorte más alto.
                    d2, i2 = codigo_insignia(*insignia(pg, lado, b["top"], abajo=46, arriba=8))
                    if d2: b["descuento"], b["insignia"] = d2, None
            if os.environ.get("DEPURAR"):
                print(np_, lado, [(b["titulo"], len(b["filas"]), bool(b["cols"])) for b in bloques], file=sys.stderr)
            for b in bloques:
                if not b["filas"]:
                    continue
                titulo = b["titulo"]
                marca = marca_de_titulo(titulo) or MARCAS_LOGO.get(b.get("logo_clave") or "")
                titulo_sin_marca = re.sub(r"\s-\s*[A-Z0-9ÁÉÍÓÚÑ .&-]+$", "", titulo).strip() if marca else titulo
                attrs = {}
                for a in b["attrs"]:
                    if re.search(r"EXTREMOS?", a, re.I): attrs["extremos"] = re.sub(r"^EXTREMOS?:?\s*", "", a, flags=re.I).title()
                    mt = re.search(r"TRAMOS?\s+(?:DE\s+)?([\d.]+)\s*(M|MT|MTS|METROS|PIES|FT)", a, re.I)
                    if mt:
                        v = float(mt.group(1))
                        attrs["tramo_m"] = str(round(v * 0.3048, 2) if mt.group(2).upper() in ("PIES", "FT") else v)
                    if re.search(r"^COLOR", a, re.I):
                        c = re.sub(r"\s*secado\s*:\s*", ", secado ", re.sub(r"^COLOR\s*:?\s*", "", a, flags=re.I), flags=re.I).strip(" ,:")
                        attrs["color"] = c[:1].upper() + c[1:].lower()
                    mm = re.match(r"^(TUBER[IÍ]A|MATERIAL)\s*:\s*(.+)$", a, re.I)
                    if mm: attrs["para_tuberia"] = mm.group(2).strip()
                es_tubo = cat_pag == "tuberia" or titulo.upper().startswith("TUBER")
                # Subtítulos que irán en el nombre (varias tablitas o título genérico) no son descripción.
                subs0 = {f["sub"] for f in b["filas"] if f.get("sub")}
                gen0 = re.match(r"^(ACCESORIOS|MISCEL[AÁ]NEOS|SENSORES|CONTROLADORES|BOQUILLAS|VARIOS|OTROS|REFACCIONES|KITS?)\b", titulo_sin_marca.upper())
                excluir = subs0 if (len(subs0) > 1 or (gen0 and subs0)) else set()
                descripcion = describir_bloque([a for a in b["attrs"] if limpiar_titulo(a) not in excluir], titulo)
                titulo_sin_marca = con_tipo(titulo_sin_marca, seccion, descripcion)
                partes_nombre = [bonito(titulo_sin_marca)]
                norm = lambda x: set(re.sub(r"C[EÉ]DULA\s*", "C", x.upper()).split())
                es_sistema = re.match(r"^(TUBER|CONEXI)", seccion.upper()) is not None
                if es_sistema and material and not norm(material) <= norm(titulo_sin_marca):
                    partes_nombre.append(bonito(material) if material.isupper() and not re.search(r"\d", material) else material)
                if attrs.get("extremos") and es_tubo: partes_nombre.append(parte(attrs["extremos"]))
                if attrs.get("tramo_m") and es_tubo: partes_nombre.append(parte(f"tramo {attrs['tramo_m'].rstrip('0').rstrip('.')} m"))
                if marca and es_tubo: partes_nombre.append(parte(marca) if MAYUS else marca)
                if attrs.get("color"): partes_nombre.append(parte(attrs["color"]))
                # Subtítulos: van al nombre (y separan familias) si el bloque trae varias tablitas distintas o un título genérico;
                # si no, son una nota del bloque ("150 PSI", "Inyectada") y quedan como atributo.
                subs_b = {f["sub"] for f in b["filas"] if f.get("sub")}
                generico = re.match(r"^(ACCESORIOS|MISCEL[AÁ]NEOS|SENSORES|CONTROLADORES|BOQUILLAS|VARIOS|OTROS|REFACCIONES|KITS?)\b", titulo_sin_marca.upper()) is not None
                usar_sub = len(subs_b) > 1 or (generico and subs_b)
                for f in b["filas"]:
                    sub0 = f.get("sub") or ""
                    largo_o_repetido = len(sub0) > 40 or re.search(r"norma|todas las|\betc\b|edificios|habitaci", sub0, re.I) \
                        or (sub0 and set(re.findall(r"\w+", sub0.upper())) <= set(re.findall(r"\w+", titulo.upper())))
                    if not usar_sub or largo_o_repetido:
                        nota = f.get("sub") or ""
                        f = {**f, "sub": None}
                        if nota and len(nota) <= 40 and not re.search(r"norma|todas las|\betc\b|edificios|habitaci", nota, re.I):
                            f["extras"] = {**(f.get("extras") or {}), "nota": nota}
                    sub = [bonito(f["sub"])] if f.get("sub") else []
                    # Título genérico ("ACCESORIOS CONDUIT - TIPO PESADO"): el subtítulo es el artículo y el resto del título lo acompaña.
                    resto_t = re.sub(r"^(ACCESORIOS|MISCEL[AÁ]NEOS|SENSORES|CONTROLADORES|BOQUILLAS|VARIOS|OTROS|REFACCIONES|KITS?)\b[\s-]*", "", titulo_sin_marca, flags=re.I).strip()
                    base = (sub + ([parte(bonito(resto_t))] if resto_t else [])) if (sub and generico) else partes_nombre[:1] + sub
                    nombre = " ".join(base + partes_nombre[1:] + ([f["desc"]] if f["desc"] else []) + ([f["medida"]] if f["medida"] else []))
                    nombre = re.sub(r"\s+", " ", nombre).strip()
                    at = dict(attrs)
                    if f["medida"]: at["medida"] = f["medida"]
                    for k, v in (f.get("extras") or {}).items(): at[k] = v
                    # Precio por metro pero se vende por tramo o rollo completo: unidad, costo y CMP pasan a tramo/rollo.
                    unidad, costo, cmp_v = ("metro" if b.get("por_metro") else "pieza"), f["precio"], f["cmp"]
                    largo = largo_de_venta([titulo] + b["previas"]) if b.get("por_metro") else None
                    if largo:
                        # Se vende por pieza: un tubo de 6 m es 1 pieza; la descripción dice el largo.
                        unidad, costo = "pieza", round(f["precio"] * largo[1], 2)
                        at[f"{largo[0]}_m"] = f"{largo[1]:g}"
                        at.pop("tramo_m", None) if largo[0] == "rollo" else None
                        if cmp_v:
                            cmp_v = str(max(1, math.ceil(float(cmp_v.replace(",", "")) / largo[1])))
                        if not re.search(r"\b(TRAMOS?|ROLLO|R-)\b|MTS", nombre.upper()):
                            nombre = f"{nombre} {parte(f'{largo[0]} {largo[1]:g} m')}" if not f["medida"] else \
                                nombre[: len(nombre) - len(f["medida"])].rstrip() + f" {parte(f'{largo[0]} {largo[1]:g} m')} {f['medida']}"
                    desc_p = descripcion
                    if largo:
                        frase = f"Tubo de {largo[1]:g} m; se vende por pieza." if largo[0] == "tramo" else f"Rollo de {largo[1]:g} m; se vende completo."
                        desc_p = frase + ("\n" + descripcion if descripcion else "")
                    productos.append({
                        "sku": f"EM-{f['codigo'].upper()}",
                        "nombre": re.sub(r"\s+", " ", re.sub(r"\s*EXTREMOS?:?\s*[A-ZÁÉÍÓÚÑ\-]+", "", nombre)).strip(),
                        "categoria": cat_pag or "",
                        "unidad": unidad,
                        "marca": marca or "",
                        "proveedor": "Emmsa",
                        "sku_proveedor": f["codigo"].upper(),
                        "costo": f"{costo:.2f}",
                        "cmp": cmp_v,
                        "sistema": material,
                        "familia": titulo + (f" | {f['sub']}" if f.get("sub") else ""),
                        "imagen": b["foto_sub"].get(f.get("subtop")) or b["foto"] or "",
                        # Solo logos reconocidos (marcas_logos.json): evita tomar como logo una foto alargada.
                        "marca_logo": (b["logo"] or "") if (b.get("logo_clave") or "") in MARCAS_LOGO else "",
                        "logo_clave": b.get("logo_clave") or "",
                        "atributos": json.dumps(at, ensure_ascii=False),
                        "descripcion": desc_p,
                        "pagina": f"{os.path.basename(ruta_pdf)}:{np_}",
                        "revisar": "medida" if f.get("revisar") else ("descuento" if b.get("insignia") else ""),
                        "codigo_descuento": b.get("descuento") or "",
                        "insignia": b.get("insignia") or "",
                    })

RUTA_CORR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "correcciones.json")
CORR = json.load(open(RUTA_CORR)) if os.path.exists(RUTA_CORR) else {}
for p in productos:
    m = CORR.get("medidas", {}).get(p["sku_proveedor"])
    if m:
        at = json.loads(p["atributos"])
        vieja = at.get("medida", "")
        at["medida"] = m
        p["atributos"] = json.dumps(at, ensure_ascii=False)
        p["nombre"] = (p["nombre"][: len(p["nombre"]) - len(vieja)].rstrip() + " " + m) if vieja and p["nombre"].endswith(vieja) else f"{p['nombre']} {m}"
        if p["revisar"] == "medida": p["revisar"] = ""
    base, _, resto = p["familia"].partition(" | ")
    t = CORR.get("titulos", {}).get(base)
    if t:
        p["nombre"] = p["nombre"].replace(bonito(base), bonito(t), 1) if bonito(base) in p["nombre"] else p["nombre"]
        p["familia"] = t + (f" | {resto}" if resto else "")
# Dos recuadros con el mismo título en la misma página (PRIMER P68 claro y morado): se separan por lo primero
# que dice su descripción ("Claro", "Morado"), en el nombre y en la familia.
por_familia = {}
for p in productos:
    por_familia.setdefault((p["pagina"], p["familia"]), []).append(p)
for (pag, fam), ps in por_familia.items():
    primeras = {(p["descripcion"].split("\n")[0].split(",")[0].strip()) for p in ps}
    if len(primeras) < 2:
        continue
    for p in ps:
        seg = p["descripcion"].split("\n")[0].split(",")[0].strip()[:25]
        if not seg:
            continue
        seg_n = parte(seg) if MAYUS else seg.lower()
        base = fam.partition(" | ")[0].upper()
        p["nombre"] = p["nombre"].replace(base, f"{base} {seg_n}", 1) if base in p["nombre"].upper() and base in p["nombre"] \
            else re.sub(r"(\s+\S+)$", f" {seg_n}\\1", p["nombre"], count=1)
        p["familia"] = f"{fam} | {seg}"

for p in productos:
    if not p["cmp"] and p["sku_proveedor"] in cmp_fabricacion:
        p["cmp"] = cmp_fabricacion[p["sku_proveedor"]]
    p["vigencia"] = vigencia or ""

vistos, unicos, repetidos = set(), [], []
for p in productos:
    if p["sku"] in vistos:
        repetidos.append(p["sku"]); continue
    vistos.add(p["sku"]); unicos.append(p)
productos = unicos

campos = ["sku", "nombre", "categoria", "unidad", "marca", "proveedor", "sku_proveedor", "costo", "cmp", "vigencia", "sistema",
          "familia", "descripcion", "imagen", "marca_logo", "logo_clave", "codigo_descuento", "insignia", "atributos", "pagina", "revisar"]
with open(os.path.join(salida, "emmsa.csv"), "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=campos)
    w.writeheader()
    w.writerows(productos)
print(json.dumps({"productos": len(productos), "familias": len({p["familia"] for p in productos}), "vigencia": vigencia,
                  "fotos": len(os.listdir(os.path.join(salida, "fotos"))), "logos": len(os.listdir(os.path.join(salida, "logos"))),
                  "sin_foto": sum(1 for p in productos if not p["imagen"]), "revisar": sum(1 for p in productos if p["revisar"]), "repetidos": len(repetidos)}, ensure_ascii=False))
