{@config ttl = 600}

{ first_seen_start = param('first_seen_start', '2025-01-01T00:00:00-06:00') }
{ first_seen_end   = param('first_seen_end',   '2026-05-30T00:00:00-06:00') }
{ author = param('author', '') }
{ security = param('security', '') }
{ ssid = param('ssid', '') }
{ kind = param('kind', '') }

-- Celdas de ~55 m por fabricante (top 8 identificados + MAC aleatorias), para capas en el mapa.
WITH base AS (
    SELECT
        CASE
            WHEN vendor = 'Not found yet' AND UPPER(SUBSTRING(mac FROM 2 FOR 1)) IN ('2', '6', 'A', 'E') THEN 'MAC aleatoria (privada)'
            WHEN vendor = 'Not found yet' THEN NULL
            ELSE REGEXP_REPLACE(BTRIM(vendor), '[[:space:].,]+$', '')
        END AS label,
        current_latitude AS lat,
        current_longitude AS lon
    FROM wardriving_vendor
    WHERE
    type = 'WIFI'
    AND (first_seen at time zone 'America/Mexico_City') BETWEEN ({ first_seen_start }::timestamptz at time zone 'America/Mexico_City')
                                                         AND ({ first_seen_end }::timestamptz at time zone 'America/Mexico_City')
    {#if param('author', false)}
        AND uploaded_by = { author }
    {/if}
    {#if param('ssid', false)}
        AND ssid = { ssid }
    {/if}
    {#if param('kind', false)}
        AND ssid_kind(ssid) = { kind }
    {/if}
    {#if param('security', false)}
        AND (CASE
            WHEN auth_mode ILIKE '%SAE%' THEN 'WPA3'
            WHEN auth_mode ILIKE '%OWE%' THEN 'OWE (abierta cifrada)'
            WHEN auth_mode ILIKE '%EAP%' THEN 'Enterprise (802.1X)'
            WHEN auth_mode ILIKE 'WEP%' THEN 'WEP'
            WHEN auth_mode ILIKE 'WPA2%' OR auth_mode ILIKE 'RSN%' THEN 'WPA2'
            WHEN auth_mode ILIKE 'WPA%' THEN 'WPA'
            ELSE 'Abierta'
        END) = { security }
    {/if}
        AND current_latitude IS NOT NULL AND current_longitude IS NOT NULL
        AND NOT (current_latitude = 0 AND current_longitude = 0)
),
top_vendors AS (
    SELECT label FROM base
    WHERE label IS NOT NULL AND label <> 'MAC aleatoria (privada)'
    GROUP BY label
    ORDER BY COUNT(*) DESC
    LIMIT 8
)
SELECT
    label AS vendor,
    ROUND(AVG(lat)::numeric, 5) AS lat,
    ROUND(AVG(lon)::numeric, 5) AS lon,
    COUNT(*) AS qty
FROM base
WHERE label IN (SELECT label FROM top_vendors) OR label = 'MAC aleatoria (privada)'
GROUP BY label, ROUND(lat::numeric / 0.0005), ROUND(lon::numeric / 0.0005)
ORDER BY qty DESC
LIMIT 6000;
