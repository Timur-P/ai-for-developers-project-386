import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BookingPage from './BookingPage'
import { getMeetingTypeSlots, createBooking, OwnerApiError } from './client'
import type { MeetingType } from './meetingTypes'
import type { components } from './client/api'

vi.mock('./client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./client')>()
  return {
    ...actual,
    getMeetingTypeSlots: vi.fn(),
    createBooking: vi.fn(),
  }
})

type AvailableSlots = components['schemas']['AvailableSlots']

const getMeetingTypeSlotsMock = vi.mocked(getMeetingTypeSlots)
const createBookingMock = vi.mocked(createBooking)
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
  createBookingMock.mockReset()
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

describe('Шаги «Данные → Проверка»', () => {
  it('сохраняет контакты и слот при навигации, блокирует подтверждение и показывает успех без контактов', async () => {
    getMeetingTypeSlotsMock.mockResolvedValue(availableSlots)
    let resolveBooking!: (
      value: components['schemas']['BookingConfirmation'],
    ) => void
    createBookingMock.mockImplementation(
      () =>
        new Promise<components['schemas']['BookingConfirmation']>((resolve) => {
          resolveBooking = resolve
        }),
    )
    render(<BookingPage meetingType={meetingType} />)

    fireEvent.click(await screen.findByRole('button', { name: '12:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }))
    fireEvent.change(screen.getByLabelText(/Имя/), {
      target: { value: 'Ада Лавлейс' },
    })
    fireEvent.change(screen.getByLabelText(/Телефон/), {
      target: { value: '+7 (999) 123-45-67' },
    })
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'ada@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Комментарий'), {
      target: { value: 'Обсудить проект' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }))

    expect(
      screen.getByRole('heading', { name: 'Проверьте запись' }),
    ).toBeTruthy()
    expect(screen.getByText(/1 января 2027/)).toBeTruthy()
    expect(screen.getByText('12:00–12:30')).toBeTruthy()
    expect(screen.getByText('30 минут')).toBeTruthy()
    expect(screen.getByText('Ада Лавлейс')).toBeTruthy()
    expect(screen.getByText('ada@example.com')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
    expect(screen.getByLabelText(/Имя/)).toHaveProperty('value', 'Ада Лавлейс')
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }))
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить запись' }))

    const pendingButton = screen.getByRole('button', {
      name: 'Подтверждаем…',
    }) as HTMLButtonElement
    expect(pendingButton.disabled).toBe(true)
    expect(createBookingMock).toHaveBeenCalledWith(expect.any(String), {
      meetingTypeId: meetingType.id,
      startAt: '2027-01-01T09:00:00.000Z',
      expectedDurationMinutes: 30,
      guest: {
        name: 'Ада Лавлейс',
        phone: '+7 (999) 123-45-67',
        email: 'ada@example.com',
        comment: 'Обсудить проект',
      },
    })

    await act(async () => {
      resolveBooking({
        booking: {
          meetingType: {
            name: 'Знакомство',
            description: 'Обсудим задачу.',
            durationMinutes: 30,
          },
          startAt: '2027-01-01T09:00:00.000Z',
          endAt: '2027-01-01T09:30:00.000Z',
          status: 'confirmed',
        },
        confirmationToken: 'test-confirmation-token',
      })
    })

    expect(
      await screen.findByRole('heading', { name: 'Запись подтверждена' }),
    ).toBeTruthy()
    expect(screen.getByText('Обсудим задачу.')).toBeTruthy()
    expect(screen.getByText('Начало: 12:00')).toBeTruthy()
    expect(screen.getByText('Окончание: 12:30')).toBeTruthy()
    expect(screen.getByText('Длительность: 30 минут')).toBeTruthy()
    expect(screen.queryByText('Ада Лавлейс')).toBeNull()
    expect(screen.queryByText('ada@example.com')).toBeNull()

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Скопировать ссылку' }))
    expect(writeText).toHaveBeenCalledWith(
      'http://localhost:3000/confirmation/test-confirmation-token',
    )
    expect(await screen.findByText('Ссылка скопирована')).toBeTruthy()
    expect(window.location.pathname).toBe(
      '/confirmation/test-confirmation-token',
    )
  })
})

describe('Восстановление после ошибок создания', () => {
  async function openReview(name = 'Ада', phone = '+79991234567') {
    fireEvent.click(await screen.findByRole('button', { name: '12:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }))
    fireEvent.change(screen.getByLabelText(/Имя/), { target: { value: name } })
    fireEvent.change(screen.getByLabelText(/Телефон/), {
      target: { value: phone },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }))
  }

  it('при VALIDATION_ERROR возвращает к полям без потери значений и слота', async () => {
    getMeetingTypeSlotsMock.mockResolvedValue(availableSlots)
    createBookingMock.mockRejectedValue(
      new OwnerApiError(
        422,
        'Проверьте данные гостя',
        [
          { field: 'guest.name', message: 'Введите имя' },
          { field: 'guest.phone', message: 'Введите телефон E.164' },
        ],
        'VALIDATION_ERROR',
      ),
    )
    render(<BookingPage meetingType={meetingType} />)
    await openReview(' ', '999')

    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить запись' }))
    expect(await screen.findByText('Введите имя')).toBeTruthy()
    expect(screen.getByText('Введите телефон E.164')).toBeTruthy()
    expect(screen.getByLabelText(/Имя/)).toHaveProperty('value', ' ')
    expect(screen.getByLabelText(/Телефон/)).toHaveProperty('value', '999')

    fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
    expect(
      screen
        .getByRole('button', { name: '12:00' })
        .getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('при SLOT_CONFLICT обновляет слоты, сбрасывает время и сохраняет контакты', async () => {
    getMeetingTypeSlotsMock.mockResolvedValue(availableSlots)
    createBookingMock.mockRejectedValue(
      new OwnerApiError(
        409,
        'Выбранное время больше недоступно. Выберите другое',
        [],
        'SLOT_CONFLICT',
      ),
    )
    render(<BookingPage meetingType={meetingType} />)
    await openReview()

    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить запись' }))
    expect(
      await screen.findByText(
        'Выбранное время больше недоступно. Выберите другое',
      ),
    ).toBeTruthy()
    expect(getMeetingTypeSlotsMock).toHaveBeenCalledTimes(2)
    expect(
      (await screen.findByRole('button', { name: '12:00' })).getAttribute(
        'aria-pressed',
      ),
    ).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: '12:30' }))
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }))
    expect(screen.getByLabelText(/Имя/)).toHaveProperty('value', 'Ада')
    expect(screen.getByLabelText(/Телефон/)).toHaveProperty(
      'value',
      '+79991234567',
    )
  })
})
