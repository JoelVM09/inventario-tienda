-- Fotos de reparaciones: una carpeta privada. Solo entra quien trabaja con reparaciones.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']);
create policy "fotos: ver" on storage.objects for select to authenticated using (bucket_id = 'fotos' and (select private.puedo('reparaciones')));
create policy "fotos: subir" on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and (select private.puedo('reparaciones')));
