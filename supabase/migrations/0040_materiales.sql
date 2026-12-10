-- Material al que pertenece cada producto (PVC, CPVC, cobre…). Sirve para filtrar herramienta y consumibles por material
-- y para sugerir la herramienta del mismo material que la tubería o conexión ("Para instalarlo").
alter table productos add column if not exists materiales text[] not null default '{}';
create index if not exists productos_materiales on productos using gin (materiales);
