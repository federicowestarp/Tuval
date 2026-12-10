-- Publicación por artículo en tuval.mx. Se ve en la web si su sección está encendida (secciones_web) Y el artículo está publicado.
-- Apagar un artículo no lo saca del sistema: mostrador, cotizaciones y pedir con lista lo siguen encontrando.
alter table productos add column if not exists en_web boolean not null default true;
