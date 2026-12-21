import { useEffect, useState } from 'react'
import {
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material'
import { getOwnerMeetingTypes } from './client'
import type { OwnerMeetingType } from './meetingTypes'
import { navigate } from './navigation'

type MeetingTypeStatus = 'active' | 'archived'

export default function OwnerMeetingTypesPage() {
  const [status, setStatus] = useState<MeetingTypeStatus>(() =>
    new URLSearchParams(window.location.search).get('status') === 'archived'
      ? 'archived'
      : 'active',
  )
  const [items, setItems] = useState<OwnerMeetingType[]>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getOwnerMeetingTypes(status)
      .then((types) => {
        if (active) setItems(types)
      })
      .catch(() => {
        if (active) setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [status, loadAttempt])

  const changeStatus = (nextStatus: MeetingTypeStatus) => {
    if (nextStatus !== status) {
      setItems(undefined)
      setLoadError(false)
      setStatus(nextStatus)
    }
  }

  const retryLoad = () => {
    setItems(undefined)
    setLoadError(false)
    setLoadAttempt((attempt) => attempt + 1)
  }

  return (
    <Container component="main" maxWidth="md" sx={{ py: 6 }}>
      <Typography component="h1" variant="h3" gutterBottom>
        Типы встреч
      </Typography>
      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs value={status} aria-label="Статусы типов встреч">
          <Tab
            value="active"
            label="Активные"
            onClick={() => changeStatus('active')}
          />
          <Tab
            value="archived"
            label="Архив"
            onClick={() => changeStatus('archived')}
          />
        </Tabs>
      </Box>
      {status === 'active' && (
        <Button
          variant="contained"
          onClick={() => navigate('/owner/meeting-types/new')}
          sx={{ mb: 3 }}
        >
          Создать тип встречи
        </Button>
      )}
      {loadError ? (
        <>
          <Typography role="alert">Не удалось загрузить типы встреч</Typography>
          <Button variant="outlined" onClick={retryLoad} sx={{ mt: 2 }}>
            Повторить
          </Button>
        </>
      ) : !items ? (
        <Typography>Загрузка типов встреч…</Typography>
      ) : items.length === 0 ? (
        <Typography>
          {status === 'active' ? 'Нет активных типов встреч' : 'Архив пуст'}
        </Typography>
      ) : (
        <Stack component="section" spacing={2}>
          {items.map((meetingType) => (
            <Card component="article" key={meetingType.id} variant="outlined">
              <CardContent>
                <Typography component="h2" variant="h5" gutterBottom>
                  {meetingType.name}
                </Typography>
                <Typography color="text.secondary" sx={{ mb: 2 }}>
                  {meetingType.description}
                </Typography>
                <Typography variant="body2">
                  {meetingType.durationMinutes} минут
                </Typography>
                {meetingType.status === 'active' && (
                  <Button
                    variant="outlined"
                    onClick={() =>
                      navigate(`/owner/meeting-types/${meetingType.id}/edit`)
                    }
                    sx={{ mt: 2 }}
                  >
                    Редактировать
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}
    </Container>
  )
}
