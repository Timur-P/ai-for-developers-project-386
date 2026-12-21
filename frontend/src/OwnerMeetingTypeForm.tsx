import { useState, type FormEvent } from 'react'
import { Button, Container, Stack, TextField, Typography } from '@mui/material'
import { createOwnerMeetingType, OwnerApiError } from './client'
import { navigate } from './navigation'

interface OwnerMeetingTypeFormProps {
  csrfToken: string
}

export default function OwnerMeetingTypeForm({
  csrfToken,
}: OwnerMeetingTypeFormProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [durationMinutes, setDurationMinutes] = useState('30')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string>()
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const trimmedName = name.trim()
    const trimmedDescription = description.trim()
    const numericDuration = Number(durationMinutes)
    const nextFieldErrors: Record<string, string> = {}
    if ([...trimmedName].length < 1 || [...trimmedName].length > 100) {
      nextFieldErrors.name = 'Введите название длиной от 1 до 100 символов'
    }
    if (
      [...trimmedDescription].length < 1 ||
      [...trimmedDescription].length > 2000
    ) {
      nextFieldErrors.description =
        'Введите описание длиной от 1 до 2000 символов'
    }
    if (
      !Number.isInteger(numericDuration) ||
      numericDuration < 5 ||
      numericDuration > 480
    ) {
      nextFieldErrors.durationMinutes =
        'Введите целую длительность от 5 до 480 минут'
    }
    setFieldErrors(nextFieldErrors)
    if (Object.keys(nextFieldErrors).length > 0) return

    setSubmitting(true)
    setError(undefined)
    try {
      await createOwnerMeetingType(
        {
          name: trimmedName,
          description: trimmedDescription,
          durationMinutes: numericDuration,
        },
        csrfToken,
      )
      navigate('/owner/meeting-types')
    } catch (reason: unknown) {
      if (reason instanceof OwnerApiError && reason.status === 401) {
        navigate('/login', true)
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
          : 'Не удалось создать тип встречи. Проверьте список перед повторной попыткой',
      )
      setSubmitting(false)
    }
  }

  return (
    <Container component="main" maxWidth="sm" sx={{ py: 6 }}>
      <Typography component="h1" variant="h3" gutterBottom>
        Новый тип встречи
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
            {submitting ? 'Сохраняем…' : 'Создать тип'}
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
