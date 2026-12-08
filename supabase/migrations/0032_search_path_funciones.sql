-- Tuval · aviso de Supabase function_search_path_mutable
-- Fija el search_path de las funciones de los candados de caja (0016) para que no dependan del de la sesión.
alter function public.prohibir_cambios() set search_path = public;
alter function public.sobre_solo_apertura() set search_path = public;
