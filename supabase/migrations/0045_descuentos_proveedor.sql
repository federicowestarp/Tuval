-- Descuento del proveedor por código (carta de descuentos de Emmsa: A, A2, C1, M…).
-- productos_proveedor.precio_lista = precio de la lista del proveedor (antes de IVA);
-- productos_proveedor.costo = lo que realmente nos cuesta = precio_lista × (1 − descuento de su código).
create table if not exists descuentos_proveedor (
  proveedor_id uuid not null references proveedores(id) on delete cascade,
  codigo text not null,
  descripcion text,
  descuento numeric(6,4) not null check (descuento >= 0 and descuento < 0.9),
  vigente_desde date,
  actualizado_en timestamptz not null default now(),
  primary key (proveedor_id, codigo)
);
alter table productos_proveedor add column if not exists precio_lista numeric(12,2);
