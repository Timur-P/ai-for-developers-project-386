import { useEffect, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Typography,
} from '@mui/material'
import { getMeetingTypeSlots, type AvailableSlots } from './client'
import type { MeetingType } from './meetingTypes'

interface BookingPageProps {
  meetingType: MeetingType
  onBackToCatalog?: () => void
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00.000Z`))
}

function formatTime(startAt: string, timeZone: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(startAt))
}

export default function BookingPage({
  meetingType,
  onBackToCatalog,
}: BookingPageProps) {
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const [availability, setAvailability] = useState<AvailableSlots>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [selectedDate, setSelectedDate] = useState<string>()
  const [selectedSlot, setSelectedSlot] = useState<string>()

  useEffect(() => {
    let active = true
    getMeetingTypeSlots(meetingType.id, deviceTimeZone)
      .then((result) => {
        if (!active) return
        setAvailability(result)
        setLoadError(false)
        setSelectedDate((current) => current ?? result.days[0]?.date)
      })
      .catch(() => {
        if (active) setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [deviceTimeZone, loadAttempt, meetingType.id])

  useEffect(() => {
    const reload = () => {
      if (document.visibilityState !== 'visible') return
      setAvailability(undefined)
      setLoadError(false)
      setSelectedSlot(undefined)
      setLoadAttempt((attempt) => attempt + 1)
    }
    document.addEventListener('visibilitychange', reload)
    return () => document.removeEventListener('visibilitychange', reload)
  }, [])

  const selectedDay = availability?.days.find(
    (day) => day.date === selectedDate,
  )

  return (
    <Container component="main" maxWidth="md" sx={{ py: 6 }}>
      <Stack spacing={4}>
        <Typography component="h1" variant="h3">
          Запись: {meetingType.name}
        </Typography>
        <Stepper activeStep={0} alternativeLabel>
          <Step>
            <StepLabel>Время</StepLabel>
          </Step>
          <Step>
            <StepLabel>Данные</StepLabel>
          </Step>
          <Step>
            <StepLabel>Проверка</StepLabel>
          </Step>
        </Stepper>
        <Box component="section">
          <Typography component="h2" variant="h5" gutterBottom>
            Выберите дату и время
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            Часовой пояс устройства: {deviceTimeZone}
          </Typography>
          {loadError ? (
            <Alert
              severity="error"
              action={
                <Button
                  color="inherit"
                  onClick={() => {
                    setAvailability(undefined)
                    setLoadError(false)
                    setLoadAttempt((attempt) => attempt + 1)
                  }}
                >
                  Повторить
                </Button>
              }
            >
              Не удалось загрузить свободное время
            </Alert>
          ) : !availability ? (
            <Stack spacing={2} sx={{ alignItems: 'center', py: 4 }}>
              <CircularProgress aria-label="Загрузка свободного времени" />
              <Typography>Загружаем свободное время…</Typography>
            </Stack>
          ) : availability.days.length === 0 ? (
            <Stack spacing={2}>
              <Alert severity="info">
                На ближайшие 14 дней свободного времени нет
              </Alert>
              <Button
                variant="outlined"
                onClick={onBackToCatalog ?? (() => window.history.back())}
                sx={{ alignSelf: 'flex-start' }}
              >
                В каталог
              </Button>
            </Stack>
          ) : (
            <Stack spacing={3}>
              <Stack direction="row" spacing={1} sx={{ overflowX: 'auto' }}>
                {availability.days.map((day) => (
                  <Button
                    key={day.date}
                    aria-pressed={day.date === selectedDate}
                    variant={
                      day.date === selectedDate ? 'contained' : 'outlined'
                    }
                    onClick={() => {
                      setSelectedDate(day.date)
                      setSelectedSlot(undefined)
                    }}
                    sx={{ minWidth: 110 }}
                  >
                    {formatDate(day.date)}
                  </Button>
                ))}
              </Stack>
              <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{ flexWrap: 'wrap' }}
              >
                {selectedDay ? (
                  selectedDay.slots.map((slot) => (
                    <Button
                      key={slot.startAt}
                      aria-pressed={slot.startAt === selectedSlot}
                      variant={
                        slot.startAt === selectedSlot ? 'contained' : 'outlined'
                      }
                      onClick={() => setSelectedSlot(slot.startAt)}
                    >
                      {formatTime(slot.startAt, availability.timeZone)}
                    </Button>
                  ))
                ) : (
                  <Alert severity="info">
                    В этот день нет свободного времени
                  </Alert>
                )}
              </Stack>
            </Stack>
          )}
        </Box>
      </Stack>
    </Container>
  )
}
