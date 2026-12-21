import { useEffect, useState, type FormEvent } from 'react'
import { Button, Container, Stack, TextField, Typography } from '@mui/material'
import {
  getOwnerMeetingType,
  OwnerApiError,
  updateOwnerMeetingType,
} from './client'
import type { OwnerMeetingType } from './meetingTypes'
import { validateMeetingTypeForm } from './meetingTypeForm'
import { navigate } from './navigation'

interface OwnerMeetingTypeEditFormProps {
  meetingTypeId: string
  csrfToken: string
}

export default function OwnerMeetingTypeEditForm({
  meetingTypeId,
  csrfToken,
}: OwnerMeetingTypeEditFormProps) {
  const [meetingType, setMeetingType] = useState<OwnerMeetingType>()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [durationMinutes, setDurationMinutes] = useState('30')
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string>()
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const { values, fieldErrors: nextFieldErrors } = validateMeetingTypeForm(
      name,
      description,
      durationMinutes,
    )
    setFieldErrors(nextFieldErrors)
    if (Object.keys(nextFieldErrors).length > 0) return

    setSubmitting(true)
    setError(undefined)
    try {
      await updateOwnerMeetingType(meetingTypeId, values, csrfToken)
      navigate('/owner/meeting-types')
    } catch (reason: unknown) {
      if (reason instanceof OwnerApiError && reason.status === 401) {
        navigate('/login', true)
        return
      }
      if (reason instanceof OwnerApiError && reason.status === 409) {
        navigate('/owner/meeting-types?status=archived')
        return
      }
      if (reason instanceof OwnerApiError && reason.status === 404) {
        navigate('/owner/meeting-types')
        return
      }
      if (reason instanceof OwnerApiError) {
        setFieldErrors(
          Object.fromEntries(
            reason.fieldErrors.map(({ field, message }) => [field, message]),
          ),
        )
      }
      setError(
        reason instanceof OwnerApiError && reason.status < 500
          ? reason.message
          : 'Не удалось сохранить изменения. Повторите попытку',
      )
      setSubmitting(false)
    }
  }

  useEffect(() => {
    let active = true
    getOwnerMeetingType(meetingTypeId)
      .then((value) => {
        if (!active) return
        setMeetingType(value)
        setName(value.name)
        setDescription(value.description)
        setDurationMinutes(String(value.durationMinutes))
      })
      .catch((reason: unknown) => {
        if (!active) return
        if (reason instanceof OwnerApiError && reason.status === 401) {
          navigate('/login', true)
          return
        }
        if (reason instanceof OwnerApiError && reason.status === 404) {
          navigate('/owner/meeting-types')
          return
        }
        setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [meetingTypeId, loadAttempt])

  if (loadError) {
    return (
      <Container component="main" maxWidth="sm" sx={{ py: 6 }}>
        <Typography role="alert">Не удалось загрузить тип встречи</Typography>
        <Button
          variant="outlined"
          onClick={() => {
            setLoadError(false)
            setLoadAttempt((attempt) => attempt + 1)
          }}
          sx={{ mt: 2 }}
        >
          Повторить
        </Button>
      </Container>
    )
  }

  if (!meetingType) {
    return (
      <Container component="main" maxWidth="sm" sx={{ py: 6 }}>
        <Typography>Загрузка типа встречи…</Typography>
      </Container>
    )
  }

  return (
    <Container component="main" maxWidth="sm" sx={{ py: 6 }}>
      <Typography component="h1" variant="h3" gutterBottom>
        Редактирование типа встречи
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Изменения применяются только к новым бронированиям. Существующие встречи
        и их условия не изменятся.
      </Typography>
      <Stack component="form" spacing={2} onSubmit={submit} noValidate>
        {error && <Typography role="alert">{error}</Typography>}
        <TextField
          label="Название"
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={Boolean(fieldErrors.name)}
          helperText={fieldErrors.name}
          required
          fullWidth
        />
        <TextField
          label="Описание"
          name="description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          error={Boolean(fieldErrors.description)}
          helperText={fieldErrors.description}
          required
          multiline
          minRows={4}
          fullWidth
        />
        <TextField
          label="Длительность (минуты)"
          name="durationMinutes"
          type="number"
          value={durationMinutes}
          onChange={(event) => setDurationMinutes(event.target.value)}
          error={Boolean(fieldErrors.durationMinutes)}
          helperText={fieldErrors.durationMinutes}
          required
          fullWidth
        />
        <Stack direction="row" spacing={2}>
          <Button type="submit" variant="contained" disabled={submitting}>
            {submitting ? 'Сохраняем…' : 'Сохранить изменения'}
          </Button>
          <Button
            variant="outlined"
            disabled={submitting}
            onClick={() => navigate('/owner/meeting-types')}
          >
            Отмена
          </Button>
        </Stack>
      </Stack>
    </Container>
  )
}
