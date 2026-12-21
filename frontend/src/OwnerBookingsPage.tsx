import { useEffect, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  CardContent,
  Link,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material'
import {
  getOwnerAvailability,
  getOwnerBookings,
  OwnerApiError,
  type OwnerBooking,
  type OwnerBookingCollection,
  type OwnerBookingView,
} from './client'
import { navigate } from './navigation'

interface LoadedBookings {
  collection: OwnerBookingCollection
  timeZone: string
}

function formatDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value))
}

function formatTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value))
}

function formatDuration(minutes: number) {
  const lastTwo = minutes % 100
  const last = minutes % 10
  const suffix =
    lastTwo >= 11 && lastTwo <= 14
      ? 'минут'
      : last === 1
        ? 'минута'
        : last >= 2 && last <= 4
          ? 'минуты'
          : 'минут'
  return `${minutes} ${suffix}`
}

function BookingCard({
  booking,
  timeZone,
}: {
  booking: OwnerBooking
  timeZone: string
}) {
  return (
    <Card component="article" variant="outlined">
      <CardContent>
        <Stack spacing={1}>
          <Typography component="h3" variant="h6">
            {booking.meetingTypeSnapshot.name}
          </Typography>
          <Typography>{formatDate(booking.startAt, timeZone)}</Typography>
          <Typography>
            {formatTime(booking.startAt, timeZone)}–
            {formatTime(booking.endAt, timeZone)}
          </Typography>
          <Typography>
            {formatDuration(booking.meetingTypeSnapshot.durationMinutes)}
          </Typography>
          <Typography>{booking.guest.name}</Typography>
          <Link href={`tel:${booking.guest.phone}`}>{booking.guest.phone}</Link>
          <details>
            <summary>Детали встречи</summary>
            <Stack spacing={1} sx={{ mt: 2 }}>
              <Typography>{booking.meetingTypeSnapshot.description}</Typography>
              {booking.guest.email && (
                <Link href={`mailto:${booking.guest.email}`}>
                  {booking.guest.email}
                </Link>
              )}
              {booking.guest.comment && (
                <Typography>{booking.guest.comment}</Typography>
              )}
              {booking.meetingType.status === 'archived' && (
                <Typography>Тип встречи архивирован</Typography>
              )}
            </Stack>
          </details>
        </Stack>
      </CardContent>
    </Card>
  )
}

export default function OwnerBookingsPage({
  onSessionExpired,
}: {
  onSessionExpired?: () => void
}) {
  const [view, setView] = useState<OwnerBookingView>(() =>
    new URLSearchParams(window.location.search).get('view') === 'past'
      ? 'past'
      : 'upcoming',
  )
  const [loaded, setLoaded] = useState<LoadedBookings>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([getOwnerBookings(view), getOwnerAvailability()])
      .then(([collection, availability]) => {
        if (active) {
          setLoaded({ collection, timeZone: availability.timeZone })
        }
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof OwnerApiError && error.status === 401) {
          onSessionExpired?.()
          return
        }
        setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [loadAttempt, onSessionExpired, view])

  const changeView = (nextView: OwnerBookingView) => {
    setLoaded(undefined)
    setLoadError(false)
    setView(nextView)
    navigate(`/owner?view=${nextView}`)
  }

  return (
    <Stack spacing={2}>
      <Typography component="h2" variant="h4">
        Встречи
      </Typography>
      <Tabs
        value={view}
        onChange={(_event, nextView: OwnerBookingView) => changeView(nextView)}
        aria-label="Встречи владельца"
      >
        <Tab value="upcoming" label="Предстоящие" />
        <Tab value="past" label="Прошедшие" />
      </Tabs>
      {loadError ? (
        <Alert
          severity="error"
          action={
            <Button
              color="inherit"
              onClick={() => {
                setLoaded(undefined)
                setLoadError(false)
                setLoadAttempt((attempt) => attempt + 1)
              }}
            >
              Повторить
            </Button>
          }
        >
          Не удалось загрузить встречи
        </Alert>
      ) : !loaded ? (
        <Typography>Загрузка встреч…</Typography>
      ) : (
        <>
          <Typography>Часовой пояс: {loaded.timeZone}</Typography>
          {loaded.collection.items.length === 0 ? (
            <Typography>
              {view === 'upcoming'
                ? 'Нет предстоящих встреч'
                : 'Нет прошедших встреч'}
            </Typography>
          ) : (
            loaded.collection.items.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                timeZone={loaded.timeZone}
              />
            ))
          )}
        </>
      )}
    </Stack>
  )
}
