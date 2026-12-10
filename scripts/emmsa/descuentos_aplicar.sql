-- Aplica la carta de descuentos del proveedor: costo = precio_lista × (1 − descuento de su código).
-- Los % viven en la tabla descuentos_proveedor (se capturan aparte; no se guardan en el repositorio).
-- Seguro de correr varias veces. Después, recalcular precios.
-- Primera vez: lo que hoy está en costo es el precio de lista.
update productos_proveedor set precio_lista = costo where precio_lista is null and costo is not null
  and proveedor_id = (select id from proveedores where nombre ilike 'emmsa%' order by id limit 1);
with r as (
  update productos_proveedor pp set costo = round(pp.precio_lista * (1 - coalesce(d.descuento, 0)), 2), actualizado_en = now()
  from productos_proveedor x left join descuentos_proveedor d on d.proveedor_id = x.proveedor_id and d.codigo = x.codigo_descuento
  where pp.producto_id = x.producto_id and pp.proveedor_id = x.proveedor_id and x.proveedor_id = (select id from proveedores where nombre ilike 'emmsa%' order by id limit 1)
    and x.precio_lista is not null and pp.costo is distinct from round(x.precio_lista * (1 - coalesce(d.descuento, 0)), 2)
  returning 1)
select count(*) costos_actualizados from r;
