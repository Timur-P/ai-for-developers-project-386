import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App'

afterEach(() => {
  cleanup()
  window.history.replaceState({}, '', '/')
})

describe('Переход к записи', () => {
  it('открывает заглушку записи для выбранного типа встречи', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Выбрать время' }))

    expect(
      screen.getByRole('heading', { name: 'Запись: Знакомство' }),
    ).toBeTruthy()
    expect(
      screen.getByText('Выбор свободного слота появится на следующем шаге.'),
    ).toBeTruthy()
    expect(window.location.pathname).toBe('/booking')
    expect(window.location.search).toBe('?type=1')
  })

  it('возвращает на главную при переходе назад в браузере', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать время' }))

    window.history.back()

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Календарь звонков' }),
      ).toBeTruthy()
    })
    expect(window.location.pathname).toBe('/')
  })
})
