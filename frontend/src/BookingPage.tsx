import { Container, Typography } from '@mui/material'
import type { MeetingType } from './meetingTypes'

interface BookingPageProps {
  meetingType: MeetingType
}

export default function BookingPage({ meetingType }: BookingPageProps) {
  return (
    <Container component="main" maxWidth="md" sx={{ py: 6 }}>
      <Typography component="h1" variant="h3" gutterBottom>
        Запись: {meetingType.name}
      </Typography>
      <Typography color="text.secondary">
        Выбор свободного слота появится на следующем шаге.
      </Typography>
    </Container>
  )
}
