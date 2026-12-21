import { useEffect, useState } from 'react'
import {
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material'
import {
  archiveOwnerMeetingType,
  getOwnerMeetingTypes,
  restoreOwnerMeetingType,
} from './client'
import type { OwnerMeetingType } from './meetingTypes'
import { navigate } from './navigation'

type MeetingTypeStatus = 'active' | 'archived'

interface OwnerMeetingTypesPageProps {
  csrfToken: string
}

export default function OwnerMeetingTypesPage({
  csrfToken,
}: OwnerMeetingTypesPageProps) {
  const [status, setStatus] = useState<MeetingTypeStatus>(() =>
    new URLSearchParams(window.location.search).get('status') === 'archived'
      ? 'archived'
      : 'active',
  )
  const [items, setItems] = useState<OwnerMeetingType[]>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [archiveCandidate, setArchiveCandidate] = useState<OwnerMeetingType>()
  const [pendingId, setPendingId] = useState<string>()
  const [actionError, setActionError] = useState<string>()
  const [successMessage, setSuccessMessage] = useState<string>()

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

  const archiveMeetingType = async () => {
    if (!archiveCandidate) return
    const id = archiveCandidate.id
    setPendingId(id)
    setActionError(undefined)
    setSuccessMessage(undefined)
    try {
      const archived = await archiveOwnerMeetingType(id, csrfToken)
      setItems((current) => current?.filter((item) => item.id !== archived.id))
      setArchiveCandidate(undefined)
      setSuccessMessage('Тип встречи архивирован')
    } catch {
      setActionError('Не удалось архивировать тип встречи. Повторите попытку')
    } finally {
      setPendingId(undefined)
    }
  }

  const restoreMeetingType = async (meetingType: OwnerMeetingType) => {
    setPendingId(meetingType.id)
    setActionError(undefined)
    setSuccessMessage(undefined)
    try {
      const restored = await restoreOwnerMeetingType(meetingType.id, csrfToken)
      setItems((current) => current?.filter((item) => item.id !== restored.id))
      setSuccessMessage(
        'Тип встречи восстановлен и возвращён в гостевой каталог на прежнюю позицию.',
      )
    } catch {
      setActionError('Не удалось восстановить тип встречи. Повторите попытку')
    } finally {
      setPendingId(undefined)
    }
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
      {successMessage && (
        <Typography role="status">{successMessage}</Typography>
      )}
      {actionError && !archiveCandidate && (
        <Typography role="alert">{actionError}</Typography>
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
                  <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                    <Button
                      variant="outlined"
                      disabled={pendingId === meetingType.id}
                      onClick={() =>
                        navigate(`/owner/meeting-types/${meetingType.id}/edit`)
                      }
                    >
                      Редактировать
                    </Button>
                    <Button
                      variant="outlined"
                      disabled={pendingId === meetingType.id}
                      onClick={() => {
                        setArchiveCandidate(meetingType)
                        setActionError(undefined)
                        setSuccessMessage(undefined)
                      }}
                    >
                      Архивировать
                    </Button>
                  </Stack>
                )}
                {meetingType.status === 'archived' && (
                  <Button
                    variant="outlined"
                    disabled={pendingId === meetingType.id}
                    onClick={() => restoreMeetingType(meetingType)}
                    sx={{ mt: 2 }}
                  >
                    {pendingId === meetingType.id
                      ? 'Восстановление…'
                      : 'Восстановить'}
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}
      <Dialog
        open={archiveCandidate !== undefined}
        onClose={() => {
          if (!pendingId) setArchiveCandidate(undefined)
        }}
        aria-labelledby="archive-dialog-title"
      >
        <DialogTitle id="archive-dialog-title">
          Архивирование типа встречи
        </DialogTitle>
        <DialogContent>
          <Typography gutterBottom>
            Тип исчезнет из гостевого каталога и станет недоступен для новых
            записей.
          </Typography>
          <Typography>
            Существующие встречи и их условия не изменятся. Тип можно будет
            восстановить.
          </Typography>
          {actionError && (
            <Typography role="alert" sx={{ mt: 2 }}>
              {actionError}
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            disabled={pendingId !== undefined}
            onClick={() => setArchiveCandidate(undefined)}
          >
            Отмена
          </Button>
          <Button
            variant="contained"
            disabled={pendingId !== undefined}
            onClick={archiveMeetingType}
          >
            {pendingId ? 'Архивирование…' : 'Архивировать'}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  )
}
