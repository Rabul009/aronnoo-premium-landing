-- Remove legacy public-role duplicates. The canonical media read policy is
-- storage_public_media_select; writes remain authenticated-admin-only and
-- scoped to products/ or categories/ object prefixes.
DROP POLICY IF EXISTS storage_public_product_read ON storage.objects;
DROP POLICY IF EXISTS storage_public_upload_read ON storage.objects;
