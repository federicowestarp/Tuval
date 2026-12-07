-- Tuval · sistema de instalación del producto (PPR, Gas PE-AL-PE, CPVC CTS, Conduit…)
-- Une tubo, conexiones y herramienta del mismo sistema: así la tienda sugiere la herramienta
-- (termofusora, tijera, avellanador…) cuando el cliente lleva tubería de ese sistema, y sirve para armar paquetes.
alter table productos add column if not exists sistema text;
create index if not exists productos_sistema on productos (sistema) where sistema is not null;
