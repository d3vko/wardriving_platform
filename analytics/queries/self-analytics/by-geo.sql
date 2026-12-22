{@config ttl = 600}

-- Geo classification (country, region = state/admin1, city) from wardriving_vendor.
-- Consumed by the frontend GeoHierarchyChart (fields: country, country_iso, region, city, qty_by_geo).
{ first_seen_start = param('first_seen_start', '2025-01-01T00:00:00-06:00') }
{ first_seen_end   = param('first_seen_end',   '2026-05-30T00:00:00-06:00') }

-- Autor (uploaded_by): opcional — si no se envía, el bloque AND se omite del SQL
{ author = param('author', '') }

SELECT
    -- País; si no se pudo clasificar se distingue la causa:
    --   'Sin ubicación'      = el punto no tiene coordenadas (GPS ausente / 0,0)
    --   'Fuera de cobertura' = hay coordenadas pero ningún polígono las contiene
    CASE
        WHEN NULLIF(country, '') IS NOT NULL THEN country
        WHEN current_latitude IS NULL OR current_longitude IS NULL
             OR (current_latitude = 0 AND current_longitude = 0) THEN 'Sin ubicación'
        ELSE 'Fuera de cobertura'
    END AS country,
    COALESCE(NULLIF(country_iso, ''), '')       AS country_iso,
    COALESCE(NULLIF(region, ''), 'Unknown')     AS region,
    COALESCE(NULLIF(city, ''), 'Unknown')       AS city,
    COUNT(*) AS qty_by_geo
FROM wardriving_vendor
WHERE
    (first_seen at time zone 'America/Mexico_City') BETWEEN ({ first_seen_start }::timestamptz at time zone 'America/Mexico_City')
                                                     AND ({ first_seen_end }::timestamptz at time zone 'America/Mexico_City')

    {#if param('author', false)}
        AND uploaded_by = { author }
    {/if}

GROUP BY 1, 2, 3, 4
ORDER BY qty_by_geo DESC
LIMIT 500;
