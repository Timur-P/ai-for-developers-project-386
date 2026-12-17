import "@typespec/http";

using Http;

@service(#{ title: "Call Calendar" })
@server("http://localhost:3000", "Local development")
namespace CallCalendar;

model Health {
  status: string;
  service: string;
}

@get
@route("/api/health")
op health(): Health;