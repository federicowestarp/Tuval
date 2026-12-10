# Lista Emmsa (CSV del lector) → SQL de altas y correcciones. El precio de la lista va a precio_lista y a costo;
# después de cargar, correr descuentos_aplicar.sql (costo = lista − descuento de su código) y recalcular precios.
import csv, json, sys, os, base64
viejo, nuevo, fotos, out = sys.argv[1:5]
os.makedirs(out, exist_ok=True)
for f in os.listdir(out): os.remove(os.path.join(out, f))
o = {r["sku"] for r in csv.DictReader(open(viejo))}
rows = list(csv.DictReader(open(nuevo)))
num = lambda s: float(s.replace(",", "")) if s else None
def fila(p, i):
    return {"sku": p["sku"], "nombre": p["nombre"], "descripcion": p["descripcion"] or None, "atributos": json.loads(p["atributos"] or "{}"),
            "unidad": p["unidad"], "familia": "emmsa|" + p["pagina"] + "|" + p["familia"], "costo": float(p["costo"]), "cmp": num(p["cmp"]),
            "codigo": p["codigo_descuento"] or None, "orden": i, "categoria": p["categoria"] or "por_clasificar", "marca": p["marca"] or None,
            "sistema": p["sistema"] or None, "skup": p["sku_proveedor"], "vig": p["vigencia"] or None, "imagen": p["imagen"] or None,
            "web": "cid:" not in (p["nombre"] + p["atributos"]).lower()}
nuevos = [fila(p, i) for i, p in enumerate(rows) if p["sku"] not in o]
todos = [fila(p, i) for i, p in enumerate(rows)]
k = 0
def w(sql):
    global k
    open(os.path.join(out, f"{k:03d}.sql"), "w").write(sql); k += 1
# 1) Fotos de los nuevos (archivos), en tandas de ~1.5 MB.
imgs = sorted({p["imagen"] for p in nuevos if p["imagen"]})
tanda, peso = [], 0
def foto_sql(t):
    vals = ",".join(f"('image/png', '{n}', {len(b)}, decode('{base64.b64encode(b).decode()}', 'base64'))" for n, b in t)
    return f"insert into archivos (mime, nombre, bytes, datos) select v.* from (values {vals}) v(mime, nombre, bytes, datos) where not exists (select 1 from archivos a where a.nombre = v.nombre and a.cuenta_id is null);\n"
for n in imgs:
    b = open(os.path.join(fotos, n), "rb").read()
    tanda.append((n, b)); peso += len(b)
    if peso > 1_500_000: w(foto_sql(tanda)); tanda, peso = [], 0
if tanda: w(foto_sql(tanda))
# 2) Alta de productos nuevos + proveedor.
for i in range(0, len(nuevos), 500):
    j = json.dumps(nuevos[i:i+500], ensure_ascii=False); assert "$emmsa$" not in j
    w(f"""with t as (select * from jsonb_to_recordset($emmsa${j}$emmsa$::jsonb) as t(sku text, nombre text, descripcion text, atributos jsonb, unidad text, familia text, costo numeric, cmp numeric, codigo text, orden int, categoria text, marca text, sistema text, skup text, vig date, imagen text, web boolean)),
ins as (insert into productos (sku, nombre, categoria_id, unidad, atributos, origen, marca, sistema, familia, familia_orden, descripcion, en_web, imagen_url)
  select t.sku, t.nombre, t.categoria, t.unidad, t.atributos, 'emmsa-lista', t.marca, t.sistema, t.familia, t.orden, t.descripcion, t.web,
         (select '/fotos/' || a.id from archivos a where a.nombre = t.imagen and a.cuenta_id is null order by a.creado_en limit 1)
  from t on conflict (sku) do nothing returning id, sku),
pv as (insert into productos_proveedor (producto_id, proveedor_id, costo, precio_lista, sku_proveedor, cmp, vigente_desde, codigo_descuento, preferencia)
  select ins.id, (select id from proveedores where nombre ilike 'emmsa%' limit 1), t.costo, t.costo, t.skup, t.cmp, t.vig, t.codigo, 1 from ins join t using (sku) returning 1)
select (select count(*) from ins) altas, (select count(*) from pv) proveedor;
""")
# 3) Correcciones de lo existente (nombre, descripción, atributos, unidad, familia, costo, CMP, código de descuento).
for i in range(0, len(todos), 700):
    j = json.dumps([{x: p[x] for x in ("sku","nombre","descripcion","atributos","unidad","familia","costo","cmp","codigo")} for p in todos[i:i+700]], ensure_ascii=False); assert "$emmsa$" not in j
    w(f"""with t as (select * from jsonb_to_recordset($emmsa${j}$emmsa$::jsonb) as t(sku text, nombre text, descripcion text, atributos jsonb, unidad text, familia text, costo numeric, cmp numeric, codigo text)),
u as (update productos p set nombre = t.nombre, descripcion = t.descripcion, atributos = t.atributos, unidad = t.unidad, familia = t.familia
      from t where p.sku = t.sku and (p.nombre, coalesce(p.descripcion,''), p.atributos, p.unidad, p.familia) is distinct from (t.nombre, coalesce(t.descripcion,''), t.atributos, t.unidad, t.familia) returning p.id),
c as (update productos_proveedor pp set costo = t.costo, precio_lista = t.costo, cmp = coalesce(t.cmp, pp.cmp), codigo_descuento = coalesce(t.codigo, pp.codigo_descuento), actualizado_en = now()
      from t join productos p on p.sku = t.sku
      where pp.producto_id = p.id and pp.proveedor_id = (select id from proveedores where nombre ilike 'emmsa%' limit 1)
        and (pp.precio_lista, pp.cmp, pp.codigo_descuento) is distinct from (t.costo, coalesce(t.cmp, pp.cmp), coalesce(t.codigo, pp.codigo_descuento)) returning pp.producto_id)
select (select count(*) from u) productos, (select count(*) from c) costos;
""")
print(len(nuevos), "nuevos,", len(imgs), "fotos,", sum(not p["web"] for p in nuevos), "ocultos por texto roto,", k, "archivos SQL")
