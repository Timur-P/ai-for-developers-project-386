import { useEffect, useState } from 'react'
import BookingPage from './BookingPage'
import HomePage from './HomePage'
import { meetingTypes } from './meetingTypes'

function getSelectedMeetingType() {
  if (window.location.pathname !== '/booking') {
    return undefined
  }

  const id = Number(new URLSearchParams(window.location.search).get('type'))
  return meetingTypes.find((meetingType) => meetingType.id === id)
}

export default function App() {
  const [selectedMeetingType, setSelectedMeetingType] = useState(
    getSelectedMeetingType,
  )

  useEffect(() => {
    const syncWithLocation = () => {
      setSelectedMeetingType(getSelectedMeetingType())
    }

    window.addEventListener('popstate', syncWithLocation)
    return () => window.removeEventListener('popstate', syncWithLocation)
  }, [])

  const selectMeetingType = (id: number) => {
    const meetingType = meetingTypes.find((item) => item.id === id)

    if (!meetingType) {
      return
    }

    window.history.pushState({}, '', `/booking?type=${id}`)
    setSelectedMeetingType(meetingType)
  }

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
