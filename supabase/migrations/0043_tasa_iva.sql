-- IVA por producto. Default 16 %. Emmsa marca con sello «IVA 0%» productos de riego/agrícolas (tasa 0 %, LIVA art. 2-A).
-- 0.08 queda permitido para región fronteriza, aunque hoy no se usa.
alter table productos add column if not exists tasa_iva numeric(4,3) not null default 0.16;
do $$ begin
  alter table productos add constraint productos_tasa_iva_valida check (tasa_iva in (0, 0.08, 0.16));
exception when duplicate_object then null; end $$;
