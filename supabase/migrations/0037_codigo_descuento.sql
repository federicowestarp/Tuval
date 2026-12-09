-- Código de descuento que el proveedor asigna a cada producto en su lista (Emmsa: A, A2, C1, G, H…). Dato interno.
alter table productos_proveedor add column if not exists codigo_descuento text;
