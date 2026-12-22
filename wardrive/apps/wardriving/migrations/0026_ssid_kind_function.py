from django.db import migrations

# Clasificación heurística del SSID por patrones del nombre. Se usa desde las
# consultas de analytics (Explorer) para agrupar y filtrar por "tipo de red".
# El orden de los WHEN importa: gana la primera regla que coincide.
SSID_KIND_SQL = r"""
CREATE OR REPLACE FUNCTION ssid_kind(ssid text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
    SELECT CASE
        WHEN NULLIF(BTRIM(ssid), '') IS NULL THEN 'Oculta'
        WHEN ssid ~* '^[a-f0-9]{16,}$' THEN 'Nombre generado (hash)'
        WHEN ssid ~* '(^|[^a-z])(iphone|androidap|galaxy|redmi|xiaomi|poco [a-z]|pixel|oneplus|motorola|moto [a-z]|oppo|realme)' THEN 'Móvil (hotspot personal)'
        WHEN ssid ~* '^(byd|tesla|mazda|audi|bmw|mercedes|volkswagen|kia|hyundai|toyota|nissan|chevrolet|ford|jeep|carplay)' THEN 'Vehículo'
        WHEN ssid ~* '(^direct-|laserjet|deskjet|officejet|epson|canon|brother|printer|chromecast|roku|smart ?tv|^tv|tizen|alexa|camera|^cam[-_]|tuya|smartlife|shelly|^esp[-_])' THEN 'Dispositivo / IoT'
        WHEN ssid ~* '(internet para todos|gratis|free ?wi|p[uú]blic|teleurban|club_totalplay|wifi ?cdmx|cdmx-)' THEN 'Pública / gratuita'
        WHEN ssid ~* '(hotel|suites|hostal|resort|barcelo|huesped|invitado|guest|visitor|residentes)' THEN 'Hotel / invitados'
        WHEN ssid ~* '(admin|staff|operaci|oficina|office|interno|eventos|empresa|corp|universidad|^uin_|escuela|school|colegio|^sg[a-z]{2,}|^psol|^pbau|^dgcs|^fb)' THEN 'Institución / empresa'
        WHEN ssid ~* '(caf[eé]|restaurant|plaza|starbucks|mcdonald|oxxo|walmart|liverpool|tienda|store|mall|banco|hospital)' THEN 'Comercio'
        WHEN ssid ~* '(infinitum|telmex|totalplay|izzi|megacable|axtel|telcel|movistar|bait|dish|xtremo|huawei|tp-?link|mercusys|netgear|linksys|tenda|dlink|d-link|^wifi[-_]|^mi-)' THEN 'Doméstica / ISP'
        ELSE 'Otra'
    END
$fn$;
"""


class Migration(migrations.Migration):
    dependencies = [
        ("wardriving", "0025_ltewardriving_region_wardriving_region"),
    ]

    operations = [
        migrations.RunSQL(
            SSID_KIND_SQL,
            reverse_sql="DROP FUNCTION IF EXISTS ssid_kind(text);",
        ),
    ]
