{@config ttl = 600}

{ first_seen_start = param('first_seen_start', '2025-01-01T00:00:00-06:00') }
{ first_seen_end   = param('first_seen_end',   '2026-05-30T00:00:00-06:00') }
{ author = param('author', '') }
{ security = param('security', '') }
{ kind = param('kind', '') }

-- SSID más repetidos: nº de BSSID distintos y de celdas (~110 m) distintas donde se vieron.
SELECT
    ssid,
    COUNT(DISTINCT mac) AS qty_bssid,
    COUNT(DISTINCT (ROUND(current_latitude::numeric, 3), ROUND(current_longitude::numeric, 3))) AS qty_places
FROM wardriving_vendor
WHERE
    type = 'WIFI'
    AND (first_seen at time zone 'America/Mexico_City') BETWEEN ({ first_seen_start }::timestamptz at time zone 'America/Mexico_City')
                                                         AND ({ first_seen_end }::timestamptz at time zone 'America/Mexico_City')
    {#if param('author', false)}
        AND uploaded_by = { author }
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
    AND NULLIF(BTRIM(ssid), '') IS NOT NULL
    AND current_latitude IS NOT NULL AND NOT (current_latitude = 0 AND current_longitude = 0)
GROUP BY ssid
ORDER BY qty_places DESC, qty_bssid DESC
LIMIT 25;
