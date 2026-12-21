import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import {
  getMeetingTypes,
  getOwnerSession,
  loginOwner,
  logoutOwner,
  OwnerApiError,
  type OwnerSession,
} from './client'

vi.mock('./client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./client')>()),
  getMeetingTypes: vi.fn(),
  getOwnerSession: vi.fn(),
  loginOwner: vi.fn(),
  logoutOwner: vi.fn(),
}))

const getMeetingTypesMock = vi.mocked(getMeetingTypes)
const getOwnerSessionMock = vi.mocked(getOwnerSession)
const loginOwnerMock = vi.mocked(loginOwner)
const logoutOwnerMock = vi.mocked(logoutOwner)
const session: OwnerSession = {
  login: 'owner',
  csrfToken: 'a'.repeat(64),
}

beforeEach(() => {
  getMeetingTypesMock.mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  window.history.replaceState({}, '', '/')
})

describe('Защищённый раздел владельца', () => {
  it('не показывает защищённое содержимое до ответа сервера', async () => {
    window.history.replaceState({}, '', '/owner')
    let resolveSession!: (value: OwnerSession) => void
    getOwnerSessionMock.mockImplementation(
      () =>
        new Promise<OwnerSession>((resolve) => {
          resolveSession = resolve
        }),
    )
    render(<App />)

    expect(screen.getByText('Проверка сессии…')).toBeTruthy()
    expect(screen.queryByText('Защищённый раздел владельца')).toBeNull()
    expect(getMeetingTypesMock).not.toHaveBeenCalled()

    await act(async () => {
      resolveSession(session)
    })

    expect(
      await screen.findByRole('heading', {
        name: 'Защищённый раздел владельца',
      }),
    ).toBeTruthy()
    expect(screen.getByText('Вошли как owner')).toBeTruthy()
  })

  it('очищает защищённое состояние при 401 и сохраняет локальный return URL', async () => {
    window.history.replaceState({}, '', '/owner/settings?tab=schedule')
    getOwnerSessionMock.mockRejectedValue(
      new OwnerApiError(401, 'Требуется вход владельца'),
    )
    render(<App />)

    await waitFor(() => {
      expect(window.location.pathname).toBe('/login')
    })
    expect(window.location.search).toBe(
      `?returnUrl=${encodeURIComponent('/owner/settings?tab=schedule')}`,
    )
    expect(screen.queryByText('Защищённый раздел владельца')).toBeNull()
  })

  it('выходит с CSRF-токеном и очищает защищённое состояние', async () => {
    window.history.replaceState({}, '', '/owner')
    getOwnerSessionMock
      .mockResolvedValueOnce(session)
      .mockRejectedValueOnce(new OwnerApiError(401, 'Требуется вход'))
    logoutOwnerMock.mockResolvedValue()
    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: 'Выйти' }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/login')
    })
    expect(logoutOwnerMock).toHaveBeenCalledWith(session.csrfToken)
    expect(screen.queryByText('Защищённый раздел владельца')).toBeNull()
    expect(screen.queryByText('Вошли как owner')).toBeNull()
  })
})

describe('Вход владельца', () => {
  it.each([
    ['/owner/settings?tab=schedule', '/owner/settings', '?tab=schedule'],
    ['https://attacker.example/steal', '/owner', ''],
  ])(
    'входит через SDK и безопасно применяет return URL %s',
    async (returnUrl, expectedPathname, expectedSearch) => {
      window.history.replaceState(
        {},
        '',
        `/login?returnUrl=${encodeURIComponent(returnUrl)}`,
      )
      getOwnerSessionMock
        .mockRejectedValueOnce(new OwnerApiError(401, 'Требуется вход'))
        .mockResolvedValue(session)
      loginOwnerMock.mockResolvedValue(session)
      render(<App />)

      fireEvent.change(await screen.findByLabelText(/^Логин/), {
        target: { value: 'owner' },
      })
      fireEvent.change(screen.getByLabelText(/^Пароль/), {
        target: { value: 'secret password' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Войти' }))

      await waitFor(() => {
        expect(window.location.pathname).toBe(expectedPathname)
      })
      expect(window.location.search).toBe(expectedSearch)
      expect(loginOwnerMock).toHaveBeenCalledWith('owner', 'secret password')
      expect(window.location.origin).toBe('http://localhost:3000')
    },
  )
})
