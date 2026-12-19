export interface MeetingType {
  id: number
  name: string
  description: string
  durationMinutes: number
  hasAvailableSlots: boolean
}

export const meetingTypes: MeetingType[] = [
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
