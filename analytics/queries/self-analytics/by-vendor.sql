{@config ttl = 600}

{ first_seen_start = param('first_seen_start', '2025-01-01T00:00:00-06:00') }
{ first_seen_end   = param('first_seen_end',   '2026-05-30T00:00:00-06:00') }
{ author = param('author', '') }

SELECT
    -- Fabricante normalizado: sin puntuación/espacios finales ("Inc" = "Inc.").
    -- Si no hay fabricante y el bit "localmente administrada" de la MAC está
    -- activo (2º dígito hex del 1er octeto = 2, 6, A o E) es una MAC aleatoria/privada.
    CASE
        WHEN vendor = 'Not found yet' AND UPPER(SUBSTRING(mac FROM 2 FOR 1)) IN ('2', '6', 'A', 'E')
            THEN 'MAC aleatoria (privada)'
        WHEN vendor = 'Not found yet' THEN 'No encontrado en IEEE'
        ELSE REGEXP_REPLACE(BTRIM(vendor), '[[:space:].,]+$', '')
    END AS vendor,
    COUNT(*) AS qty_by_vendor
FROM wardriving_vendor
WHERE
    (first_seen at time zone 'America/Mexico_City') BETWEEN ({ first_seen_start }::timestamptz at time zone 'America/Mexico_City')
                                                     AND ({ first_seen_end }::timestamptz at time zone 'America/Mexico_City')

    {#if param('author', false)}
        AND uploaded_by = { author }
    {/if}

GROUP BY 1
ORDER BY qty_by_vendor DESC
LIMIT 15;
