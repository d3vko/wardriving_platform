{@config ttl = 600}

{ first_seen_start = param('first_seen_start', '2025-01-01T00:00:00-06:00') }
{ first_seen_end   = param('first_seen_end',   '2026-05-30T00:00:00-06:00') }
{ author = param('author', '') }
{ security = param('security', '') }
{ ssid = param('ssid', '') }

-- Clasificación heurística del SSID (por patrones del nombre). El orden de los WHEN importa.
SELECT
    kind,
    COUNT(*) AS qty,
    ARRAY_TO_STRING((ARRAY_AGG(DISTINCT ssid))[1:5], ' · ') AS examples
FROM (
    SELECT ssid, ssid_kind(ssid) AS kind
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
) s
GROUP BY kind
ORDER BY qty DESC;
