import { useCallback, useEffect, useState } from 'react'
import { Button, Container, Typography } from '@mui/material'
import AvailabilityPage from './AvailabilityPage'
import {
  getOwnerSession,
  logoutOwner,
  OwnerApiError,
  type OwnerSession,
} from './client'
import OwnerMeetingTypesPage from './OwnerMeetingTypesPage'
import OwnerMeetingTypeForm from './OwnerMeetingTypeForm'
import OwnerMeetingTypeEditForm from './OwnerMeetingTypeEditForm'
import OwnerPasswordForm from './OwnerPasswordForm'
import OwnerBookingsPage from './OwnerBookingsPage'
import { navigate } from './navigation'

export default function OwnerPage() {
  const [session, setSession] = useState<OwnerSession>()
  const [loadError, setLoadError] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [actionError, setActionError] = useState<string>()

  const expireSession = useCallback(() => {
    setSession(undefined)
    const returnUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
    navigate(`/login?returnUrl=${encodeURIComponent(returnUrl)}`, true, true)
  }, [])

  useEffect(() => {
    let active = true
    getOwnerSession()
      .then((value) => {
        if (active) setSession(value)
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof OwnerApiError && error.status === 401) {
          expireSession()
          return
        }
        setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [expireSession])

  if (loadError) {
    return (
      <Container component="main" maxWidth="md" sx={{ py: 6 }}>
        <Typography role="alert">Не удалось проверить сессию</Typography>
      </Container>
    )
  }

  if (!session) {
    return (
      <Container component="main" maxWidth="md" sx={{ py: 6 }}>
        <Typography>Проверка сессии…</Typography>
      </Container>
    )
  }

  if (window.location.pathname === '/owner/availability') {
    return (
      <AvailabilityPage
        csrfToken={session.csrfToken}
        onSessionExpired={expireSession}
      />
    )
  }
  if (window.location.pathname === '/owner/meeting-types') {
    return <OwnerMeetingTypesPage csrfToken={session.csrfToken} />
  }
  if (window.location.pathname === '/owner/meeting-types/new') {
    return <OwnerMeetingTypeForm csrfToken={session.csrfToken} />
  }
  const editMeetingTypeMatch = window.location.pathname.match(
    /^\/owner\/meeting-types\/([^/]+)\/edit$/,
  )
  if (editMeetingTypeMatch) {
    return (
      <OwnerMeetingTypeEditForm
        meetingTypeId={decodeURIComponent(editMeetingTypeMatch[1])}
        csrfToken={session.csrfToken}
      />
    )
  }

  return (
    <Container component="main" maxWidth="md" sx={{ py: 6 }}>
      <Typography component="h1" variant="h3" gutterBottom>
        Защищённый раздел владельца
      </Typography>
      <Typography>Вошли как {session.login}</Typography>
      <Button
        variant="contained"
        onClick={() => navigate('/owner/availability')}
        sx={{ mt: 2, mr: 2 }}
      >
        Настроить доступность
      </Button>
      <OwnerBookingsPage onSessionExpired={expireSession} />
      {actionError && <Typography role="alert">{actionError}</Typography>}
      <OwnerPasswordForm
        csrfToken={session.csrfToken}
        onSuccess={(csrfToken) => {
          setSession((current) =>
            current ? { ...current, csrfToken } : current,
          )
        }}
        onUnauthenticated={() => {
          setSession(undefined)
          navigate('/login', true)
        }}
      />
      <Button
        variant="outlined"
        disabled={loggingOut}
        onClick={async () => {
          setLoggingOut(true)
          setActionError(undefined)
          try {
            await logoutOwner(session.csrfToken)
            setSession(undefined)
            navigate('/login')
          } catch (error: unknown) {
            if (error instanceof OwnerApiError && error.status === 401) {
              setSession(undefined)
              navigate('/login', true)
              return
            }
            setActionError(
              error instanceof OwnerApiError
                ? error.message
                : 'Не удалось выйти. Повторите попытку',
            )
            setLoggingOut(false)
          }
        }}
        sx={{ mt: 3 }}
      >
        {loggingOut ? 'Выход…' : 'Выйти'}
      </Button>
    </Container>
  )
}
