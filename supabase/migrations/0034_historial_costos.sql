-- Tuval · historial del costo de adquisición por producto y proveedor
-- Un renglón cada vez que cambia el costo en productos_proveedor, venga de donde venga
-- (lista de precios importada, factura del proveedor, alta en inventario). Sirve para ver cuánto ha subido cada producto.
create table if not exists costos_historial (
  id bigint generated always as identity primary key,
  producto_id uuid not null references productos(id) on delete cascade,
  proveedor_id uuid not null references proveedores(id) on delete cascade,
  costo numeric(12,2) not null,
  costo_anterior numeric(12,2),
  registrado_en timestamptz not null default now()
);
create index if not exists costos_historial_producto on costos_historial (producto_id, registrado_en desc);
create index if not exists costos_historial_fecha on costos_historial (registrado_en desc);
alter table costos_historial enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on costos_historial from anon, authenticated;
  end if;
end $$;

create or replace function registrar_costo() returns trigger language plpgsql set search_path = public as $$
begin
  if new.costo is not null and new.costo > 0 and (tg_op = 'INSERT' or new.costo is distinct from old.costo) then
    insert into costos_historial (producto_id, proveedor_id, costo, costo_anterior)
    values (new.producto_id, new.proveedor_id, new.costo, case when tg_op = 'UPDATE' then old.costo end);
  end if;
  return new;
end $$;

drop trigger if exists productos_proveedor_costo on productos_proveedor;
create trigger productos_proveedor_costo after insert or update of costo on productos_proveedor
  for each row execute function registrar_costo();

-- Punto de partida: el costo que hay hoy, con la fecha en que se actualizó por última vez.
insert into costos_historial (producto_id, proveedor_id, costo, registrado_en)
select pp.producto_id, pp.proveedor_id, pp.costo, pp.actualizado_en
from productos_proveedor pp
where pp.costo > 0 and not exists (select 1 from costos_historial h where h.producto_id = pp.producto_id and h.proveedor_id = pp.proveedor_id);
