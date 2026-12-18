-- Surtido en sucursal: ruta del bodeguero (docs/marca/SURTIDO.md).
-- La ruta sale de ordenar bien: zona → peso → secuencia. Los parámetros quedan vacíos hasta que Dirección los defina.

-- Ubicaciones: zona y activo. La secuencia de recorrido es la columna `orden` (0020).
alter table ubicaciones add column if not exists zona text not null default 'bodega';
alter table ubicaciones drop constraint if exists ubicaciones_zona_check;
alter table ubicaciones add constraint ubicaciones_zona_check check (zona in ('bodega', 'anden_tubo', 'autoservicio'));
alter table ubicaciones add column if not exists activo boolean not null default true;

-- Producto: clase de peso (la captura el encargado) y rotación A/B/C (calculada con las ventas).
alter table productos add column if not exists peso_clase text;
alter table productos drop constraint if exists productos_peso_clase_check;
alter table productos add constraint productos_peso_clase_check check (peso_clase in ('pesado', 'normal', 'tubo'));
alter table productos add column if not exists rotacion_clase text;
alter table productos drop constraint if exists productos_rotacion_clase_check;
alter table productos add constraint productos_rotacion_clase_check check (rotacion_clase in ('A', 'B', 'C'));
alter table productos add column if not exists rotacion_calculada_en timestamptz;

-- Ubicaciones de reserva (la principal sigue en existencias.ubicacion_id).
create table if not exists ubicaciones_reserva (
  producto_id uuid not null references productos(id) on delete cascade,
  ubicacion_id uuid not null references ubicaciones(id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (producto_id, ubicacion_id)
);

-- Ningún producto cambia de lugar sin registrarse.
create table if not exists cambios_ubicacion (
  id bigint generated always as identity primary key,
  producto_id uuid not null references productos(id) on delete cascade,
  almacen_id uuid not null references almacenes(id),
  de_ubicacion uuid references ubicaciones(id) on delete set null,
  a_ubicacion uuid references ubicaciones(id) on delete set null,
  motivo text,
  usuario_id uuid references usuarios_internos(id),
  creado_en timestamptz not null default now()
);
create index if not exists cambios_ubicacion_fecha on cambios_ubicacion (almacen_id, creado_en desc);

-- Recorrido de surtido (pick task): uno o varios pedidos, cada uno en su caja.
create table if not exists tareas_surtido (
  id uuid primary key default gen_random_uuid(),
  almacen_id uuid not null references almacenes(id),
  bodeguero_id uuid references usuarios_internos(id),
  estado text not null default 'en_curso' check (estado in ('en_curso', 'cerrada', 'cancelada')),
  aceptada_en timestamptz not null default now(),
  cerrada_en timestamptz
);
create index if not exists tareas_surtido_abiertas on tareas_surtido (almacen_id) where estado = 'en_curso';

alter table pedidos add column if not exists tarea_surtido_id uuid references tareas_surtido(id);
alter table pedidos add column if not exists caja_surtido smallint;
alter table pedidos add column if not exists error_surtido_en timestamptz;
alter table pedidos add column if not exists error_surtido_nota text;

-- Faltantes ("No está"): cuánto no se encontró y si el mostrador ya lo atendió con el cliente.
alter table pedido_partidas add column if not exists cantidad_faltante numeric not null default 0;
alter table pedido_partidas add column if not exists faltante_en timestamptz;
alter table pedido_partidas add column if not exists faltante_por uuid references usuarios_internos(id);
alter table pedido_partidas add column if not exists faltante_atendido_en timestamptz;

-- Lecturas que no coincidieron (para revisar etiquetas y acomodo).
alter table tareas_surtido add column if not exists lecturas_erroneas int not null default 0;

-- Parámetros sin valor: se capturan en /interno/surtido. Mientras estén vacíos, esa función queda apagada.
alter table parametros_operacion alter column valor drop not null;
insert into parametros_operacion (clave, valor, descripcion, supuesto) values
  ('surtido_meta_min', null, 'Meta de tiempo de surtido, de aceptar a cerrar (minutos)', true),
  ('surtido_ventana_batch_seg', null, 'Pedidos que llegan con menos de estos segundos de diferencia se surten en una sola vuelta', true),
  ('surtido_max_partidas_batch', null, 'Máximo de partidas en una vuelta con varios pedidos', true),
  ('surtido_dias_rotacion', null, 'Días de ventas para calcular la rotación A/B/C', true),
  ('surtido_periodo_reacomodo_dias', null, 'Cada cuántos días se revisa el acomodo por rotación', true)
on conflict (clave) do nothing;

do $$
declare t text;
begin
  foreach t in array array['ubicaciones_reserva', 'cambios_ubicacion', 'tareas_surtido'] loop
    execute format('alter table %I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on %I from anon, authenticated', t); end if;
  end loop;
end $$;
