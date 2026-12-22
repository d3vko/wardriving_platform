import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Select, Space, Table, Tag, Tooltip, Typography, message } from 'antd'
import type { TableProps } from 'antd'
import { DownloadOutlined, ReloadOutlined } from '@ant-design/icons'
import { ApiError } from '@/api/client'
import { downloadMyFile, getDeviceSources, listMyFiles } from '@/api/files'
import type { DeviceSource, MyFile } from '@/api/files'

const PAGE_SIZE = 20

function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes === undefined) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i += 1
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[i]}`
}

function errorText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.detail
  if (e instanceof Error) return e.message
  return fallback
}

export default function MyFiles() {
  const [messageApi, contextHolder] = message.useMessage()
  const [rows, setRows] = useState<MyFile[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [deviceSource, setDeviceSource] = useState<string | undefined>()
  const [deviceSources, setDeviceSources] = useState<DeviceSource[]>([])
  const [loading, setLoading] = useState(false)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getDeviceSources()
      .then((res) => setDeviceSources(res.device_source))
      .catch(() => setDeviceSources([]))
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await listMyFiles({ page, pageSize: PAGE_SIZE, deviceSource })
      setRows(res.results)
      setTotal(res.count)
    } catch (e) {
      setError(errorText(e, 'Could not load your files.'))
    } finally {
      setLoading(false)
    }
  }, [page, deviceSource])

  useEffect(() => {
    void load()
  }, [load])

  const handleDownload = async (file: MyFile) => {
    setDownloadingId(file.id)
    try {
      await downloadMyFile(file)
    } catch (e) {
      messageApi.error(errorText(e, 'Could not download the file.'))
    } finally {
      setDownloadingId(null)
    }
  }

  const columns: TableProps<MyFile>['columns'] = [
    {
      title: 'File',
      dataIndex: 'name',
      ellipsis: true,
      render: (name: string | null, row) => name ?? `file-${row.id}`,
    },
    {
      title: 'Source',
      dataIndex: 'device_source',
      render: (value: string) => <Tag>{value}</Tag>,
    },
    {
      title: 'Size',
      dataIndex: 'size',
      align: 'right',
      render: (value: number | null) => formatBytes(value),
    },
    {
      title: 'Uploaded',
      dataIndex: 'created_at',
      render: (value: string) => new Date(value).toLocaleString(),
    },
    {
      title: 'Processed',
      dataIndex: 'is_procesed',
      render: (value: boolean) =>
        value ? <Tag color="green">Yes</Tag> : <Tag color="default">Pending</Tag>,
    },
    {
      title: 'SHA-256',
      dataIndex: 'hash_sha256',
      render: (value: string | null) =>
        value ? (
          <Tooltip title={value}>
            <Typography.Text code copyable={{ text: value }}>
              {value.slice(0, 10)}…
            </Typography.Text>
          </Tooltip>
        ) : (
          '—'
        ),
    },
    {
      title: '',
      key: 'actions',
      align: 'right',
      render: (_, row) => (
        <Button
          icon={<DownloadOutlined />}
          loading={downloadingId === row.id}
          onClick={() => void handleDownload(row)}
        >
          Download
        </Button>
      ),
    },
  ]

  return (
    <div>
      {contextHolder}
      <Typography.Title level={3}>My files</Typography.Title>
      <Typography.Paragraph type="secondary">
        Original files you uploaded. Only your own uploads are listed; you can download them again at any
        time.
      </Typography.Paragraph>

      <Space wrap style={{ marginBottom: 16 }}>
        <Select
          allowClear
          showSearch
          placeholder="All sources"
          style={{ minWidth: 220 }}
          value={deviceSource}
          options={deviceSources.map((d) => ({ value: d.value, label: d.label }))}
          onChange={(value?: string) => {
            setPage(1)
            setDeviceSource(value)
          }}
        />
        <Button icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
          Refresh
        </Button>
      </Space>

      {error && <Alert style={{ marginBottom: 16 }} type="error" showIcon message={error} />}

      <Table<MyFile>
        rowKey="id"
        columns={columns}
        dataSource={rows}
        loading={loading}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total,
          showSizeChanger: false,
          onChange: (next) => setPage(next),
        }}
        locale={{ emptyText: 'You have not uploaded any files yet.' }}
      />
    </div>
  )
}
