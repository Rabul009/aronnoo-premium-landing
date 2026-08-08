UPDATE storage.buckets
SET cors_rules = '[{"allowedOrigins":["http://127.0.0.1:8083","http://localhost:8083","https://aronnoo.store","https://www.aronnoo.store"],"allowedMethods":["GET","POST","PUT","DELETE","HEAD","OPTIONS"],"allowedHeaders":["authorization","content-type","x-client-info"],"exposeHeaders":["etag"],"maxAgeSeconds":3600}]'::jsonb
WHERE name IN ('uploads', 'products', 'product_media');
