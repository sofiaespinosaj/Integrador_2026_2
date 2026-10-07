-- ============================================================
-- HU09 · MIGRACIÓN 4b de 4 · anon sin acceso a servicios ni historial_estados   (NO EJECUTADA)
-- SOLO si M4b-precondicion-anon-solo-lectura.sql devolvió "puede_ejecutarse_m4b": true y el código no usa anon ahí
-- (revisado el 2026-10-07: la app no lee tablas directo; el backend usa la llave de servicio; las pruebas RLS que usan la
-- llave pública sin sesión esperan «sin acceso», que ahora llegará como error 42501 en vez de lista vacía).
-- Hoy anon tiene SELECT, INSERT, UPDATE, DELETE y TRUNCATE; solo RLS lo frena. authenticated no cambia.
-- ============================================================
begin;
revoke all on table public.servicios from anon;
revoke all on table public.historial_estados from anon;
commit;
