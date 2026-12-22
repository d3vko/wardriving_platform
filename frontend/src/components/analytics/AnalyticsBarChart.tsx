import { useMemo, useState } from 'react'
import { Button, Space, Typography } from 'antd'
import { BarChart } from '@mui/x-charts/BarChart'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { RF_VILLAGE } from '@/theme'
import { useThemeMode } from '@/context/ThemeModeContext'

export interface AnalyticsChartDatum extends Record<string, string | number> {
  label: string
  value: number
}

const DEFAULT_VISIBLE = 15
const ROW_HEIGHT = 28
const MIN_HEIGHT = 280
const MAX_HEIGHT = 720

function formatValue(v: number | null): string {
  if (v == null) return '0'
  return new Intl.NumberFormat().format(v)
}

export function AnalyticsBarChart({
  data,
  keepOrder = false,
}: {
  data: AnalyticsChartDatum[]
  /** Respeta el orden recibido (series temporales, cubetas) y muestra todas las barras. */
  keepOrder?: boolean
}) {
  const { isDarkMode } = useThemeMode()
  const [showAll, setShowAll] = useState(false)

  const sorted = useMemo(
    () => (keepOrder ? [...data] : [...data].sort((a, b) => b.value - a.value)),
    [data, keepOrder],
  )

  const visible = useMemo(
    () => (showAll || keepOrder ? sorted : sorted.slice(0, DEFAULT_VISIBLE)),
    [sorted, showAll, keepOrder],
  )

  const height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, visible.length * ROW_HEIGHT + 96))
  const textColor = isDarkMode ? RF_VILLAGE.textSecondary : '#434343'
  const hiddenCount = sorted.length - visible.length

  const muiTheme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: isDarkMode ? 'dark' : 'light',
          primary: { main: RF_VILLAGE.purple },
          text: { primary: textColor },
          background: { paper: 'transparent', default: 'transparent' },
        },
      }),
    [isDarkMode, textColor],
  )

  return (
    <ThemeProvider theme={muiTheme}>
      <div>
        <BarChart
          dataset={visible}
          layout="horizontal"
          yAxis={[
            {
              scaleType: 'band',
              dataKey: 'label',
              width: 160,
              tickLabelStyle: { fill: textColor, fontSize: 12 },
            },
          ]}
          xAxis={[{ tickLabelStyle: { fill: textColor, fontSize: 12 } }]}
          series={[
            {
              dataKey: 'value',
              color: RF_VILLAGE.purple,
              valueFormatter: formatValue,
            },
          ]}
          height={height}
          margin={{ left: 8, right: 24, top: 8, bottom: 8 }}
          grid={{ vertical: true }}
          borderRadius={4}
          slotProps={{
            tooltip: {
              sx: {
                backgroundColor: isDarkMode ? RF_VILLAGE.bgElevated : '#fff',
                color: isDarkMode ? RF_VILLAGE.text : 'inherit',
              },
            },
          }}
        />
        {!showAll && hiddenCount > 0 && (
          <Space style={{ marginTop: 8, width: '100%', justifyContent: 'flex-end' }}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              +{hiddenCount} more
            </Typography.Text>
            <Button size="small" type="link" onClick={() => setShowAll(true)}>
              Show all
            </Button>
          </Space>
        )}
        {showAll && sorted.length > DEFAULT_VISIBLE && (
          <Space style={{ marginTop: 8, width: '100%', justifyContent: 'flex-end' }}>
            <Button size="small" type="link" onClick={() => setShowAll(false)}>
              Show top {DEFAULT_VISIBLE}
            </Button>
          </Space>
        )}
      </div>
    </ThemeProvider>
  )
}
