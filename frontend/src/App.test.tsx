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
import { getMeetingTypes } from './client'
import type { MeetingType } from './meetingTypes'

vi.mock('./client', () => ({
  getMeetingTypes: vi.fn(),
}))

const getMeetingTypesMock = vi.mocked(getMeetingTypes)
const firstMeetingTypeId = '00000000-0000-4000-8000-000000000001'
const catalog: MeetingType[] = [
  {
    id: firstMeetingTypeId,
    name: 'Знакомство',
    description: 'Обсудим вашу задачу и ответим на вопросы.',
    durationMinutes: 30,
    createdAt: '2026-01-01T10:00:00.000Z',
    hasAvailableSlots: true,
  },
]

beforeEach(() => {
  getMeetingTypesMock.mockResolvedValue(catalog)
})

afterEach(() => {
  cleanup()
  getMeetingTypesMock.mockReset()
  window.history.replaceState({}, '', '/')
})

describe('Гостевой каталог', () => {
  it('показывает загрузку и безопасную ошибку, повторяет запрос без потери страницы', async () => {
    window.history.replaceState({}, '', `/booking?type=${firstMeetingTypeId}`)
    let rejectInitial!: (reason: Error) => void
    let resolveRetry!: (types: MeetingType[]) => void
    getMeetingTypesMock
      .mockImplementationOnce(
        () =>
          new Promise<MeetingType[]>((_resolve, reject) => {
            rejectInitial = reject
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<MeetingType[]>((resolve) => {
            resolveRetry = resolve
          }),
      )
    render(<App />)

    expect(screen.getByText('Загрузка типов встреч…')).toBeTruthy()
    expect(screen.queryByText('Сейчас нет доступных типов встреч')).toBeNull()

    await act(async () => {
      rejectInitial(new Error('SQL details and stack trace must stay private'))
    })

    expect(
      await screen.findByText('Не удалось загрузить типы встреч'),
    ).toBeTruthy()
    expect(screen.queryByText(/SQL details/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))

    expect(screen.getByText('Загрузка типов встреч…')).toBeTruthy()
    expect(window.location.pathname).toBe('/booking')
    expect(window.location.search).toBe(`?type=${firstMeetingTypeId}`)

    await act(async () => {
      resolveRetry(catalog)
    })

    expect(
      await screen.findByRole('heading', { name: 'Запись: Знакомство' }),
    ).toBeTruthy()
    expect(getMeetingTypesMock).toHaveBeenCalledTimes(2)
    expect(window.location.pathname).toBe('/booking')
    expect(window.location.search).toBe(`?type=${firstMeetingTypeId}`)
  })

  it('показывает пустое состояние по ответу SDK-адаптера', async () => {
    getMeetingTypesMock.mockResolvedValue([])
    render(<App />)

    expect(
      await screen.findByText('Сейчас нет доступных типов встреч'),
    ).toBeTruthy()
    expect(getMeetingTypesMock).toHaveBeenCalledOnce()
  })
})

describe('Переход к записи', () => {
  it('открывает заглушку записи для выбранного типа встречи', async () => {
    render(<App />)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Выбрать время' }),
    )

    expect(
      screen.getByRole('heading', { name: 'Запись: Знакомство' }),
    ).toBeTruthy()
    expect(
      screen.getByText('Выбор свободного слота появится на следующем шаге.'),
    ).toBeTruthy()
    expect(window.location.pathname).toBe('/booking')
    expect(window.location.search).toBe(`?type=${firstMeetingTypeId}`)
  })

  it('возвращает на главную при переходе назад в браузере', async () => {
    render(<App />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Выбрать время' }),
    )

    window.history.back()

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Календарь звонков' }),
      ).toBeTruthy()
    })
    expect(window.location.pathname).toBe('/')
  })
})
