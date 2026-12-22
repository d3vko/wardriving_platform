import { useMemo } from 'react'
import { PieChart } from '@mui/x-charts/PieChart'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { RF_VILLAGE } from '@/theme'
import { useThemeMode } from '@/context/ThemeModeContext'
export interface AnalyticsPieDatum {
  label: string
  value: number
  color?: string | undefined
}

const DEFAULT_COLORS = [
  '#F2A86F', // orange
  RF_VILLAGE.purple, // purple
  '#88BF4D', // green
  '#98D9D9', // light blue
  '#7172AD', // indigo
  '#F9D45C', // yellow
  '#EF8C8C', // red-ish
  '#A989C5', // violet
  '#69C8C8', // teal
  '#ED8535', // deep orange
]

const MIN_LABEL_PERCENT = 5

function formatNumber(v: number): string {
  return new Intl.NumberFormat().format(v)
}

export function AnalyticsPieChart({
  data,
  height = 280,
  selected = null,
  onSelect,
}: {
  data: AnalyticsPieDatum[]
  height?: number
  /** Etiqueta seleccionada (el resto de rebanadas se atenúa). */
  selected?: string | null
  /** Si se pasa, las rebanadas y la leyenda son clicables. */
  onSelect?: (label: string) => void
}) {
  const { isDarkMode } = useThemeMode()

  const total = useMemo(() => data.reduce((acc, d) => acc + d.value, 0), [data])

  const slices = useMemo(
    () =>
      [...data]
        .sort((a, b) => b.value - a.value)
        .map((d, i) => ({
          id: i,
          value: d.value,
          label: d.label,
          color: d.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length],
        })),
    [data],
  )

  const textColor = isDarkMode ? RF_VILLAGE.textSecondary : '#434343'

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
      <div style={{ position: 'relative' }}>
        <PieChart
          onItemClick={onSelect ? (_e, item) => {
            const label = slices[item.dataIndex]?.label
            if (label) onSelect(label)
          } : undefined}
          series={[
            {
              data: slices.map((d) => ({
                ...d,
                color: selected && selected !== d.label ? `${d.color}55` : d.color,
              })),
              innerRadius: 70,
              outerRadius: 110,
              paddingAngle: 1,
              cornerRadius: 4,
              arcLabel: (item) =>
                total > 0 && (item.value / total) * 100 >= MIN_LABEL_PERCENT
                  ? `${((item.value / total) * 100).toFixed(1)}%`
                  : '',
              arcLabelRadius: '65%',
              valueFormatter: (v) =>
                total > 0
                  ? `${formatNumber(v.value)} (${((v.value / total) * 100).toFixed(4)}%)`
                  : formatNumber(v.value),
            },
          ]}
          height={height}
          margin={{ top: 8, bottom: 8, left: 8, right: 8 }}
          slotProps={{
            legend: {
              onItemClick: onSelect ? (_e: unknown, item: { label?: unknown }) => onSelect(String(item.label)) : undefined,
              direction: 'vertical',
              position: { vertical: 'middle', horizontal: 'start' },
              sx: { color: textColor, fontSize: 12 },
            },
            tooltip: {
              sx: {
                backgroundColor: isDarkMode ? RF_VILLAGE.bgElevated : '#fff',
                color: isDarkMode ? RF_VILLAGE.text : 'inherit',
              },
            },
          }}
          sx={{
            ...(onSelect ? { '& .MuiPieArc-root': { cursor: 'pointer' }, '& .MuiChartsLegend-series': { cursor: 'pointer' } } : {}),
            '& .MuiChartsArcLabel-root': { fill: textColor, fontSize: 11 },
          }}
        />
        {total > 0 && (
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              textAlign: 'center',
              pointerEvents: 'none',
            }}
          >
            <div
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: isDarkMode ? RF_VILLAGE.text : '#1f1f1f',
                lineHeight: 1.1,
              }}
            >
              {formatNumber(total)}
            </div>
            <div style={{ fontSize: 12, color: textColor }}>Total</div>
          </div>
        )}
      </div>
    </ThemeProvider>
  )
}
