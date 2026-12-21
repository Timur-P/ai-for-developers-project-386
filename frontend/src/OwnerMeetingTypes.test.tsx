import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import {
  createOwnerMeetingType,
  getOwnerMeetingType,
  getOwnerMeetingTypes,
  getOwnerSession,
  OwnerApiError,
  type OwnerSession,
  updateOwnerMeetingType,
} from './client'
import type { OwnerMeetingType } from './meetingTypes'

vi.mock('./client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./client')>()),
  createOwnerMeetingType: vi.fn(),
  getOwnerMeetingType: vi.fn(),
  getOwnerMeetingTypes: vi.fn(),
  getOwnerSession: vi.fn(),
  updateOwnerMeetingType: vi.fn(),
}))

const getOwnerMeetingTypesMock = vi.mocked(getOwnerMeetingTypes)
const getOwnerMeetingTypeMock = vi.mocked(getOwnerMeetingType)
const createOwnerMeetingTypeMock = vi.mocked(createOwnerMeetingType)
const getOwnerSessionMock = vi.mocked(getOwnerSession)
const updateOwnerMeetingTypeMock = vi.mocked(updateOwnerMeetingType)
const session: OwnerSession = {
  login: 'owner',
  csrfToken: 'a'.repeat(64),
}
const activeType: OwnerMeetingType = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Знакомство',
  description: 'Полное описание встречи для владельца.',
  durationMinutes: 30,
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
}
const archivedType: OwnerMeetingType = {
  ...activeType,
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Старый формат',
  status: 'archived',
}

beforeEach(() => {
  window.history.replaceState({}, '', '/owner/meeting-types')
  getOwnerSessionMock.mockResolvedValue(session)
  getOwnerMeetingTypesMock.mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  window.history.replaceState({}, '', '/')
})

describe('Каталог типов владельца', () => {
  it('показывает загрузку, карточки активных типов и отдельный архив с пустым состоянием', async () => {
    let resolveActive!: (types: OwnerMeetingType[]) => void
    getOwnerMeetingTypesMock.mockImplementationOnce(
      () =>
        new Promise<OwnerMeetingType[]>((resolve) => {
          resolveActive = resolve
        }),
    )
    render(<App />)

    expect(await screen.findByText('Загрузка типов встреч…')).toBeTruthy()
    expect(screen.queryByText(activeType.name)).toBeNull()

    await act(async () => {
      resolveActive([activeType])
    })

    expect(
      await screen.findByRole('heading', { name: activeType.name }),
    ).toBeTruthy()
    expect(screen.getByText(activeType.description)).toBeTruthy()
    expect(screen.getByText('30 минут')).toBeTruthy()
    expect(getOwnerMeetingTypesMock).toHaveBeenCalledWith('active')

    getOwnerMeetingTypesMock.mockResolvedValueOnce([])
    fireEvent.click(screen.getByRole('tab', { name: 'Архив' }))

    expect(await screen.findByText('Архив пуст')).toBeTruthy()
    expect(screen.queryByText(activeType.name)).toBeNull()
    expect(getOwnerMeetingTypesMock).toHaveBeenLastCalledWith('archived')
  })

  it('показывает пустые активные типы и карточку архивного типа', async () => {
    getOwnerMeetingTypesMock
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([archivedType])
    render(<App />)

    expect(await screen.findByText('Нет активных типов встреч')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Создать тип встречи' }),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: 'Архив' }))
    expect(
      await screen.findByRole('heading', { name: archivedType.name }),
    ).toBeTruthy()
  })

  it('открывает отдельную форму активного типа и загружает его серверные значения', async () => {
    getOwnerMeetingTypesMock.mockResolvedValueOnce([activeType])
    getOwnerMeetingTypeMock.mockResolvedValueOnce(activeType)
    render(<App />)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Редактировать' }),
    )

    expect(window.location.pathname).toBe(
      `/owner/meeting-types/${activeType.id}/edit`,
    )
    expect(getOwnerMeetingTypeMock).toHaveBeenCalledWith(activeType.id)
    expect(
      await screen.findByRole('heading', {
        name: 'Редактирование типа встречи',
      }),
    ).toBeTruthy()
    expect(screen.getByLabelText(/^Название/)).toHaveProperty(
      'value',
      activeType.name,
    )
    expect(screen.getByLabelText(/^Описание/)).toHaveProperty(
      'value',
      activeType.description,
    )
    expect(screen.getByLabelText(/^Длительность/)).toHaveProperty('value', '30')
    expect(
      screen.getByText(
        'Изменения применяются только к новым бронированиям. Существующие встречи и их условия не изменятся.',
      ),
    ).toBeTruthy()
  })

  it('сохраняет через PATCH, блокирует кнопку и возвращается к свежему серверному списку', async () => {
    window.history.replaceState(
      {},
      '',
      `/owner/meeting-types/${activeType.id}/edit`,
    )
    getOwnerMeetingTypeMock.mockResolvedValueOnce(activeType)
    let resolveUpdate!: (meetingType: OwnerMeetingType) => void
    updateOwnerMeetingTypeMock.mockImplementationOnce(
      () =>
        new Promise<OwnerMeetingType>((resolve) => {
          resolveUpdate = resolve
        }),
    )
    render(<App />)

    fireEvent.change(await screen.findByLabelText(/^Название/), {
      target: { value: '  Новое название  ' },
    })
    fireEvent.change(screen.getByLabelText(/^Описание/), {
      target: { value: '  Новое описание  ' },
    })
    fireEvent.change(screen.getByLabelText(/^Длительность/), {
      target: { value: '45' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }))

    expect(updateOwnerMeetingTypeMock).toHaveBeenCalledWith(
      activeType.id,
      {
        name: 'Новое название',
        description: 'Новое описание',
        durationMinutes: 45,
      },
      session.csrfToken,
    )
    expect(
      screen
        .getByRole('button', { name: 'Сохраняем…' })
        .hasAttribute('disabled'),
    ).toBe(true)

    const updated = {
      ...activeType,
      name: 'Название от сервера',
      description: 'Описание от сервера',
      durationMinutes: 45,
    }
    getOwnerMeetingTypesMock.mockResolvedValueOnce([updated])
    await act(async () => {
      resolveUpdate(updated)
    })

    expect(window.location.pathname).toBe('/owner/meeting-types')
    expect(
      await screen.findByRole('heading', { name: updated.name }),
    ).toBeTruthy()
    expect(screen.getByText(updated.description)).toBeTruthy()
    expect(getOwnerMeetingTypesMock).toHaveBeenLastCalledWith('active')
    expect(updateOwnerMeetingTypeMock).toHaveBeenCalledOnce()
  })

  it('показывает ограничения полей редактирования и не отправляет невалидный PATCH', async () => {
    window.history.replaceState(
      {},
      '',
      `/owner/meeting-types/${activeType.id}/edit`,
    )
    getOwnerMeetingTypeMock.mockResolvedValueOnce(activeType)
    render(<App />)

    fireEvent.change(await screen.findByLabelText(/^Название/), {
      target: { value: '   ' },
    })
    fireEvent.change(screen.getByLabelText(/^Длительность/), {
      target: { value: '4.5' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }))

    expect(
      await screen.findByText('Введите название длиной от 1 до 100 символов'),
    ).toBeTruthy()
    expect(
      screen.getByText('Введите целую длительность от 5 до 480 минут'),
    ).toBeTruthy()
    expect(updateOwnerMeetingTypeMock).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Название/)).toHaveProperty('value', '   ')
    expect(screen.getByLabelText(/^Длительность/)).toHaveProperty(
      'value',
      '4.5',
    )
  })

  it('показывает серверные ошибки полей редактирования и сохраняет черновик', async () => {
    window.history.replaceState(
      {},
      '',
      `/owner/meeting-types/${activeType.id}/edit`,
    )
    getOwnerMeetingTypeMock.mockResolvedValueOnce(activeType)
    updateOwnerMeetingTypeMock.mockRejectedValueOnce(
      new OwnerApiError(422, 'Проверьте поля формы', [
        { field: 'name', message: 'Название не принято сервером' },
      ]),
    )
    render(<App />)

    fireEvent.change(await screen.findByLabelText(/^Название/), {
      target: { value: 'Черновик' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }))

    expect(await screen.findByText('Название не принято сервером')).toBeTruthy()
    expect(screen.getByLabelText(/^Название/)).toHaveProperty(
      'value',
      'Черновик',
    )
    expect(screen.getByLabelText(/^Описание/)).toHaveProperty(
      'value',
      activeType.description,
    )
    expect(screen.getByRole('alert').textContent).toBe('Проверьте поля формы')
  })

  it('при архивировании во время редактирования открывает свежий архивный список', async () => {
    window.history.replaceState(
      {},
      '',
      `/owner/meeting-types/${activeType.id}/edit`,
    )
    getOwnerMeetingTypeMock.mockResolvedValueOnce(activeType)
    updateOwnerMeetingTypeMock.mockRejectedValueOnce(
      new OwnerApiError(409, 'Архивный тип встречи нельзя редактировать'),
    )
    getOwnerMeetingTypesMock.mockResolvedValueOnce([archivedType])
    render(<App />)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Сохранить изменения' }),
    )

    expect(
      await screen.findByRole('heading', { name: archivedType.name }),
    ).toBeTruthy()
    expect(window.location.pathname).toBe('/owner/meeting-types')
    expect(window.location.search).toBe('?status=archived')
    expect(getOwnerMeetingTypesMock).toHaveBeenLastCalledWith('archived')
    expect(screen.queryByRole('button', { name: 'Редактировать' })).toBeNull()
  })

  it('сохраняет черновик редактирования при сетевой ошибке и не повторяет PATCH автоматически', async () => {
    window.history.replaceState(
      {},
      '',
      `/owner/meeting-types/${activeType.id}/edit`,
    )
    getOwnerMeetingTypeMock.mockResolvedValueOnce(activeType)
    updateOwnerMeetingTypeMock.mockRejectedValueOnce(new Error('network down'))
    render(<App />)

    fireEvent.change(await screen.findByLabelText(/^Название/), {
      target: { value: 'Несохранённое название' },
    })
    fireEvent.change(screen.getByLabelText(/^Описание/), {
      target: { value: 'Несохранённое описание' },
    })
    fireEvent.change(screen.getByLabelText(/^Длительность/), {
      target: { value: '60' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }))

    expect(
      await screen.findByText(
        'Не удалось сохранить изменения. Повторите попытку',
      ),
    ).toBeTruthy()
    expect(screen.getByLabelText(/^Название/)).toHaveProperty(
      'value',
      'Несохранённое название',
    )
    expect(screen.getByLabelText(/^Описание/)).toHaveProperty(
      'value',
      'Несохранённое описание',
    )
    expect(screen.getByLabelText(/^Длительность/)).toHaveProperty('value', '60')
    expect(
      screen
        .getByRole('button', { name: 'Сохранить изменения' })
        .hasAttribute('disabled'),
    ).toBe(false)
    expect(updateOwnerMeetingTypeMock).toHaveBeenCalledOnce()
    expect(window.location.pathname).toBe(
      `/owner/meeting-types/${activeType.id}/edit`,
    )
  })

  it('создаёт тип на отдельной странице и после 201 возвращается к свежему активному списку', async () => {
    getOwnerMeetingTypesMock.mockResolvedValueOnce([])
    let resolveCreation!: (meetingType: OwnerMeetingType) => void
    createOwnerMeetingTypeMock.mockImplementationOnce(
      () =>
        new Promise<OwnerMeetingType>((resolve) => {
          resolveCreation = resolve
        }),
    )
    render(<App />)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Создать тип встречи' }),
    )
    expect(window.location.pathname).toBe('/owner/meeting-types/new')
    expect(
      screen.getByRole('heading', { name: 'Новый тип встречи' }),
    ).toBeTruthy()

    fireEvent.change(screen.getByLabelText(/^Название/), {
      target: { value: '  Знакомство  ' },
    })
    fireEvent.change(screen.getByLabelText(/^Описание/), {
      target: { value: '  Обсудим задачу.  ' },
    })
    fireEvent.change(screen.getByLabelText(/^Длительность/), {
      target: { value: '45' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Создать тип' }))

    expect(createOwnerMeetingTypeMock).toHaveBeenCalledWith(
      {
        name: 'Знакомство',
        description: 'Обсудим задачу.',
        durationMinutes: 45,
      },
      session.csrfToken,
    )
    expect(
      screen
        .getByRole('button', { name: 'Сохраняем…' })
        .hasAttribute('disabled'),
    ).toBe(true)

    getOwnerMeetingTypesMock.mockResolvedValueOnce([
      { ...activeType, name: 'Знакомство', durationMinutes: 45 },
    ])
    await act(async () => {
      resolveCreation({
        ...activeType,
        name: 'Знакомство',
        durationMinutes: 45,
      })
    })

    expect(window.location.pathname).toBe('/owner/meeting-types')
    expect(
      await screen.findByRole('heading', { name: 'Знакомство' }),
    ).toBeTruthy()
    expect(createOwnerMeetingTypeMock).toHaveBeenCalledOnce()
    expect(getOwnerMeetingTypesMock).toHaveBeenLastCalledWith('active')
  })

  it('показывает границы полей у формы и не отправляет невалидные значения', async () => {
    window.history.replaceState({}, '', '/owner/meeting-types/new')
    render(<App />)

    fireEvent.change(await screen.findByLabelText(/^Название/), {
      target: { value: '   ' },
    })
    fireEvent.change(screen.getByLabelText(/^Описание/), {
      target: { value: 'Описание' },
    })
    fireEvent.change(screen.getByLabelText(/^Длительность/), {
      target: { value: '4.5' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Создать тип' }))

    expect(
      await screen.findByText('Введите название длиной от 1 до 100 символов'),
    ).toBeTruthy()
    expect(
      screen.getByText('Введите целую длительность от 5 до 480 минут'),
    ).toBeTruthy()
    expect(createOwnerMeetingTypeMock).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Название/)).toHaveProperty('value', '   ')
    expect(screen.getByLabelText(/^Длительность/)).toHaveProperty(
      'value',
      '4.5',
    )
  })

  it('показывает серверные fieldErrors у полей и сохраняет форму', async () => {
    window.history.replaceState({}, '', '/owner/meeting-types/new')
    createOwnerMeetingTypeMock.mockRejectedValueOnce(
      new OwnerApiError(422, 'Проверьте поля формы', [
        { field: 'name', message: 'Название не принято сервером' },
      ]),
    )
    render(<App />)

    fireEvent.change(await screen.findByLabelText(/^Название/), {
      target: { value: 'Звонок' },
    })
    fireEvent.change(screen.getByLabelText(/^Описание/), {
      target: { value: 'Описание звонка' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Создать тип' }))

    expect(await screen.findByText('Название не принято сервером')).toBeTruthy()
    expect(screen.getByLabelText(/^Название/)).toHaveProperty('value', 'Звонок')
    expect(screen.getByLabelText(/^Описание/)).toHaveProperty(
      'value',
      'Описание звонка',
    )
    expect(createOwnerMeetingTypeMock).toHaveBeenCalledOnce()
  })

  it('сохраняет значения при неизвестном результате и не повторяет создание автоматически', async () => {
    window.history.replaceState({}, '', '/owner/meeting-types/new')
    createOwnerMeetingTypeMock.mockRejectedValueOnce(new Error('network down'))
    render(<App />)

    fireEvent.change(await screen.findByLabelText(/^Название/), {
      target: { value: 'Длинное знакомство' },
    })
    fireEvent.change(screen.getByLabelText(/^Описание/), {
      target: { value: 'Введённое описание должно сохраниться.' },
    })
    fireEvent.change(screen.getByLabelText(/^Длительность/), {
      target: { value: '60' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Создать тип' }))

    expect(
      await screen.findByText(
        'Не удалось создать тип встречи. Проверьте список перед повторной попыткой',
      ),
    ).toBeTruthy()
    expect(screen.getByLabelText(/^Название/)).toHaveProperty(
      'value',
      'Длинное знакомство',
    )
    expect(screen.getByLabelText(/^Описание/)).toHaveProperty(
      'value',
      'Введённое описание должно сохраниться.',
    )
    expect(screen.getByLabelText(/^Длительность/)).toHaveProperty('value', '60')
    expect(createOwnerMeetingTypeMock).toHaveBeenCalledOnce()
    expect(window.location.pathname).toBe('/owner/meeting-types/new')
    expect(
      screen
        .getByRole('button', { name: 'Создать тип' })
        .hasAttribute('disabled'),
    ).toBe(false)
  })
})
