-- Tuval · aviso cuando el chofer corrige lo que la cámara leyó de la factura del proveedor.
-- correcciones_chofer: [{producto, leido, chofer}] de la última factura leída de foto; null si no corrigió nada.
-- correcciones_revisadas_en/por: la oficina marca el aviso como revisado y deja de salir en el tablero.
alter table ordenes_compra
  add column if not exists correcciones_chofer jsonb,
  add column if not exists correcciones_revisadas_en timestamptz,
  add column if not exists correcciones_revisadas_por uuid references usuarios_internos(id);
