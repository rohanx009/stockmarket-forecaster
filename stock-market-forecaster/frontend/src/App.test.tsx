import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/components/AppShell'

vi.mock('@/services/api', () => ({
  getApiErrorMessage: (error: unknown) => String(error),
  getHealth: () => Promise.resolve({ status: 'ok' }),
  getTickers: () => Promise.resolve([]),
}))

describe('application navigation', () => {
  it('navigates between the landing page and dashboard', async () => {
    render(
      <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<h1>Overview page</h1>} />
            <Route path="dashboard" element={<h1>Dashboard page</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByText('API connected')

    expect(screen.getByRole('heading', { name: 'Overview page' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: /Dashboard/ }))
    expect(screen.getByRole('heading', { name: 'Dashboard page' })).toBeInTheDocument()
  })
})
