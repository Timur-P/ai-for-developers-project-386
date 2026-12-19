import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import HomePage from './HomePage'
import type { MeetingType } from './meetingTypes'

const meetingTypes: MeetingType[] = [
  {
    id: 1,
    name: 'Знакомство',
    description: 'Обсудим вашу задачу и ответим на вопросы.',
    durationMinutes: 30,
    hasAvailableSlots: true,
  },
  {
    id: 2,
    name: 'Консультация',
    description: 'Подробно разберём выбранную тему.',
    durationMinutes: 60,
    hasAvailableSlots: false,
  },
]

function renderHomePage(types: MeetingType[] = []) {
  return render(
    <HomePage meetingTypes={types} onSelectMeetingType={() => undefined} />,
  )
}

afterEach(cleanup)

describe('Главная страница', () => {
  it('рассказывает о сервисе и условиях записи', () => {
    renderHomePage()

    expect(
      screen.getByRole('heading', { name: 'Календарь звонков' }),
    ).toBeTruthy()
    expect(
      screen.getByText(
        'Выберите тип встречи и удобное время для звонка. Регистрация не требуется.',
      ),
    ).toBeTruthy()
    expect(
      screen.getByText('Доступны слоты на ближайшие 14 дней.'),
    ).toBeTruthy()
  })

  it('сообщает гостю о пустом каталоге', () => {
    renderHomePage()

    expect(
      screen.getByText('Владелец пока не добавил типы встреч'),
    ).toBeTruthy()
  })

  it('предлагает выбрать время только для типа встречи со свободными слотами', () => {
    renderHomePage(meetingTypes)

    expect(screen.getByRole('button', { name: 'Выбрать время' })).toBeTruthy()
    expect(
      screen
        .getByRole('button', { name: 'Нет свободного времени' })
        .hasAttribute('disabled'),
    ).toBe(true)
  })

  it('показывает типы встреч с описанием и длительностью в порядке создания', () => {
    renderHomePage(meetingTypes)

    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(['Знакомство', 'Консультация'])
    expect(
      screen.getByText('Обсудим вашу задачу и ответим на вопросы.'),
    ).toBeTruthy()
    expect(screen.getByText('Подробно разберём выбранную тему.')).toBeTruthy()
    expect(screen.getByText('30 минут')).toBeTruthy()
    expect(screen.getByText('60 минут')).toBeTruthy()
  })
})
