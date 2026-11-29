-- Recria no projeto próprio (iba-atos-producao) os 5 buckets que o app usa e que
-- não vieram na migração da Lovable: 4 deles tinham sido criados pelo painel e o
-- schema consolidado não os trazia. Sem eles, todo upload/leitura nesses fluxos
-- falha com "Bucket not found".
--
-- As policies reproduzem as das migrations originais:
--   20260731103932 (event-arts), 20260804042618 (kids-photos),
--   20260813045135 (kids-documents-v2), 20260813100000 (sermon-arts),
--   20260816214851 (store-assets).
-- Idempotente: pode rodar de novo sem duplicar nada.

-- ---------- Buckets ----------
-- Públicos: o app monta a URL direta (getPublicUrl).
-- Privados: o app usa URL assinada (fotos de crianças, artes de evento) ou são
-- documentos de visitantes do Kids, que não podem ficar abertos.
INSERT INTO storage.buckets (id, name, public) VALUES
  ('sermon-arts',       'sermon-arts',       true),
  ('store-assets',      'store-assets',      true),
  ('event-arts',        'event-arts',        false),
  ('kids-photos',       'kids-photos',       false),
  ('kids-documents-v2', 'kids-documents-v2', false)
ON CONFLICT (id) DO NOTHING;

-- ---------- event-arts ----------
DROP POLICY IF EXISTS "event_arts_read_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "event_arts_insert_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "event_arts_update_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "event_arts_delete_authenticated" ON storage.objects;
CREATE POLICY "event_arts_read_authenticated" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'event-arts');
CREATE POLICY "event_arts_insert_authenticated" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'event-arts');
CREATE POLICY "event_arts_update_authenticated" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'event-arts') WITH CHECK (bucket_id = 'event-arts');
CREATE POLICY "event_arts_delete_authenticated" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'event-arts');

-- ---------- kids-photos ----------
DROP POLICY IF EXISTS "kids photos are viewable by authenticated users" ON storage.objects;
DROP POLICY IF EXISTS "kids admins can upload kids photos" ON storage.objects;
DROP POLICY IF EXISTS "kids admins can update kids photos" ON storage.objects;
DROP POLICY IF EXISTS "kids admins can delete kids photos" ON storage.objects;
CREATE POLICY "kids photos are viewable by authenticated users" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'kids-photos');
CREATE POLICY "kids admins can upload kids photos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'kids-photos' AND public.is_kids_admin(auth.uid()));
CREATE POLICY "kids admins can update kids photos" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'kids-photos' AND public.is_kids_admin(auth.uid()))
  WITH CHECK (bucket_id = 'kids-photos' AND public.is_kids_admin(auth.uid()));
CREATE POLICY "kids admins can delete kids photos" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'kids-photos' AND public.is_kids_admin(auth.uid()));

-- ---------- kids-documents-v2 ----------
DROP POLICY IF EXISTS "Líderes Kids podem ver documentos" ON storage.objects;
DROP POLICY IF EXISTS "Líderes Kids podem gerenciar documentos" ON storage.objects;
DROP POLICY IF EXISTS "Visitantes podem fazer upload de documentos" ON storage.objects;
CREATE POLICY "Líderes Kids podem ver documentos" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'kids-documents-v2'
         AND (public.has_role(auth.uid(), 'admin_geral') OR public.has_role(auth.uid(), 'admin_kids')));
CREATE POLICY "Líderes Kids podem gerenciar documentos" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'kids-documents-v2'
         AND (public.has_role(auth.uid(), 'admin_geral') OR public.has_role(auth.uid(), 'admin_kids')))
  WITH CHECK (bucket_id = 'kids-documents-v2'
         AND (public.has_role(auth.uid(), 'admin_geral') OR public.has_role(auth.uid(), 'admin_kids')));
-- Visitante (sem login) só envia, e só dentro de visitors/.
CREATE POLICY "Visitantes podem fazer upload de documentos" ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (bucket_id = 'kids-documents-v2' AND (storage.foldername(name))[1] = 'visitors');

-- ---------- sermon-arts ----------
DROP POLICY IF EXISTS "sermon_arts_read_public" ON storage.objects;
DROP POLICY IF EXISTS "sermon_arts_insert_auth" ON storage.objects;
DROP POLICY IF EXISTS "sermon_arts_update_auth" ON storage.objects;
DROP POLICY IF EXISTS "sermon_arts_delete_auth" ON storage.objects;
CREATE POLICY "sermon_arts_read_public" ON storage.objects
  FOR SELECT USING (bucket_id = 'sermon-arts');
CREATE POLICY "sermon_arts_insert_auth" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'sermon-arts');
CREATE POLICY "sermon_arts_update_auth" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'sermon-arts') WITH CHECK (bucket_id = 'sermon-arts');
CREATE POLICY "sermon_arts_delete_auth" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'sermon-arts');

-- ---------- store-assets ----------
DROP POLICY IF EXISTS "Public Read Access" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Upload Access" ON storage.objects;
DROP POLICY IF EXISTS "Admin Delete Access" ON storage.objects;
CREATE POLICY "Public Read Access" ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'store-assets');
CREATE POLICY "Authenticated Upload Access" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'store-assets');
CREATE POLICY "Admin Delete Access" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'store-assets' AND public.has_role(auth.uid(), 'admin_geral'));
