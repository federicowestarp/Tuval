-- Clasificación de la lista Emmsa por sección (sistema) y tipo de pieza. Correr después de cada importación.
-- Orden: primero por sección, luego por tipo de pieza (la herramienta y los consumibles ganan sobre la sección).
insert into categorias (id, nombre, orden) values ('riego', 'Riego', 7) on conflict (id) do nothing;
update categorias set nombre = 'Herramienta y consumibles' where id = 'herramienta';

-- 0. (Los nombres de cementos ya salen limpios del lector del PDF: color, secado y tipo deducido.)

create temp table c0 as select id, categoria_id antes from productos where origen = 'emmsa-lista';

-- 0b. Página «TUBERÍA Y ACCESORIOS» (sistema = 'Y ACCESORIOS'): el lector pega «Y ACCESORIOS» al nombre y deja
--     tees, codos y válvulas como tubería. Se limpia el nombre y lo que no es tubo se vuelve a clasificar por tipo de pieza.
update productos set nombre = regexp_replace(nombre, '\s+Y ACCESORIOS\M', '', 'g')
  where origen = 'emmsa-lista' and sistema = 'Y ACCESORIOS' and nombre ~ '\sY ACCESORIOS\M';
update productos set categoria_id = 'por_clasificar'
  where origen = 'emmsa-lista' and sistema = 'Y ACCESORIOS' and categoria_id = 'tuberia' and unaccent(lower(nombre)) !~ '^(tuberia|tubo)';

-- 1. Por sección de la lista.
update productos set categoria_id = 'riego' where origen = 'emmsa-lista'
  and sistema in ('ASPERSIÓN', 'GOTEROS Y MICROIRRIGACIÓN', 'MICROIRRIGACIÓN', 'JARDINERÍA')
   or (origen = 'emmsa-lista' and sistema = 'AUTOMATIZACIÓN' and categoria_id <> 'electrico');
update productos set categoria_id = 'equipos' where origen = 'emmsa-lista'
  and sistema in ('BOMBEO', 'BOMBAS', 'FILTRACIÓN', 'DOSIFICACIÓN', 'MEDICIÓN DE FLUJO');
update productos set categoria_id = 'herramienta' where origen = 'emmsa-lista'
  and (sistema in ('HERRAMIENTAS REED', 'EQUIPO DE SEGURIDAD', 'ACCESORIOS') or sistema like 'CEMENTOS%');

-- 2. Por tipo de pieza.
update productos set categoria_id = 'herramienta' where origen = 'emmsa-lista' and unaccent(lower(nombre)) ~
  '^(multimetro|lentes|guantes|arnes|tapon auditivo|casco|chaleco|flexometro|nivel de|martillo|desarmador|pala |pico |carretilla|serrucho|segueta|cortador|corta ?tubo|tijera|resorte dobla|kit (perforacion|termofus)|termofusora|llave (para|de operacion|stillson|ajustable|cadena|perico)|avellanador|ensamblador|accesorios para ensamblador|jalador|biseladora|escariador|prensa|sierra|dado|bomba manual|abocinador|doblador|broca|cepillo|calibrador|pinza|extractor|cable de conexion a tierra|cemento|primer|limpiador|pasta|lubricante|sellador|cinta (teflon|de aislar|para reparar|de sellar))';
update productos set categoria_id = 'tuberia' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar'
  and unaccent(lower(nombre)) ~ '^(tuberia|tubo|tramo tubo|manguera)';
update productos set categoria_id = 'conexiones' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar'
  and unaccent(lower(nombre)) ~ '^(codo|tee|cople|cruz|reduccion|red\.|adaptador|adapt\.|tapon|tapa|silleta|brida|contrabrida|niple|union|yee|anillo|empaque|abrazadera|junta|conector|accesorios|brocal|boca de tormenta|marco y tapa|barra|placa)';
update productos set categoria_id = 'valvulas' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar'
  and unaccent(lower(nombre)) ~ '^(valvula|hidrante|check|compuerta)';
update productos set categoria_id = 'equipos' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar'
  and unaccent(lower(nombre)) ~ '^(medidor|tanque|filtro|bomba|agitador|motor|cuadro)';

-- 2b. Restos: medición (manómetros, medidores), registros y cajas de toma domiciliaria, válvulas con caracteres raros.
update productos set categoria_id = 'equipos' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar' and sistema in ('MEDICIÓN', 'MEDICION');
update productos set categoria_id = 'conexiones' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar'
  and unaccent(lower(nombre)) ~ '^(registro|caja para)';
update productos set categoria_id = 'valvulas' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar' and nombre ilike '%v_lvula%';

-- 3. Lo que queda, por sección.
update productos set categoria_id = 'conexiones' where origen = 'emmsa-lista'
  and (unaccent(lower(nombre)) ~ '^(brocal|contramarco|escalones|marco y tapa|extremidad|flange)'
       or (categoria_id = 'por_clasificar' and sistema in ('POZOS DE VISITA', 'GALVANIZADO', 'HIDRÁULICO PVC MÉTRICO', 'HIDRÁULICO PVC INGLÉS')));
update productos set categoria_id = 'equipos' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar' and sistema like 'SCI%';
update productos set categoria_id = 'herramienta' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar' and sistema in ('PLACA Y BARRA', 'CPVC CTS');

-- 4. Material de cada producto (filtro de herramienta por material y "Para instalarlo"). Vale para todo el catálogo, no solo Emmsa.
with t as (
  select id, categoria_id, coalesce(sistema, '') sis,
         unaccent(lower(nombre || ' ' || atributos::text || ' ' || coalesce(sistema, '') || ' ' || coalesce(familia, ''))) x
  from productos where activo
), m as (
  select id, categoria_id, sis, x, array_remove(array[
    case when x ~ '(^|[^c])pvc|\mc-?900\M|ppj|jalador union campana|biselador|quita rebaba'
      or (sis like 'CEMENTOS%' and x ~ 'primer|limpiador|aplicador|lubricante|sellador') then 'PVC' end,
    case when x ~ '\mcpvc\M|blazemaster|corzan|flowguard' or (sis like 'CEMENTOS%' and x ~ 'primer|limpiador|aplicador') then 'CPVC' end,
    case when x ~ '\mabs\M' then 'ABS' end,
    case when x ~ '\mppr?\M|polipropileno|termofusi' then 'PPR' end,
    case when x ~ '\mcobre\M|soldadura omega|95/5|pasta para soldar|\mestano\M' then 'Cobre' end,
    case when x ~ 'galvaniz|acero|inoxidable|\mhierro\M|\mfierro\M|ductil|\mdips\M' then 'Acero y galvanizado' end,
    case when x ~ '\mpead\M|\mhdpe\M|polietileno|\mpe\M|pepeel|\mpex\M|multicapa|cresco gas|biselador|quita rebaba' then 'Polietileno y multicapa' end
  ]::text[], null) mat
  from t
), n as (
  select id, case
    when categoria_id = 'herramienta' and (sis = 'EQUIPO DE SEGURIDAD' or x ~ '\m(lentes|guantes?|cascos?|faja|tapon auditivo|chaleco|arnes|cintas? de seguridad|careta|respirador|botas?)\M') then array['Seguridad']
    when categoria_id = 'herramienta' and (sis = 'JARDINERÍA' or x ~ 'poda|carretilla') then array['Jardinería']
    when categoria_id = 'herramienta' and cardinality(mat) = 0 then array['Uso general']
    else mat end nuevo
  from m
)
update productos p set materiales = n.nuevo from n where n.id = p.id and p.materiales is distinct from n.nuevo;

select c0.antes, p.categoria_id despues, count(*) n from c0 join productos p using (id) where c0.antes <> p.categoria_id group by 1, 2 order by 3 desc;

-- 5. Tubos de distinto largo en una misma familia: se separan por largo.
with mezcla as (
  select familia from productos
  where familia is not null and coalesce(atributos->>'tramo_m', atributos->>'rollo_m') is not null
  group by familia having count(distinct coalesce(atributos->>'tramo_m', atributos->>'rollo_m')) > 1
), r as (
  update productos p set familia = p.familia || ' | ' || coalesce(p.atributos->>'tramo_m', p.atributos->>'rollo_m') || ' m'
  from mezcla m where p.familia = m.familia and coalesce(p.atributos->>'tramo_m', p.atributos->>'rollo_m') is not null
  returning 1)
select count(*) separados from r;

-- 6. Largo en el nombre legible (paréntesis del PDF → TRAMO / ROLLO).
with r as (
  update productos set nombre = regexp_replace(regexp_replace(regexp_replace(regexp_replace(nombre,
      '\(TRAMOS? DE ([0-9.]+?)\.?0* MTS?\.?\)', 'TRAMO \1 M', 'gi'),
      '\(CEM, ([0-9.]+?)\.?0* MTS?\.?\)', 'CEMENTAR TRAMO \1 M', 'gi'),
      '\(R-([0-9.]+?)\.?0* MTS?\.?\)', 'ROLLO \1 M', 'gi'),
      '\s+', ' ', 'g')
  where nombre ~* '\((TRAMOS? DE|CEM,|R-)[^)]*MTS?\.?\)' returning 1)
select count(*) renombrados from r;
