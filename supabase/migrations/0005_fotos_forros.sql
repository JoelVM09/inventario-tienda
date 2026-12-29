-- Fotos de la biblioteca de forros. La carpeta es publica porque el catalogo las enseña a los clientes, que no tienen cuenta.
-- Solo quien puede editar el inventario las sube o las borra.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('forros', 'forros', true, 524288, array['image/jpeg']);
create policy "forros: ver lista" on storage.objects for select to authenticated using (bucket_id = 'forros' and (select private.puedo('editar')));
create policy "forros: subir" on storage.objects for insert to authenticated with check (bucket_id = 'forros' and (select private.puedo('editar')));
create policy "forros: borrar" on storage.objects for delete to authenticated using (bucket_id = 'forros' and (select private.puedo('editar')));
