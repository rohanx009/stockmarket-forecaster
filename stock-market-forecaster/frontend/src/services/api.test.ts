import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import { runModelJobWithProgress } from './api'

const job = (status: string, result?: unknown) => ({ job_id: 'j1', status, result }) as never

describe('runModelJobWithProgress', () => {
  it('keeps polling through a transient network error', async () => {
    const getStatus = vi.fn()
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockResolvedValueOnce(job('completed', { ok: true }))
    const result = await runModelJobWithProgress(async () => job('running'), () => undefined, { pollIntervalMs: 1, getStatus })
    expect(result).toEqual({ ok: true })
    expect(getStatus).toHaveBeenCalledTimes(2)
  })

  it('explains a lost job (404) instead of retrying', async () => {
    const lost = new AxiosError('Not found', '404', undefined, undefined, {
      status: 404, data: {}, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
    })
    const getStatus = vi.fn().mockRejectedValue(lost)
    await expect(runModelJobWithProgress(async () => job('running'), () => undefined, { pollIntervalMs: 1, getStatus }))
      .rejects.toThrow(/lost this training job/)
    expect(getStatus).toHaveBeenCalledTimes(1)
  })
})
