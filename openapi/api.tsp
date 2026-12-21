import "@typespec/http";

using Http;

@service(#{ title: "Call Calendar" })
@server("http://localhost:3000", "Local development")
@server("/", "Same-origin production")
namespace CallCalendar;

model Health {
  status: string;
}

model PublicMeetingType {
  @format("uuid")
  id: string;

  @minLength(1)
  @maxLength(100)
  name: string;

  @minLength(1)
  @maxLength(2000)
  description: string;

  @minValue(5)
  @maxValue(480)
  durationMinutes: int32;

  createdAt: utcDateTime;
  hasAvailableSlots: boolean;
}

model MeetingTypeCollection {
  items: PublicMeetingType[];
}

@get
@route("/health")
op health(): Health;

@get
@route("/api/meeting-types")
op listMeetingTypes(): MeetingTypeCollection;
