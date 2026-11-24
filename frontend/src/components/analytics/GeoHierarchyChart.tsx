import { useMemo } from 'react'
import { Tooltip, Typography } from 'antd'
import { RF_VILLAGE } from '@/theme'
import { useThemeMode } from '@/context/ThemeModeContext'
import type { AnalyticsRow } from '@/api/analytics'

interface RegionNode {
  name: string
  total: number
  color: string
  cities: { name: string; value: number }[]
}

const REGION_COLORS: Record<string, string> = {
  'Ciudad de México': '#88BF4D',
  México: '#A989C5',
  Texas: '#7172AD',
  Yucatán: '#F9D45C',
  Jalisco: '#F2A86F',
  'Nuevo León': '#EF8C8C',
  Lima: '#E75454',
  Puebla: '#98D9D9',
  Callao: '#69C8C8',
  Unknown: '#F7C41F',
  'Ciudad Autónoma de Buenos Aires': '#A989C5',
  Querétaro: '#F9D45C',
  'Quintana Roo': '#F2A86F',
  Hidalgo: '#ED8535',
  Aguascalientes: '#7172AD',
}

const FALLBACK_COLORS = [
  '#88BF4D',
  '#A989C5',
  '#7172AD',
  '#F9D45C',
  '#F2A86F',
  '#EF8C8C',
  '#E75454',
  '#98D9D9',
  '#69C8C8',
  '#ED8535',
  '#F7C41F',
]

function formatNumber(v: number): string {
  return new Intl.NumberFormat().format(v)
}

export function GeoHierarchyChart({ rows }: { rows: AnalyticsRow[] }) {
  const { isDarkMode } = useThemeMode()

  const { regions, grandTotal } = useMemo(() => {
    const byRegion = new Map<string, RegionNode>()
    let total = 0

    for (const r of rows) {
      const region = String(r.region ?? 'Unknown')
      const city = String(r.city ?? 'Unknown')
      const qty = Number(r.qty_by_geo ?? 0)
      total += qty

      let node = byRegion.get(region)
      if (!node) {
        node = {
          name: region,
          total: 0,
          color: REGION_COLORS[region] ?? '',
          cities: [],
        }
        byRegion.set(region, node)
      }
      node.total += qty
      const existing = node.cities.find((c) => c.name === city)
      if (existing) existing.value += qty
      else node.cities.push({ name: city, value: qty })
    }

    const sorted = [...byRegion.values()].sort((a, b) => b.total - a.total)
    sorted.forEach((node, i) => {
      if (!node.color) node.color = FALLBACK_COLORS[i % FALLBACK_COLORS.length]
      node.cities.sort((a, b) => b.value - a.value)
    })

    return { regions: sorted, grandTotal: total }
  }, [rows])

  const textColor = isDarkMode ? RF_VILLAGE.textSecondary : '#434343'
  const cellText = isDarkMode ? '#0B0B0D' : '#16141C'

  if (grandTotal === 0) {
    return (
      <Typography.Paragraph type="secondary" style={{ textAlign: 'center' }}>
        Sin datos
      </Typography.Paragraph>
    )
  }

  return (
    <div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {formatNumber(grandTotal)} Total
      </Typography.Text>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 4,
          marginTop: 8,
          minHeight: 260,
        }}
      >
        {regions.map((region) => {
          const regionPct = (region.total / grandTotal) * 100
          return (
            <div
              key={region.name}
              style={{
                flexGrow: region.total,
                flexBasis: 0,
                minWidth: 140,
                background: region.color,
                borderRadius: 6,
                border: `1px solid ${isDarkMode ? RF_VILLAGE.bgLayout : '#fff'}`,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  padding: '4px 8px',
                  fontSize: 12,
                  fontWeight: 700,
                  color: cellText,
                  borderBottom: `1px solid ${isDarkMode ? RF_VILLAGE.bgLayout : '#fff'}`,
                }}
              >
                {region.name} {formatNumber(region.total)} ({regionPct.toFixed(2)}%)
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 2,
                  padding: 4,
                  flex: 1,
                }}
              >
                {region.cities.map((city) => {
                  const cityPct = (city.value / grandTotal) * 100
                  return (
                    <Tooltip
                      key={city.name}
                      title={`${city.name}: ${formatNumber(city.value)} (${cityPct.toFixed(4)}%)`}
                    >
                      <div
                        style={{
                          flexGrow: city.value,
                          flexBasis: 0,
                          minWidth: 72,
                          background: isDarkMode
                            ? 'rgba(11, 11, 13, 0.22)'
                            : 'rgba(255, 255, 255, 0.35)',
                          border: `1px solid ${isDarkMode ? RF_VILLAGE.bgLayout : '#fff'}`,
                          borderRadius: 4,
                          padding: '2px 6px',
                          fontSize: 11,
                          lineHeight: 1.2,
                          color: cellText,
                          overflow: 'hidden',
                        }}
                      >
                        <div style={{ fontWeight: 600, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          {city.name}
                        </div>
                        <div>
                          {formatNumber(city.value)} ({cityPct.toFixed(2)}%)
                        </div>
                      </div>
                    </Tooltip>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
      <Typography.Text type="secondary" style={{ fontSize: 11, color: textColor }}>
        Agregado por región y ciudad a partir de la clasificación geográfica.
      </Typography.Text>
    </div>
  )
}
