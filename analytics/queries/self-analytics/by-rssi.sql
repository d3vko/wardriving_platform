{@config ttl = 600}

{ first_seen_start = param('first_seen_start', '2025-01-01T00:00:00-06:00') }
{ first_seen_end   = param('first_seen_end',   '2026-05-30T00:00:00-06:00') }
{ author = param('author', '') }
{ security = param('security', '') }
{ ssid = param('ssid', '') }
{ kind = param('kind', '') }

-- RSSI en cubetas de 10 dBm; se ignoran valores sin medición (>= 0 o nulos).
SELECT (FLOOR(rssi / 10.0) * 10)::int AS bucket, COUNT(*) AS qty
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
    AND rssi IS NOT NULL AND rssi < 0
GROUP BY 1
ORDER BY 1;
