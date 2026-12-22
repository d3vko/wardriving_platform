{@config ttl = 600}

{ first_seen_start = param('first_seen_start', '2025-01-01T00:00:00-06:00') }
{ first_seen_end   = param('first_seen_end',   '2026-05-30T00:00:00-06:00') }
{ author = param('author', '') }
{ ssid = param('ssid', '') }
{ kind = param('kind', '') }

-- Redes de interés: abiertas, WEP y WPA (legado), con ubicación.
{ security = param('security', '') }
SELECT *
FROM (
    SELECT
        NULLIF(BTRIM(ssid), '') AS ssid,
        mac,
        vendor,
        CASE
            WHEN auth_mode ILIKE '%SAE%' THEN 'WPA3'
            WHEN auth_mode ILIKE '%OWE%' THEN 'OWE (abierta cifrada)'
            WHEN auth_mode ILIKE '%EAP%' THEN 'Enterprise (802.1X)'
            WHEN auth_mode ILIKE 'WEP%' THEN 'WEP'
            WHEN auth_mode ILIKE 'WPA2%' OR auth_mode ILIKE 'RSN%' THEN 'WPA2'
            WHEN auth_mode ILIKE 'WPA%' THEN 'WPA'
            ELSE 'Abierta'
        END AS security,
        auth_mode,
        channel,
        rssi,
        current_latitude AS lat,
        current_longitude AS lon,
        city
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
) s
WHERE
    {#if param('security', false)}
        security = { security }
    {:else}
        security IN ('Abierta', 'WEP', 'WPA')
    {/if}
ORDER BY CASE security WHEN 'WEP' THEN 0 WHEN 'Abierta' THEN 1 ELSE 2 END, rssi DESC NULLS LAST
LIMIT 300;
