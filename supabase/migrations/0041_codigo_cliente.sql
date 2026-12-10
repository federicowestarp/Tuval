-- Código privado de cliente para comprar en línea con su lista de precios (plomero, constructora).
-- Se valida junto con su celular registrado; un código compartido no sirve con otro celular.
alter table clientes add column if not exists codigo_precio text unique;
