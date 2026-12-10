-- Descuento por volumen: puntos de margen que se bajan según el monto del pedido (sin IVA), con piso de margen.
alter table listas_precio add column if not exists vol1_desde numeric;
alter table listas_precio add column if not exists vol1_puntos numeric;
alter table listas_precio add column if not exists vol2_desde numeric;
alter table listas_precio add column if not exists vol2_puntos numeric;
alter table listas_precio add column if not exists manual_desde numeric;
alter table listas_precio add column if not exists margen_piso numeric;

update listas_precio set vol1_desde = 20000, vol1_puntos = 0.02, vol2_desde = 60000, vol2_puntos = 0.04, manual_desde = 150000, margen_piso = 0.20
where nombre = 'Plomero / Contratista' and vol1_desde is null;
update listas_precio set vol1_desde = 40000, vol1_puntos = 0.02, vol2_desde = 120000, vol2_puntos = 0.04, manual_desde = 300000, margen_piso = 0.20
where nombre = 'Obra / Constructora' and vol1_desde is null;
