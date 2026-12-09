-- Lista de precios del proveedor (Emmsa): cantidad mínima de pedido (CMP) y vigencia de su costo.
alter table productos_proveedor add column if not exists cmp numeric;
alter table productos_proveedor add column if not exists vigente_desde date;

-- Marcas con su logo (Westlake, Cresco, NDS, Hayward…), para mostrarlo en la ficha del producto.
create table if not exists marcas (
  nombre text primary key,
  logo_url text,
  actualizado_en timestamptz not null default now()
);
alter table marcas enable row level security;
