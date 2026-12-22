import { apiFetch, apiFetchBlob } from './client'

export interface DeviceSource {
  value: string
  label: string
}

export interface DeviceSourcesResponse {
  device_source: DeviceSource[]
}

export interface FileUploaded {
  id: number
  source: string
  created_at: string
  uploaded_by: string
  device_source: string
  is_procesed: boolean
  hash_sha256: string | null
}

export const MAX_UPLOAD_FILES = 100

export function getDeviceSources(): Promise<DeviceSourcesResponse> {
  return apiFetch<DeviceSourcesResponse>('/device-sources/', { skipAuth: true })
}

function uploadFilesBatch(files: File[], deviceSource: string): Promise<FileUploaded[]> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  form.append('device_source', deviceSource)

  return apiFetch<FileUploaded[]>('/files-uploaded/', {
    method: 'POST',
    body: form,
  })
}

export async function uploadFiles(
  files: File[],
  deviceSource: string,
  onBatchProgress?: (done: number, total: number) => void,
): Promise<FileUploaded[]> {
  const uploaded: FileUploaded[] = []
  const total = files.length
  let done = 0

  if (total === 0) return uploaded

  for (let start = 0; start < total; start += MAX_UPLOAD_FILES) {
    const batch = files.slice(start, start + MAX_UPLOAD_FILES)
    const batchUploaded = await uploadFilesBatch(batch, deviceSource)
    uploaded.push(...batchUploaded)
    done += batch.length
    onBatchProgress?.(done, total)
  }

  return uploaded
}

/** One of the caller's own uploads, as returned by GET /files-uploaded/. */
export interface MyFile {
  id: number
  name: string | null
  size: number | null
  device_source: string
  is_procesed: boolean
  hash_sha256: string | null
  created_at: string
  download_url: string
}

export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface ListMyFilesParams {
  page?: number
  pageSize?: number
  deviceSource?: string
}

export function listMyFiles({ page = 1, pageSize = 20, deviceSource }: ListMyFilesParams = {}): Promise<
  Paginated<MyFile>
> {
  const qs = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
  if (deviceSource) qs.set('device_source', deviceSource)
  return apiFetch<Paginated<MyFile>>(`/files-uploaded/?${qs.toString()}`)
}

/** Downloads the original file through the authenticated API (the browser cannot send the JWT on a plain link). */
export async function downloadMyFile(file: Pick<MyFile, 'id' | 'name'>): Promise<void> {
  const blob = await apiFetchBlob(`/files-uploaded/${file.id}/download/`)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name ?? `file-${file.id}`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
