import type { ReactNode } from 'react'
import { Alert, Card, Spin, Typography } from 'antd'

export function AnalyticsChartCard({
  title,
  loading,
  error,
  isEmpty,
  children,
}: {
  title: string
  loading: boolean
  error: string | null
  isEmpty: boolean
  children: ReactNode
}) {
  return (
    <Card title={title} style={{ height: '100%' }}>
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}>
          <Spin />
        </div>
      ) : error ? (
        <Alert type="error" message={error} />
      ) : isEmpty ? (
        <Typography.Paragraph type="secondary" style={{ textAlign: 'center' }}>
          Sin datos
        </Typography.Paragraph>
      ) : (
        children
      )}
    </Card>
  )
}
