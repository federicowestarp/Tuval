-- De dónde salen los tiempos de la ruta: 'google' (manejo real con tráfico) o 'estimado' (línea recta × factor de calles).
alter table rutas add column if not exists tiempos_fuente text not null default 'estimado';
