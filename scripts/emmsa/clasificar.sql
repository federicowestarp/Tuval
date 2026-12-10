-- Clasificación de la lista Emmsa por sección (sistema) y tipo de pieza. Correr después de cada importación.
-- Orden: primero por sección, luego por tipo de pieza (la herramienta y los consumibles ganan sobre la sección).
insert into categorias (id, nombre, orden) values ('riego', 'Riego', 7) on conflict (id) do nothing;
update categorias set nombre = 'Herramienta y consumibles' where id = 'herramienta';

-- 0. Limpieza de nombres de cementos E-Z Weld ("202 PVC : transparente secado: rápido").
update productos set
  nombre = 'Cemento ' || regexp_replace(regexp_replace(nombre, '\s*:\s*secado:\s*', ', secado ', 'g'), '\s*:\s*', ' ', 'g'),
  atributos = jsonb_set(atributos, '{color}', to_jsonb((select upper(left(c,1)) || lower(substr(c,2)) from (select regexp_replace(regexp_replace(atributos->>'color', '^\s*:\s*', ''), '\s*secado:\s*', ', secado ', 'i') c) x)))
where sistema = 'CEMENTOS E-Z WELD' and nombre ~ ':';
update productos set nombre = replace(nombre, ' secado ', ', secado ') where sistema = 'CEMENTOS E-Z WELD' and nombre like '% secado %' and nombre not like '%, secado%';

create temp table c0 as select id, categoria_id antes from productos where origen = 'emmsa-lista';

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
  and unaccent(lower(nombre)) ~ '^(codo|tee|cople|cruz|reduccion|red\.|adaptador|adapt\.|tapon|brida|contrabrida|niple|union|yee|anillo|empaque|abrazadera|junta|conector|accesorios|brocal|boca de tormenta|marco y tapa|barra|placa)';
update productos set categoria_id = 'valvulas' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar'
  and unaccent(lower(nombre)) ~ '^(valvula|hidrante|check|compuerta)';
update productos set categoria_id = 'equipos' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar'
  and unaccent(lower(nombre)) ~ '^(medidor|tanque|filtro|bomba|agitador|motor|cuadro)';

-- 3. Lo que queda, por sección.
update productos set categoria_id = 'conexiones' where origen = 'emmsa-lista'
  and (unaccent(lower(nombre)) ~ '^(brocal|contramarco|escalones|marco y tapa|extremidad|flange)'
       or (categoria_id = 'por_clasificar' and sistema in ('POZOS DE VISITA', 'GALVANIZADO', 'HIDRÁULICO PVC MÉTRICO', 'HIDRÁULICO PVC INGLÉS')));
update productos set categoria_id = 'equipos' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar' and sistema like 'SCI%';
update productos set categoria_id = 'herramienta' where origen = 'emmsa-lista' and categoria_id = 'por_clasificar' and sistema in ('PLACA Y BARRA', 'CPVC CTS');

select c0.antes, p.categoria_id despues, count(*) n from c0 join productos p using (id) where c0.antes <> p.categoria_id group by 1, 2 order by 3 desc;
