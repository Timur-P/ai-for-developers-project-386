import "@typespec/http";

using Http;

@service(#{ title: "Call Calendar" })
@server("http://localhost:3000", "Local development")
namespace CallCalendar;

model Health {
  status: string;
}

@get
@route("/health")
op health(): Health;