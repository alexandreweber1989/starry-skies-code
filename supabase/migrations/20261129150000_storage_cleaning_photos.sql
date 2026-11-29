-- Bucket próprio para as fotos da Faxina (antes/depois de cada tarefa).
-- Antes elas iam para kids-documents-v2, que é privado e só aceita gravação de
-- líderes do Kids: o responsável pela escala não conseguia enviar, e o link
-- público salvo no banco não abria.
--
-- Caminho dos arquivos: <schedule_id>/<task_id>/<before|after>_<id>.<ext>
-- As regras espelham as de public.cleaning_photos: qualquer membro logado vê;
-- só admin_geral ou o responsável pela escala envia e apaga.
-- Idempotente.

INSERT INTO storage.buckets (id, name, public)
VALUES ('cleaning-photos', 'cleaning-photos', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "cleaning_photos_read_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "cleaning_photos_insert_responsavel" ON storage.objects;
DROP POLICY IF EXISTS "cleaning_photos_delete_responsavel" ON storage.objects;

CREATE POLICY "cleaning_photos_read_authenticated" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'cleaning-photos');

CREATE POLICY "cleaning_photos_insert_responsavel" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'cleaning-photos'
    AND EXISTS (
      SELECT 1 FROM public.cleaning_schedules s
      WHERE s.id::text = (storage.foldername(name))[1]
        AND (public.has_role(auth.uid(), 'admin_geral') OR s.responsible_id = auth.uid())
    )
  );

CREATE POLICY "cleaning_photos_delete_responsavel" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'cleaning-photos'
    AND EXISTS (
      SELECT 1 FROM public.cleaning_schedules s
      WHERE s.id::text = (storage.foldername(name))[1]
        AND (public.has_role(auth.uid(), 'admin_geral') OR s.responsible_id = auth.uid())
    )
  );
