import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Card, Checkbox, Col, DatePicker, Progress, Row, Segmented, Space, Table, Tag, Tooltip, Typography } from 'antd'
import { CalendarOutlined, ClearOutlined, ExperimentOutlined, ReloadOutlined } from '@ant-design/icons'
import L from 'leaflet'
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet'
import dayjs, { type Dayjs } from 'dayjs'
import { AnalyticsBarChart, type AnalyticsChartDatum } from '@/components/analytics/AnalyticsBarChart'
import { AnalyticsChartCard } from '@/components/analytics/AnalyticsChartCard'
import { AnalyticsPieChart } from '@/components/analytics/AnalyticsPieChart'
import { useAuth } from '@/context/AuthContext'
import { ANALYTICS_DEFAULTS, type AnalyticsRow, fetchAnalyticsQuery } from '@/api/analytics'
import { dateInputToDayRangeIso, isoToDateInputValue } from '@/utils/datetimeLocal'

import 'leaflet/dist/leaflet.css'

const SCOPE = 'self-analytics'
const SECURITY_FILTERS = ['Todas', 'Abierta', 'WEP', 'WPA', 'WPA2', 'WPA3'] as const
type SecurityFilter = (typeof SECURITY_FILTERS)[number]

// En producción nginx sirve los tiles en /map-tiles/; en desarrollo no existe ese proxy.
const TILE_URL = import.meta.env.DEV
  ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
  : '/map-tiles/{z}/{x}/{y}.png'

const RISK_COLOR: Record<string, string> = { WEP: 'red', Abierta: 'orange', WPA: 'gold' }

interface Cell {
  lat: number
  lon: number
  qty: number
}

interface Interesting {
  ssid: string | null
  mac: string
  vendor: string | null
  security: string
  channel: number | null
  rssi: number | null
  lat: number
  lon: number
  city: string | null
}

interface VendorRisk {
  vendor: string
  total: number
  open_qty: number
  wep_qty: number
  wpa_qty: number
}

/** Canales 5 GHz habituales (UNII-1/2/2e/3) para señalar cuáles no se han visto. */
const CHANNELS_5GHZ = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165]

interface Zone {
  city: string
  region: string
  total: number
  open_qty: number
  legacy_qty: number
}

interface SsidKind {
  kind: string
  qty: number
  examples: string
}

interface VendorCell extends Cell {
  vendor: string
}

const VENDOR_PALETTE = ['#ef4444', '#f59e0b', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ec4899', '#84cc16', '#94a3b8']

interface State {
  loading: boolean
  errors: Record<string, string>
  security: AnalyticsChartDatum[]
  channels: AnalyticsChartDatum[]
  ssids: AnalyticsRow[]
  cells: Cell[]
  interesting: Interesting[]
  byDay: AnalyticsChartDatum[]
  byHour: AnalyticsChartDatum[]
  byRssi: AnalyticsChartDatum[]
  vendorRisk: VendorRisk[]
  channelRows: { channel: number; band: string; qty: number }[]
  zones: Zone[]
  ssidKinds: SsidKind[]
  vendorCells: VendorCell[]
}

const INITIAL: State = {
  loading: false,
  errors: {},
  security: [],
  channels: [],
  ssids: [],
  cells: [],
  interesting: [],
  byDay: [],
  byHour: [],
  byRssi: [],
  vendorRisk: [],
  channelRows: [],
  zones: [],
  ssidKinds: [],
  vendorCells: [],
}

function FitCells({ cells }: { cells: Cell[] }) {
  const map = useMap()
  useEffect(() => {
    if (cells.length === 0) return
    map.fitBounds(L.latLngBounds(cells.map((c) => [c.lat, c.lon] as [number, number])), {
      padding: [32, 32],
      maxZoom: 15,
    })
  }, [cells, map])
  return null
}

interface Focus {
  lat: number
  lon: number
  title: string
  detail: string
}

/** Centra el mapa en la red seleccionada y marca su ubicación exacta. */
function FocusMarker({ focus }: { focus: Focus }) {
  const map = useMap()
  const ref = useRef<L.CircleMarker | null>(null)
  useEffect(() => {
    map.flyTo([focus.lat, focus.lon], Math.max(map.getZoom(), 17), { duration: 0.8 })
    const t = window.setTimeout(() => ref.current?.openPopup(), 900)
    return () => window.clearTimeout(t)
  }, [focus, map])
  return (
    <CircleMarker
      ref={ref}
      center={[focus.lat, focus.lon]}
      radius={11}
      pathOptions={{ color: '#ffffff', fillColor: '#ef4444', fillOpacity: 0.95, weight: 3 }}
    >
      <Popup>
        <strong>{focus.title}</strong>
        <br />
        {focus.detail}
      </Popup>
    </CircleMarker>
  )
}

/** Escala de calor (azul → amarillo → rojo) según la densidad relativa (log). */
function heatColor(qty: number, max: number): string {
  const t = max > 1 ? Math.log(qty) / Math.log(max) : 1
  const hue = 220 - 220 * Math.min(1, Math.max(0, t))
  return `hsl(${hue}, 90%, 50%)`
}

type MapMode = 'Densidad' | 'Fabricante'

function ResultsMap({
  mode,
  cells,
  vendorCells,
  vendorColors,
  visibleVendors,
  focus,
}: {
  mode: MapMode
  cells: Cell[]
  vendorCells: VendorCell[]
  vendorColors: Record<string, string>
  visibleVendors: Set<string>
  focus: Focus | null
}) {
  const max = useMemo(() => cells.reduce((m, c) => Math.max(m, c.qty), 1), [cells])
  return (
    <MapContainer center={[19.43, -99.13]} zoom={11} style={{ height: 460, width: '100%' }}>
      <TileLayer attribution="&copy; OpenStreetMap contributors" url={TILE_URL} />
      {!focus && <FitCells cells={cells} />}
      {focus && <FocusMarker key={`${focus.lat},${focus.lon},${focus.title}`} focus={focus} />}
      {mode === 'Densidad' &&
        cells.map((c, i) => (
          <CircleMarker
            key={`d${i}`}
            center={[c.lat, c.lon]}
            radius={6 + 10 * (max > 1 ? Math.log(c.qty) / Math.log(max) : 1)}
            pathOptions={{ color: heatColor(c.qty, max), fillColor: heatColor(c.qty, max), fillOpacity: 0.55, weight: 0 }}
          >
            <Popup>{c.qty} redes en esta celda (~55 m)</Popup>
          </CircleMarker>
        ))}
      {mode === 'Fabricante' &&
        vendorCells
          .filter((c) => visibleVendors.has(c.vendor))
          .map((c, i) => (
            <CircleMarker
              key={`v${i}`}
              center={[c.lat, c.lon]}
              radius={4 + Math.min(10, Math.log2(c.qty + 1) * 2)}
              pathOptions={{ color: vendorColors[c.vendor], fillColor: vendorColors[c.vendor], fillOpacity: 0.6, weight: 1 }}
            >
              <Popup>
                {c.vendor}: {c.qty} redes (~55 m)
              </Popup>
            </CircleMarker>
          ))}
    </MapContainer>
  )
}

export default function Explorer() {
  const { user } = useAuth()
  const [startDate, setStartDate] = useState(isoToDateInputValue(ANALYTICS_DEFAULTS.startDate))
  const [endDate, setEndDate] = useState(isoToDateInputValue(ANALYTICS_DEFAULTS.endDate))
  const [filter, setFilter] = useState<SecurityFilter>('Todas')
  const [focus, setFocus] = useState<Focus | null>(null)
  const mapCardRef = useRef<HTMLDivElement | null>(null)
  const [ssid, setSsid] = useState<string | null>(null)
  const [kind, setKind] = useState<string | null>(null)
  const [mapMode, setMapMode] = useState<MapMode>('Densidad')
  const [hiddenVendors, setHiddenVendors] = useState<Set<string>>(new Set())
  const [timeMode, setTimeMode] = useState<'Día' | 'Hora'>('Día')
  const [state, setState] = useState<State>(INITIAL)

  const load = useCallback(async () => {
    setState((p) => ({ ...p, loading: true, errors: {} }))
    const range = dateInputToDayRangeIso(startDate, endDate, {
      minIso: ANALYTICS_DEFAULTS.minDate,
      maxIso: ANALYTICS_DEFAULTS.maxDate,
    })
    const base = {
      first_seen_start: range.startIso,
      first_seen_end: range.endIso,
      ...(user?.username ? { author: user.username } : {}),
    }
    const kindParam = kind ? { kind } : {}
    const sec: { security?: string; ssid?: string; kind?: string } = {
      ...(filter === 'Todas' ? {} : { security: filter }),
      ...(ssid ? { ssid } : {}),
      ...kindParam,
    }
    const secOnly = { ...(filter === 'Todas' ? {} : { security: filter }), ...kindParam }
    const q = (name: string, extra: { security?: string; ssid?: string; kind?: string } = {}) =>
      fetchAnalyticsQuery(SCOPE, name, { ...base, ...extra })

    const r = await Promise.allSettled([
      q('by-security', { ...(ssid ? { ssid } : {}), ...kindParam }),
      q('by-channel', sec),
      q('by-ssid', secOnly),
      q('heat-cells', sec),
      q('interesting', sec),
      q('by-day', sec),
      q('by-hour', sec),
      q('by-rssi', sec),
      q('vendor-risk', sec),
      q('zones', sec),
      q('ssid-kinds', { ...(filter === 'Todas' ? {} : { security: filter }), ...(ssid ? { ssid } : {}) }),
      q('vendor-cells', sec),
    ])
    const errors: Record<string, string> = {}
    const rows = (i: number, key: string): AnalyticsRow[] => {
      const x = r[i]
      if (x.status === 'rejected') {
        errors[key] = String(x.reason)
        return []
      }
      return x.value.rows
    }
    setState({
      loading: false,
      errors,
      security: rows(0, 'security').map((d) => ({ label: String(d.security), value: Number(d.qty_by_security) })),
      channels: rows(1, 'channels').map((d) => ({
        label: `${d.channel}`,
        value: Number(d.qty_by_channel),
      })),
      ssids: rows(2, 'ssids'),
      cells: rows(3, 'cells').map((d) => ({ lat: Number(d.lat), lon: Number(d.lon), qty: Number(d.qty) })),
      interesting: rows(4, 'interesting') as unknown as Interesting[],
      byDay: rows(5, 'byDay').map((d) => ({ label: String(d.day).slice(0, 10), value: Number(d.qty) })),
      byHour: rows(6, 'byHour').map((d) => ({ label: `${String(d.hour).padStart(2, '0')}h`, value: Number(d.qty) })),
      byRssi: rows(7, 'byRssi').map((d) => ({ label: `${Number(d.bucket)} a ${Number(d.bucket) + 9} dBm`, value: Number(d.qty) })),
      vendorRisk: rows(8, 'vendorRisk').map((d) => ({
        vendor: String(d.vendor),
        total: Number(d.total),
        open_qty: Number(d.open_qty),
        wep_qty: Number(d.wep_qty),
        wpa_qty: Number(d.wpa_qty),
      })),
      zones: rows(9, 'zones').map((d) => ({
        city: String(d.city),
        region: String(d.region),
        total: Number(d.total),
        open_qty: Number(d.open_qty),
        legacy_qty: Number(d.legacy_qty),
      })),
      ssidKinds: rows(10, 'ssidKinds').map((d) => ({ kind: String(d.kind), qty: Number(d.qty), examples: String(d.examples ?? '') })),
      vendorCells: rows(11, 'vendorCells').map((d) => ({
        vendor: String(d.vendor),
        lat: Number(d.lat),
        lon: Number(d.lon),
        qty: Number(d.qty),
      })),
      channelRows: rows(1, 'channels').map((d) => ({
        channel: Number(d.channel),
        band: String(d.band),
        qty: Number(d.qty_by_channel),
      })),
    })
  }, [startDate, endDate, filter, ssid, kind, user?.username])

  useEffect(() => {
    void load()
  }, [load])

  const defaultStart = isoToDateInputValue(ANALYTICS_DEFAULTS.startDate)
  const defaultEnd = isoToDateInputValue(ANALYTICS_DEFAULTS.endDate)
  const hasFilters =
    startDate !== defaultStart ||
    endDate !== defaultEnd ||
    filter !== 'Todas' ||
    ssid !== null ||
    kind !== null ||
    focus !== null ||
    hiddenVendors.size > 0 ||
    mapMode !== 'Densidad'
  const clearFilters = () => {
    setStartDate(defaultStart)
    setEndDate(defaultEnd)
    setFilter('Todas')
    setSsid(null)
    setKind(null)
    setFocus(null)
    setHiddenVendors(new Set())
    setMapMode('Densidad')
  }

  const { loading, errors } = state
  const vendorNames = useMemo(() => {
    const totals = new Map<string, number>()
    state.vendorCells.forEach((c) => totals.set(c.vendor, (totals.get(c.vendor) ?? 0) + c.qty))
    return [...totals.entries()].sort((a, b) => b[1] - a[1])
  }, [state.vendorCells])
  const vendorColors = useMemo(
    () => Object.fromEntries(vendorNames.map(([v], i) => [v, VENDOR_PALETTE[i % VENDOR_PALETTE.length]])),
    [vendorNames],
  )
  const visibleVendors = useMemo(
    () => new Set(vendorNames.map(([v]) => v).filter((v) => !hiddenVendors.has(v))),
    [vendorNames, hiddenVendors],
  )
  const totalCells = state.cells.reduce((a, c) => a + c.qty, 0)
  const picker = (value: string, set: (v: string) => void) => (
    <DatePicker
      value={dayjs(value)}
      minDate={dayjs(isoToDateInputValue(ANALYTICS_DEFAULTS.minDate))}
      maxDate={dayjs(isoToDateInputValue(ANALYTICS_DEFAULTS.maxDate))}
      onChange={(v: Dayjs | null) => v?.isValid() && set(v.format('YYYY-MM-DD'))}
    />
  )

  return (
    <div>
      <div className="page-title-row">
        <ExperimentOutlined style={{ fontSize: 32, color: 'var(--ant-color-primary)' }} />
        <Typography.Title level={2} style={{ margin: 0 }}>
          Explorer
        </Typography.Title>
        <Tooltip title="Recargar">
          <Button icon={<ReloadOutlined />} onClick={() => void load()} disabled={loading} />
        </Tooltip>
      </div>

      <Card style={{ marginBottom: 24 }}>
        <Space wrap size="large">
          <Space>
            <CalendarOutlined />
            {picker(startDate, setStartDate)}
            {picker(endDate, setEndDate)}
          </Space>
          <Space>
            <Typography.Text type="secondary">Seguridad</Typography.Text>
            <Segmented options={[...SECURITY_FILTERS]} value={filter} onChange={(v) => setFilter(v as SecurityFilter)} />
          </Space>
          <Button icon={<ClearOutlined />} onClick={clearFilters} disabled={!hasFilters}>
            Limpiar filtros
          </Button>
          {kind && (
            <Tag color="geekblue" closable onClose={() => setKind(null)} style={{ fontSize: 13, padding: '2px 8px' }}>
              Tipo: {kind}
            </Tag>
          )}
          {ssid && (
            <Tag color="blue" closable onClose={() => setSsid(null)} style={{ fontSize: 13, padding: '2px 8px' }}>
              SSID: {ssid}
            </Tag>
          )}
        </Space>
      </Card>

      <div ref={mapCardRef} style={{ scrollMarginTop: 16 }} />
      <Card
        title={`Mapa${filter === 'Todas' ? '' : ` · ${filter}`}`}
        extra={
          <Space wrap>
            {focus && (
              <Tag color="red" closable onClose={() => setFocus(null)}>
                {focus.title}
              </Tag>
            )}
            <Segmented size="small" options={['Densidad', 'Fabricante']} value={mapMode} onChange={(v) => setMapMode(v as MapMode)} />
            <Typography.Text type="secondary">{totalCells.toLocaleString()} redes · celdas de ~55 m</Typography.Text>
          </Space>
        }
        style={{ marginBottom: 24 }}
      >
        {errors.cells || errors.vendorCells ? (
          <Alert type="error" message={errors.cells ?? errors.vendorCells} />
        ) : (
          <>
            {mapMode === 'Fabricante' && (
              <Space wrap style={{ marginBottom: 12 }}>
                {vendorNames.map(([v, n]) => (
                  <Checkbox
                    key={v}
                    checked={!hiddenVendors.has(v)}
                    onChange={(e) =>
                      setHiddenVendors((prev) => {
                        const next = new Set(prev)
                        if (e.target.checked) next.delete(v)
                        else next.add(v)
                        return next
                      })
                    }
                  >
                    <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 5, background: vendorColors[v], marginRight: 6 }} />
                    {v} ({n.toLocaleString()})
                  </Checkbox>
                ))}
              </Space>
            )}
            <ResultsMap
              mode={mapMode}
              cells={state.cells}
              vendorCells={state.vendorCells}
              vendorColors={vendorColors}
              visibleVendors={visibleVendors}
              focus={focus}
            />
          </>
        )}
      </Card>

      <Row gutter={[24, 24]} style={{ marginBottom: 24 }}>
        <Col xs={24}>
          <Card title={filter === 'Todas' ? 'Redes de interés (abiertas, WEP y WPA legado)' : `Redes · ${filter}`}>
            {errors.interesting ? (
              <Alert type="error" message={errors.interesting} />
            ) : (
              <Table
                size="small"
                loading={loading}
                rowKey={(r) => `${r.mac}-${r.channel}`}
                dataSource={state.interesting}
                pagination={{ pageSize: 10, showSizeChanger: false }}
                scroll={{ x: true }}
                columns={[
                  { title: 'SSID', dataIndex: 'ssid', render: (v: string | null) => v ?? <i>(oculto)</i> },
                  { title: 'Seguridad', dataIndex: 'security', render: (v: string) => <Tag color={RISK_COLOR[v]}>{v}</Tag> },
                  { title: 'Fabricante', dataIndex: 'vendor' },
                  { title: 'Canal', dataIndex: 'channel' },
                  { title: 'Ciudad', dataIndex: 'city' },
                  {
                    title: 'Mapa',
                    render: (_: unknown, r: Interesting) => (
                      <Button
                        type="link"
                        size="small"
                        onClick={() => {
                          setFocus({
                            lat: Number(r.lat),
                            lon: Number(r.lon),
                            title: r.ssid ?? '(oculto)',
                            detail: `${r.security} · ${r.vendor ?? ''} · canal ${r.channel ?? '?'} · ${r.mac}`,
                          })
                          mapCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }}
                      >
                        Ver
                      </Button>
                    ),
                  },
                ]}
              />
            )}
          </Card>
        </Col>
      </Row>
      <Row gutter={[24, 24]} style={{ marginBottom: 24 }}>
        <Col xs={24} lg={12}>
          <AnalyticsChartCard title="Tipos de red (por nombre del SSID)" loading={loading} error={errors.ssidKinds ?? null} isEmpty={state.ssidKinds.length === 0}>
            <AnalyticsPieChart
              data={state.ssidKinds.map((k) => ({ label: k.kind, value: k.qty }))}
              selected={kind}
              onSelect={(label) => setKind((cur) => (cur === label ? null : label))}
            />
            <Table
              size="small"
              showHeader={false}
              pagination={false}
              rowKey="kind"
              dataSource={state.ssidKinds}
              onRow={(r) => ({
                onClick: () => setKind((cur) => (cur === r.kind ? null : r.kind)),
                style: { cursor: 'pointer', background: r.kind === kind ? 'rgba(22, 119, 255, 0.18)' : undefined },
              })}
              columns={[
                { dataIndex: 'kind', width: 190, render: (v: string) => <strong>{v}</strong> },
                { dataIndex: 'qty', width: 60 },
                { dataIndex: 'examples', render: (v: string) => <Typography.Text type="secondary" ellipsis style={{ maxWidth: 260 }}>{v}</Typography.Text> },
              ]}
            />
            <Typography.Paragraph type="secondary" style={{ fontSize: 11, marginTop: 8, marginBottom: 0 }}>
              Clic en un tipo para filtrar toda la página. Clasificación heurística por patrones del nombre; "Otra" son SSID que no encajan en ninguna regla.
            </Typography.Paragraph>
          </AnalyticsChartCard>
        </Col>
        <Col xs={24} lg={12}>
          <Card
            title={`SSID vistos en más lugares${filter === 'Todas' ? '' : ` · ${filter}`}`}
            extra={<Typography.Text type="secondary">Clic en una fila para verla en el mapa</Typography.Text>}
          >
            {errors.ssids ? (
              <Alert type="error" message={errors.ssids} />
            ) : (
              <Table
                size="small"
                loading={loading}
                rowKey="ssid"
                dataSource={state.ssids as { ssid: string }[]}
                onRow={(r) => ({
                  onClick: () => setSsid((cur) => (cur === r.ssid ? null : r.ssid)),
                  style: { cursor: 'pointer', fontWeight: r.ssid === ssid ? 700 : undefined },
                })}
                pagination={{ pageSize: 10, showSizeChanger: false }}
                columns={[
                  { title: 'SSID', dataIndex: 'ssid' },
                  { title: 'Lugares', dataIndex: 'qty_places' },
                  { title: 'BSSID', dataIndex: 'qty_bssid' },
                ]}
              />
            )}
          </Card>
        </Col>
      </Row>
      <Row gutter={[24, 24]} style={{ marginBottom: 24 }}>
        <Col xs={24} lg={12}>
          <Card title="Fabricantes y riesgo">
            {errors.vendorRisk ? (
              <Alert type="error" message={errors.vendorRisk} />
            ) : (
              <Table
                size="small"
                loading={loading}
                rowKey="vendor"
                dataSource={state.vendorRisk}
                pagination={false}
                columns={[
                  { title: 'Fabricante', dataIndex: 'vendor', ellipsis: true },
                  { title: 'Redes', dataIndex: 'total', width: 70 },
                  {
                    title: 'Riesgo (abierta / WEP / WPA)',
                    width: 220,
                    render: (_: unknown, r: VendorRisk) => {
                      const risky = r.open_qty + r.wep_qty + r.wpa_qty
                      return (
                        <Tooltip title={`${r.open_qty} abiertas · ${r.wep_qty} WEP · ${r.wpa_qty} WPA`}>
                          <Progress
                            percent={Math.round((risky / r.total) * 100)}
                            size="small"
                            status={risky / r.total > 0.3 ? 'exception' : 'normal'}
                          />
                        </Tooltip>
                      )
                    },
                  },
                ]}
              />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Zonas (ciudad / municipio)" extra={<Typography.Text type="secondary">% de redes abiertas y legado</Typography.Text>}>
            {errors.zones ? (
              <Alert type="error" message={errors.zones} />
            ) : (
              <Table
                size="small"
                loading={loading}
                rowKey={(r) => `${r.region}-${r.city}`}
                dataSource={state.zones}
                pagination={{ pageSize: 8, showSizeChanger: false }}
                columns={[
                  { title: 'Ciudad', dataIndex: 'city', render: (v: string, r: Zone) => <span>{v}<br /><Typography.Text type="secondary" style={{ fontSize: 11 }}>{r.region}</Typography.Text></span> },
                  { title: 'Redes', dataIndex: 'total', width: 70 },
                  { title: '% abiertas', width: 110, render: (_: unknown, r: Zone) => <Progress percent={Math.round((r.open_qty / r.total) * 100)} size="small" /> },
                  { title: '% WEP/WPA', width: 110, render: (_: unknown, r: Zone) => <Progress percent={Math.round((r.legacy_qty / r.total) * 100)} size="small" status={r.legacy_qty / r.total > 0.1 ? 'exception' : 'normal'} /> },
                ]}
              />
            )}
          </Card>
        </Col>
      </Row>
      <Row gutter={[24, 24]} style={{ marginBottom: 24 }}>
        <Col xs={24} lg={10}>
          <AnalyticsChartCard title={`Seguridad${ssid ? ` · ${ssid}` : ' (todas las redes)'}`} loading={loading} error={errors.security ?? null} isEmpty={state.security.length === 0}>
            <AnalyticsPieChart data={state.security} />
          </AnalyticsChartCard>
        </Col>
        <Col xs={24} lg={14}>
          <AnalyticsChartCard title={`Canales${filter === 'Todas' ? '' : ` · ${filter}`}`} loading={loading} error={errors.channels ?? null} isEmpty={state.channels.length === 0}>
            <AnalyticsBarChart data={state.channels} />
            {(() => {
              const all24 = state.channelRows.filter((c) => c.band === '2.4 GHz')
              const total24 = all24.reduce((a, c) => a + c.qty, 0)
              const main24 = all24.filter((c) => [1, 6, 11].includes(c.channel)).reduce((a, c) => a + c.qty, 0)
              const seen5 = new Set(state.channelRows.filter((c) => c.band !== '2.4 GHz').map((c) => c.channel))
              const free5 = CHANNELS_5GHZ.filter((c) => !seen5.has(c))
              if (state.channelRows.length === 0) return null
              return (
                <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0, fontSize: 12 }}>
                  2.4 GHz: {total24 ? Math.round((main24 / total24) * 100) : 0}% de las redes está en los canales sin solape (1, 6, 11).
                  {' '}5 GHz sin redes vistas ({free5.length}): {free5.join(', ') || 'ninguno'}.
                </Typography.Paragraph>
              )
            })()}
          </AnalyticsChartCard>
        </Col>
      </Row>
      <Row gutter={[24, 24]} style={{ marginBottom: 24 }}>
        <Col xs={24} lg={14}>
          <AnalyticsChartCard
            title="Cuándo capturas"
            loading={loading}
            error={errors.byDay ?? errors.byHour ?? null}
            isEmpty={(timeMode === 'Día' ? state.byDay : state.byHour).length === 0}
          >
            <Segmented
              size="small"
              options={['Día', 'Hora']}
              value={timeMode}
              onChange={(v) => setTimeMode(v as 'Día' | 'Hora')}
              style={{ marginBottom: 8 }}
            />
            <AnalyticsBarChart data={timeMode === 'Día' ? state.byDay : state.byHour} keepOrder />
          </AnalyticsChartCard>
        </Col>
        <Col xs={24} lg={10}>
          <AnalyticsChartCard title="Intensidad de señal (RSSI)" loading={loading} error={errors.byRssi ?? null} isEmpty={state.byRssi.length === 0}>
            <AnalyticsBarChart data={state.byRssi} keepOrder />
          </AnalyticsChartCard>
        </Col>
      </Row>
    </div>
  )
}
