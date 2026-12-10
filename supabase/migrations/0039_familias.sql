-- Familia: las medidas de un mismo artículo (p. ej. cemento transparente 118 ml, 236 ml, 473 ml) se muestran en una sola tarjeta.
alter table productos add column if not exists familia text;
alter table productos add column if not exists familia_orden int;
create index if not exists productos_familia_idx on productos (familia) where familia is not null;
