import { createAdminClient } from '@/lib/supabase/admin'

export type BackgroundJobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled'
export type BackgroundJob = {
  id: string; module: string; job_type: string; title: string; status: BackgroundJobStatus
  progress: number; processed_items: number; total_items: number | null
  payload: Record<string, unknown>; result: unknown; logs: unknown[]
  error_message: string | null; created_by: number | null; attempts: number; max_attempts: number
  created_at: string; updated_at: string; started_at: string | null; finished_at: string | null
}

export async function appendJobLog(jobId: string, level: 'info'|'warn'|'error', message: string) {
  const admin = createAdminClient()
  const { data: row, error: readError } = await admin.from('background_jobs').select('logs').eq('id', jobId).single()
  if (readError) throw readError
  const logs = Array.isArray(row.logs) ? row.logs : []
  const entry = { at: new Date().toISOString(), level, message: message.slice(0, 1000) }
  const { error } = await admin.from('background_jobs').update({ logs: [...logs.slice(-199), entry], updated_at: entry.at }).eq('id', jobId)
  if (error) throw error
}

export async function createBackgroundJob(input: {
  module: string; job_type: string; title: string; payload?: Record<string, unknown>
  created_by?: number; priority?: number; available_at?: string
}) {
  const admin = createAdminClient()
  const { data, error } = await admin.from('background_jobs').insert({
    module: input.module, job_type: input.job_type, title: input.title.slice(0,160),
    payload: input.payload ?? {}, created_by: input.created_by ?? null,
    priority: input.priority ?? 0, available_at: input.available_at ?? new Date().toISOString(),
  }).select('id').single()
  if (error) throw error
  return data.id as string
}
