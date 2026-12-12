-- Checklist de instalación: el cliente elige qué va a instalar (tinaco, WC…) y la tienda le arma la lista.
-- Cada renglón apunta a un SKU (la tienda ofrece las demás medidas del mismo artículo) o, si no lo manejamos,
-- solo trae descripción y entra al carrito como pedido especial ("lo conseguimos").
create table if not exists kits_instalacion (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  nombre text not null,
  descripcion text not null default '',
  icono text not null default 'linea',
  orden int not null default 0,
  publicado boolean not null default false,
  actualizado_en timestamptz not null default now()
);

create table if not exists kit_renglones (
  id uuid primary key default gen_random_uuid(),
  kit_id text not null references kits_instalacion(id) on delete cascade on update cascade,
  grupo text not null default 'principal' check (grupo in ('principal', 'conexiones', 'olvida', 'herramienta')),
  orden int not null default 0,
  sku text,
  descripcion text not null default '',
  cantidad numeric(10,2) not null default 1 check (cantidad > 0),
  check (sku is not null or descripcion <> '')
);
create index if not exists kit_renglones_kit on kit_renglones (kit_id, grupo, orden);

-- Kits de arranque. Tinaco publicado (revisado en la propuesta); los demás son borrador hasta validarlos.
insert into kits_instalacion (id, nombre, descripcion, icono, orden, publicado) values
  ('tinaco', 'Alimentación a tinaco', 'Línea de ¾" en PVC C40 desde la toma hasta el tinaco. Cantidades para unos 10 m.', 'tinaco', 1, true),
  ('calentador', 'Calentador', 'Conexión de un calentador de paso o de depósito.', 'calentador', 2, false),
  ('wc', 'WC', 'Instalación de un WC.', 'wc', 3, false),
  ('lavabo', 'Lavabo', 'Instalación de un lavabo con mezcladora.', 'lavabo', 4, false),
  ('bomba', 'Bomba presurizadora', 'Bomba presurizadora en línea de ¾".', 'bomba', 5, false),
  ('linea', 'Línea de agua fría', 'Línea de ¾" en PVC C40. Cantidades para unos 10 m.', 'linea', 6, false)
on conflict (id) do nothing;

insert into kit_renglones (kit_id, grupo, orden, sku, descripcion, cantidad)
select v.* from (values
  ('tinaco', 'principal', 1, null, 'Tinaco', 1),
  ('tinaco', 'principal', 2, 'EM-FL856A-007', 'Válvula de flotador para tinaco', 1),
  ('tinaco', 'principal', 3, 'EM-QVC1007TSEG', 'Válvula de bola', 1),
  ('tinaco', 'principal', 4, 'EM-457-007', 'Tuerca unión', 1),
  ('tinaco', 'principal', 5, 'EM-294075C', 'Tubo PVC cédula 40 (tramo de 6 m)', 2),
  ('tinaco', 'conexiones', 1, 'EM-406-007', 'Codo 90°', 6),
  ('tinaco', 'conexiones', 2, 'EM-401-007', 'Tee', 1),
  ('tinaco', 'conexiones', 3, 'EM-429-007', 'Cople', 2),
  ('tinaco', 'conexiones', 4, 'EM-436-007', 'Adaptador macho', 2),
  ('tinaco', 'olvida', 1, 'EM-EZ20218L', 'Cemento para PVC', 1),
  ('tinaco', 'olvida', 2, 'EM-EZ21418L', 'Limpiador para PVC', 1),
  ('tinaco', 'olvida', 3, 'EM-143331', 'Cinta teflón', 1),

  ('calentador', 'principal', 1, null, 'Calentador', 1),
  ('calentador', 'principal', 2, null, 'Conector flexible para calentador', 2),
  ('calentador', 'principal', 3, null, 'Válvula de paso para agua caliente', 1),
  ('calentador', 'olvida', 1, 'EM-143331', 'Cinta teflón', 1),

  ('wc', 'principal', 1, null, 'WC', 1),
  ('wc', 'principal', 2, null, 'Llave angular ½"', 1),
  ('wc', 'principal', 3, null, 'Conector flexible para WC', 1),
  ('wc', 'principal', 4, null, 'Cuello de cera', 1),
  ('wc', 'olvida', 1, 'EM-ES65000', 'Cinta teflón', 1),

  ('lavabo', 'principal', 1, null, 'Lavabo', 1),
  ('lavabo', 'principal', 2, null, 'Mezcladora para lavabo', 1),
  ('lavabo', 'principal', 3, null, 'Llave angular ½"', 2),
  ('lavabo', 'principal', 4, null, 'Conector flexible para lavabo', 2),
  ('lavabo', 'principal', 5, null, 'Céspol para lavabo', 1),
  ('lavabo', 'olvida', 1, 'EM-ES65000', 'Cinta teflón', 1),

  ('bomba', 'principal', 1, null, 'Bomba presurizadora', 1),
  ('bomba', 'principal', 2, 'EM-QVC1007TSEG', 'Válvula de bola', 2),
  ('bomba', 'principal', 3, 'EM-457-007', 'Tuerca unión', 2),
  ('bomba', 'conexiones', 1, 'EM-436-007', 'Adaptador macho', 2),
  ('bomba', 'conexiones', 2, 'EM-406-007', 'Codo 90°', 4),
  ('bomba', 'olvida', 1, 'EM-EZ20218L', 'Cemento para PVC', 1),
  ('bomba', 'olvida', 2, 'EM-EZ21418L', 'Limpiador para PVC', 1),
  ('bomba', 'olvida', 3, 'EM-143331', 'Cinta teflón', 1),

  ('linea', 'principal', 1, 'EM-294075C', 'Tubo PVC cédula 40 (tramo de 6 m)', 2),
  ('linea', 'principal', 2, 'EM-QVC1007TSEG', 'Válvula de bola', 1),
  ('linea', 'conexiones', 1, 'EM-406-007', 'Codo 90°', 6),
  ('linea', 'conexiones', 2, 'EM-401-007', 'Tee', 2),
  ('linea', 'conexiones', 3, 'EM-429-007', 'Cople', 2),
  ('linea', 'conexiones', 4, 'EM-436-007', 'Adaptador macho', 2),
  ('linea', 'olvida', 1, 'EM-EZ20218L', 'Cemento para PVC', 1),
  ('linea', 'olvida', 2, 'EM-EZ21418L', 'Limpiador para PVC', 1),
  ('linea', 'olvida', 3, 'EM-143331', 'Cinta teflón', 1)
) as v(kit_id, grupo, orden, sku, descripcion, cantidad)
where not exists (select 1 from kit_renglones);
