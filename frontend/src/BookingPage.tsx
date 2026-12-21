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
  TextField,
  Typography,
} from '@mui/material'
import {
  createBooking,
  getMeetingTypeSlots,
  OwnerApiError,
  type AvailableSlots,
  type BookingConfirmation,
} from './client'
import type { MeetingType } from './meetingTypes'

interface BookingPageProps {
  meetingType: MeetingType
  onBackToCatalog?: () => void
}

interface GuestValues {
  name: string
  phone: string
  email: string
  comment: string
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

function formatFullDate(startAt: string, timeZone: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(new Date(startAt))
}

function formatTimeRange(startAt: string, endAt: string, timeZone: string) {
  return `${formatTime(startAt, timeZone)}–${formatTime(endAt, timeZone)}`
}

export default function BookingPage({
  meetingType,
  onBackToCatalog,
}: BookingPageProps) {
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const [step, setStep] = useState(0)
  const [availability, setAvailability] = useState<AvailableSlots>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [selectedDate, setSelectedDate] = useState<string>()
  const [selectedSlot, setSelectedSlot] = useState<string>()
  const [guest, setGuest] = useState<GuestValues>({
    name: '',
    phone: '',
    email: '',
    comment: '',
  })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string>()
  const [slotError, setSlotError] = useState<string>()
  const [confirmation, setConfirmation] = useState<BookingConfirmation>()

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
  const selectedSlotDetails = availability?.days
    .flatMap((day) => day.slots)
    .find((slot) => slot.startAt === selectedSlot)

  const reloadAfterConflict = (message: string) => {
    setSelectedSlot(undefined)
    setSlotError(message)
    setAvailability(undefined)
    setStep(0)
    setLoadAttempt((attempt) => attempt + 1)
  }

  const submitBooking = async () => {
    if (!selectedSlotDetails || submitting) return
    setSubmitting(true)
    setSubmitError(undefined)
    setFieldErrors({})
    try {
      const result = await createBooking(crypto.randomUUID(), {
        meetingTypeId: meetingType.id,
        startAt: selectedSlotDetails.startAt,
        expectedDurationMinutes: meetingType.durationMinutes,
        guest: {
          name: guest.name,
          phone: guest.phone,
          email: guest.email || null,
          comment: guest.comment || null,
        },
      })
      setConfirmation(result)
    } catch (error) {
      if (error instanceof OwnerApiError && error.code === 'VALIDATION_ERROR') {
        setFieldErrors(
          Object.fromEntries(
            error.fieldErrors.map((fieldError) => [
              fieldError.field,
              fieldError.message,
            ]),
          ),
        )
        setStep(1)
      } else if (
        error instanceof OwnerApiError &&
        (error.code === 'SLOT_CONFLICT' ||
          error.code === 'SLOT_UNAVAILABLE' ||
          error.code === 'SLOT_INVALID')
      ) {
        reloadAfterConflict(
          'Выбранное время больше недоступно. Выберите другое',
        )
      } else if (error instanceof OwnerApiError) {
        setSubmitError(error.message)
      } else {
        setSubmitError('Не удалось создать запись. Повторите попытку')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (confirmation) {
    const { booking } = confirmation
    return (
      <Container component="main" maxWidth="md" sx={{ py: 6 }}>
        <Stack spacing={3}>
          <Typography component="h1" variant="h3">
            Запись подтверждена
          </Typography>
          <Typography variant="h5">{booking.meetingType.name}</Typography>
          <Typography>
            {formatFullDate(booking.startAt, deviceTimeZone)}
          </Typography>
          <Typography>
            {formatTimeRange(booking.startAt, booking.endAt, deviceTimeZone)}
          </Typography>
          <Typography>{booking.meetingType.durationMinutes} минут</Typography>
          <Typography>Статус: подтверждена</Typography>
          <Typography color="text.secondary">
            Часовой пояс устройства: {deviceTimeZone}
          </Typography>
          <Box>
            <Button
              component="a"
              variant="outlined"
              href={`/confirmation/${confirmation.confirmationToken}`}
            >
              Открыть подтверждение
            </Button>
          </Box>
          {onBackToCatalog && (
            <Box>
              <Button onClick={onBackToCatalog}>В каталог</Button>
            </Box>
          )}
        </Stack>
      </Container>
    )
  }

  return (
    <Container component="main" maxWidth="md" sx={{ py: 6 }}>
      <Stack spacing={4}>
        <Typography component="h1" variant="h3">
          Запись: {meetingType.name}
        </Typography>
        <Stepper activeStep={step} alternativeLabel>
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

        {step === 0 && (
          <Box component="section">
            <Typography component="h2" variant="h5" gutterBottom>
              Выберите дату и время
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>
              Часовой пояс устройства: {deviceTimeZone}
            </Typography>
            {slotError && <Alert severity="warning">{slotError}</Alert>}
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
                        setSlotError(undefined)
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
                          slot.startAt === selectedSlot
                            ? 'contained'
                            : 'outlined'
                        }
                        onClick={() => {
                          setSelectedSlot(slot.startAt)
                          setSlotError(undefined)
                        }}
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
                <Box>
                  <Button
                    variant="contained"
                    disabled={!selectedSlot}
                    onClick={() => setStep(1)}
                  >
                    Далее
                  </Button>
                </Box>
              </Stack>
            )}
          </Box>
        )}

        {step === 1 && (
          <Box component="section">
            <Typography component="h2" variant="h5" gutterBottom>
              Данные гостя
            </Typography>
            <Stack spacing={3}>
              <TextField
                label="Имя"
                required
                value={guest.name}
                error={Boolean(fieldErrors['guest.name'])}
                helperText={fieldErrors['guest.name']}
                onChange={(event) =>
                  setGuest({ ...guest, name: event.target.value })
                }
              />
              <TextField
                label="Телефон"
                required
                value={guest.phone}
                error={Boolean(fieldErrors['guest.phone'])}
                helperText={fieldErrors['guest.phone']}
                onChange={(event) =>
                  setGuest({ ...guest, phone: event.target.value })
                }
              />
              <TextField
                label="Email"
                value={guest.email}
                error={Boolean(fieldErrors['guest.email'])}
                helperText={fieldErrors['guest.email']}
                onChange={(event) =>
                  setGuest({ ...guest, email: event.target.value })
                }
              />
              <TextField
                label="Комментарий"
                multiline
                minRows={3}
                value={guest.comment}
                error={Boolean(fieldErrors['guest.comment'])}
                helperText={fieldErrors['guest.comment']}
                onChange={(event) =>
                  setGuest({ ...guest, comment: event.target.value })
                }
              />
              <Stack direction="row" spacing={2}>
                <Button onClick={() => setStep(0)}>Назад</Button>
                <Button variant="contained" onClick={() => setStep(2)}>
                  Далее
                </Button>
              </Stack>
            </Stack>
          </Box>
        )}

        {step === 2 && selectedSlotDetails && availability && (
          <Box component="section">
            <Typography component="h2" variant="h5" gutterBottom>
              Проверьте запись
            </Typography>
            <Stack spacing={2}>
              <Typography>Тип: {meetingType.name}</Typography>
              <Typography>
                Дата:{' '}
                {formatFullDate(
                  selectedSlotDetails.startAt,
                  availability.timeZone,
                )}
              </Typography>
              <Typography>
                {formatTimeRange(
                  selectedSlotDetails.startAt,
                  selectedSlotDetails.endAt,
                  availability.timeZone,
                )}
              </Typography>
              <Typography>{meetingType.durationMinutes} минут</Typography>
              <Typography>{guest.name}</Typography>
              <Typography>{guest.phone}</Typography>
              {guest.email && <Typography>{guest.email}</Typography>}
              {guest.comment && <Typography>{guest.comment}</Typography>}
              <Typography color="text.secondary">
                Часовой пояс устройства: {availability.timeZone}
              </Typography>
              {submitError && <Alert severity="error">{submitError}</Alert>}
              <Stack direction="row" spacing={2}>
                <Button disabled={submitting} onClick={() => setStep(1)}>
                  Назад
                </Button>
                <Button
                  variant="contained"
                  disabled={submitting}
                  onClick={submitBooking}
                >
                  {submitting ? 'Подтверждаем…' : 'Подтвердить запись'}
                </Button>
              </Stack>
            </Stack>
          </Box>
        )}
      </Stack>
    </Container>
  )
}
