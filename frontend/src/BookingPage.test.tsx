import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BookingPage from './BookingPage'
import { getMeetingTypeSlots } from './client'
import type { MeetingType } from './meetingTypes'
import type { components } from './client/api'

vi.mock('./client', () => ({
  getMeetingTypeSlots: vi.fn(),
}))

type AvailableSlots = components['schemas']['AvailableSlots']

const getMeetingTypeSlotsMock = vi.mocked(getMeetingTypeSlots)
const meetingType: MeetingType = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Знакомство',
  description: 'Обсудим задачу.',
  durationMinutes: 30,
  createdAt: '2026-01-01T00:00:00.000Z',
  hasAvailableSlots: true,
}
const availableSlots: AvailableSlots = {
  timeZone: 'Europe/Moscow',
  window: {
    startAt: '2027-01-01T00:00:00.000Z',
    endAt: '2027-01-15T00:00:00.000Z',
  },
  days: [
    {
      date: '2027-01-01',
      slots: [
        {
          startAt: '2027-01-01T09:00:00.000Z',
          endAt: '2027-01-01T09:30:00.000Z',
        },
        {
          startAt: '2027-01-01T09:30:00.000Z',
          endAt: '2027-01-01T10:00:00.000Z',
        },
      ],
    },
    {
      date: '2027-01-02',
      slots: [
        {
          startAt: '2027-01-02T10:00:00.000Z',
          endAt: '2027-01-02T10:30:00.000Z',
        },
      ],
    },
  ],
}

let resolveSlots!: (slots: AvailableSlots) => void

beforeEach(() => {
  const original = Intl.DateTimeFormat.prototype.resolvedOptions
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(
    function (this: Intl.DateTimeFormat) {
      return { ...original.call(this), timeZone: 'Europe/Moscow' }
    },
  )
  getMeetingTypeSlotsMock.mockImplementation(
    () =>
      new Promise<AvailableSlots>((resolve) => {
        resolveSlots = resolve
      }),
  )
})

afterEach(() => {
  cleanup()
  getMeetingTypeSlotsMock.mockReset()
  vi.restoreAllMocks()
})

describe('Шаг «Время» гостевого мастера', () => {
  it('показывает загрузку, затем даты и готовые серверные слоты в зоне устройства', async () => {
    render(<BookingPage meetingType={meetingType} />)

    expect(
      screen.getByRole('progressbar', { name: 'Загрузка свободного времени' }),
    ).toBeTruthy()
    expect(screen.queryByText(/свободного времени нет/)).toBeNull()

    await act(async () => {
      resolveSlots(availableSlots)
    })

    expect(
      await screen.findByRole('heading', { name: 'Выберите дату и время' }),
    ).toBeTruthy()
    expect(
      screen.getByText('Часовой пояс устройства: Europe/Moscow'),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: /1 января/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /2 января/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: '12:00' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '12:30' })).toBeTruthy()
    expect(getMeetingTypeSlotsMock).toHaveBeenCalledWith(
      meetingType.id,
      'Europe/Moscow',
    )
  })

  it('показывает отдельное пустое состояние при days=[]', async () => {
    getMeetingTypeSlotsMock.mockResolvedValue({ ...availableSlots, days: [] })
    render(<BookingPage meetingType={meetingType} />)

    expect(
      await screen.findByText('На ближайшие 14 дней свободного времени нет'),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: /1 января/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'В каталог' })).toBeTruthy()
  })

  it('показывает безопасную ошибку и повторяет загрузку', async () => {
    let rejectInitial!: (reason: Error) => void
    getMeetingTypeSlotsMock
      .mockImplementationOnce(
        () =>
          new Promise<AvailableSlots>((_resolve, reject) => {
            rejectInitial = reject
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<AvailableSlots>((resolve) => {
            resolveSlots = resolve
          }),
      )
    render(<BookingPage meetingType={meetingType} />)

    await act(async () => {
      rejectInitial(new Error('private SQL details'))
    })
    expect(
      await screen.findByText('Не удалось загрузить свободное время'),
    ).toBeTruthy()
    expect(screen.queryByText(/private SQL details/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(
      screen.getByRole('progressbar', { name: 'Загрузка свободного времени' }),
    ).toBeTruthy()
    await act(async () => {
      resolveSlots(availableSlots)
    })
    expect(await screen.findByRole('button', { name: '12:00' })).toBeTruthy()
    expect(getMeetingTypeSlotsMock).toHaveBeenCalledTimes(2)
  })

  it('сбрасывает выбранный слот при смене даты и сохраняет выбор даты', async () => {
    getMeetingTypeSlotsMock.mockResolvedValue(availableSlots)
    render(<BookingPage meetingType={meetingType} />)

    const firstSlot = await screen.findByRole('button', { name: '12:00' })
    fireEvent.click(firstSlot)
    expect(firstSlot.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: /2 января/ }))
    expect(screen.getByRole('button', { name: '13:00' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '12:00' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /1 января/ }))
    expect(
      screen
        .getByRole('button', { name: '12:00' })
        .getAttribute('aria-pressed'),
    ).toBe('false')
    expect(
      screen
        .getByRole('button', { name: /1 января/ })
        .getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('перезагружает слоты при активации вкладки и сохраняет дату, потерявшую слоты', async () => {
    getMeetingTypeSlotsMock.mockResolvedValueOnce(availableSlots)
    render(<BookingPage meetingType={meetingType} />)
    fireEvent.click(await screen.findByRole('button', { name: /2 января/ }))
    expect(screen.getByRole('button', { name: '13:00' })).toBeTruthy()

    getMeetingTypeSlotsMock.mockImplementationOnce(
      () =>
        new Promise<AvailableSlots>((resolve) => {
          resolveSlots = resolve
        }),
    )
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(getMeetingTypeSlotsMock).toHaveBeenCalledTimes(2)
    expect(
      screen.getByRole('progressbar', { name: 'Загрузка свободного времени' }),
    ).toBeTruthy()

    await act(async () => {
      resolveSlots({ ...availableSlots, days: [availableSlots.days[0]] })
    })
    expect(
      await screen.findByText('В этот день нет свободного времени'),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: /1 января/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /2 января/ })).toBeNull()
    expect(
      screen.getByRole('heading', { name: 'Запись: Знакомство' }),
    ).toBeTruthy()
  })
})
