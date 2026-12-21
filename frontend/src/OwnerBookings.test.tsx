import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OwnerBookingsPage from './OwnerBookingsPage'
import {
  getOwnerAvailability,
  getOwnerBookings,
  OwnerApiError,
  type Availability,
  type OwnerBooking,
} from './client'

vi.mock('./client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./client')>()),
  getOwnerAvailability: vi.fn(),
  getOwnerBookings: vi.fn(),
}))

const getOwnerAvailabilityMock = vi.mocked(getOwnerAvailability)
const getOwnerBookingsMock = vi.mocked(getOwnerBookings)
const availability: Availability = {
  timeZone: 'Europe/Moscow',
  weeklyWorkingHours: [],
  unavailabilityPeriods: [],
}
const booking: OwnerBooking = {
  id: '00000000-0000-4000-8000-000000000101',
  meetingType: {
    id: '00000000-0000-4000-8000-000000000001',
    status: 'archived',
  },
  meetingTypeSnapshot: {
    name: 'Название при записи',
    description: 'Полное описание на момент записи',
    durationMinutes: 45,
  },
  guest: {
    name: 'Ада Лавлейс',
    phone: '+79991234567',
    email: 'ada@example.test',
    comment: 'Подготовить отчёт',
  },
  startAt: '2027-01-15T09:00:00.000Z',
  endAt: '2027-01-15T09:45:00.000Z',
  createdAt: '2027-01-01T09:00:00.000Z',
  status: 'confirmed',
}

beforeEach(() => {
  getOwnerAvailabilityMock.mockResolvedValue(availability)
  getOwnerBookingsMock.mockResolvedValue({ items: [booking], nextCursor: null })
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  window.history.replaceState({}, '', '/')
})

describe('Встречи владельца', () => {
  it('показывает карточку и раскрываемые детали в часовом поясе владельца', async () => {
    render(<OwnerBookingsPage />)

    expect(screen.getByText('Загрузка встреч…')).toBeTruthy()
    expect(await screen.findByText('Название при записи')).toBeTruthy()
    expect(getOwnerBookingsMock).toHaveBeenCalledWith('upcoming')
    expect(screen.getByText('Часовой пояс: Europe/Moscow')).toBeTruthy()
    expect(screen.getByText(/15 января 2027/)).toBeTruthy()
    expect(screen.getByText('12:00–12:45')).toBeTruthy()
    expect(screen.getByText('45 минут')).toBeTruthy()
    expect(screen.getByText('Ада Лавлейс')).toBeTruthy()
    expect(screen.getByRole('link', { name: '+79991234567' })).toHaveProperty(
      'href',
      'tel:+79991234567',
    )

    fireEvent.click(screen.getByText('Детали встречи'))

    expect(screen.getByText('Полное описание на момент записи')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'ada@example.test' }),
    ).toHaveProperty('href', 'mailto:ada@example.test')
    expect(screen.getByText('Подготовить отчёт')).toBeTruthy()
    expect(screen.getByText('Тип встречи архивирован')).toBeTruthy()
    expect(screen.queryByText(booking.id)).toBeNull()
    expect(screen.queryByText(booking.createdAt)).toBeNull()
    expect(screen.queryByText('confirmed')).toBeNull()
  })

  it('переключает upcoming/past и показывает отдельные пустые состояния', async () => {
    getOwnerBookingsMock.mockResolvedValue({ items: [], nextCursor: null })
    render(<OwnerBookingsPage />)

    expect(await screen.findByText('Нет предстоящих встреч')).toBeTruthy()
    expect(
      screen.getByRole('tab', { name: 'Предстоящие', selected: true }),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: 'Прошедшие' }))

    expect(await screen.findByText('Нет прошедших встреч')).toBeTruthy()
    expect(getOwnerBookingsMock).toHaveBeenLastCalledWith('past')
    expect(screen.queryByText('Нет предстоящих встреч')).toBeNull()
  })

  it('показывает безопасную ошибку первой страницы и повторяет загрузку', async () => {
    getOwnerBookingsMock
      .mockRejectedValueOnce(new Error('SQL details must stay private'))
      .mockResolvedValueOnce({ items: [booking], nextCursor: null })
    render(<OwnerBookingsPage />)

    expect(await screen.findByText('Не удалось загрузить встречи')).toBeTruthy()
    expect(screen.queryByText(/SQL details/)).toBeNull()
    expect(screen.queryByText('Название при записи')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))

    expect(await screen.findByText('Название при записи')).toBeTruthy()
    expect(getOwnerBookingsMock).toHaveBeenCalledTimes(2)
  })

  it('сообщает владельцу об истёкшей сессии без показа данных гостя', async () => {
    const onSessionExpired = vi.fn()
    getOwnerBookingsMock.mockRejectedValue(
      new OwnerApiError(401, 'Требуется вход владельца'),
    )
    render(<OwnerBookingsPage onSessionExpired={onSessionExpired} />)

    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledOnce())
    expect(screen.queryByText('Ада Лавлейс')).toBeNull()
    expect(screen.queryByText('Не удалось загрузить встречи')).toBeNull()
  })
})
