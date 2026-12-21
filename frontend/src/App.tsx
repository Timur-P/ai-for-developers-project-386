import { useEffect, useRef, useState } from 'react'
import { Button, Container, Typography } from '@mui/material'
import BookingPage from './BookingPage'
import HomePage from './HomePage'
import LoginPage from './LoginPage'
import OwnerPage from './OwnerPage'
import { getMeetingTypes } from './client'
import type { MeetingType } from './meetingTypes'
import { confirmNavigation } from './navigation'

function getSelectedMeetingTypeId() {
  if (window.location.pathname !== '/booking') {
    return undefined
  }

  return new URLSearchParams(window.location.search).get('type') ?? undefined
}

export default function App() {
  const [pathname, setPathname] = useState(window.location.pathname)
  const currentLocation = useRef(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  )

  useEffect(() => {
    const syncWithLocation = (event: PopStateEvent) => {
      const approved = event.state?.navigationApproved === true
      if (!approved && !confirmNavigation()) {
        window.history.pushState({}, '', currentLocation.current)
        return
      }
      currentLocation.current = `${window.location.pathname}${window.location.search}${window.location.hash}`
      setPathname(window.location.pathname)
    }
    window.addEventListener('popstate', syncWithLocation)
    return () => window.removeEventListener('popstate', syncWithLocation)
  }, [])

  if (pathname === '/login') {
    return <LoginPage />
  }
  if (pathname === '/owner' || pathname.startsWith('/owner/')) {
    return <OwnerPage />
  }

  return <GuestApp />
}

function GuestApp() {
  const [meetingTypes, setMeetingTypes] = useState<MeetingType[]>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [selectedMeetingTypeId, setSelectedMeetingTypeId] = useState(
    getSelectedMeetingTypeId,
  )

  useEffect(() => {
    let active = true

    getMeetingTypes()
      .then((items) => {
        if (active) {
          setMeetingTypes(items)
        }
      })
      .catch(() => {
        if (active) {
          setLoadError(true)
        }
      })

    return () => {
      active = false
    }
  }, [loadAttempt])

  useEffect(() => {
    const syncWithLocation = () => {
      setSelectedMeetingTypeId(getSelectedMeetingTypeId())
    }

    window.addEventListener('popstate', syncWithLocation)
    return () => window.removeEventListener('popstate', syncWithLocation)
  }, [])

  const retryLoad = () => {
    setMeetingTypes(undefined)
    setLoadError(false)
    setLoadAttempt((attempt) => attempt + 1)
  }

  const selectMeetingType = (id: string) => {
    window.history.pushState({}, '', `/booking?type=${id}`)
    setSelectedMeetingTypeId(id)
  }

  if (loadError) {
    return (
      <Container component="main" maxWidth="md" sx={{ py: 6 }}>
        <Typography component="h1" variant="h3" gutterBottom>
          Календарь звонков
        </Typography>
        <Typography role="alert">Не удалось загрузить типы встреч</Typography>
        <Button variant="outlined" onClick={retryLoad} sx={{ mt: 2 }}>
          Повторить
        </Button>
      </Container>
    )
  }

  if (!meetingTypes) {
    return (
      <Container component="main" maxWidth="md" sx={{ py: 6 }}>
        <Typography component="h1" variant="h3" gutterBottom>
          Календарь звонков
        </Typography>
        <Typography>Загрузка типов встреч…</Typography>
      </Container>
    )
  }

  const selectedMeetingType = meetingTypes.find(
    (meetingType) => meetingType.id === selectedMeetingTypeId,
  )

  if (selectedMeetingType) {
    return <BookingPage meetingType={selectedMeetingType} />
  }

  return (
    <HomePage
      meetingTypes={meetingTypes}
      onSelectMeetingType={selectMeetingType}
    />
  )
}
