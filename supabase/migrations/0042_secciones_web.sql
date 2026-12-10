-- Qué secciones del catálogo (productos.sistema, p. ej. "SCI RED INTERIOR") se ven en la página web.
-- Todo sigue en el sistema (mostrador, cotizaciones, pedir con lista); una sección apagada solo deja de listarse en la tienda.
create table if not exists secciones_web (
  sistema text primary key,
  visible boolean not null default true,
  actualizado_en timestamptz not null default now()
);
