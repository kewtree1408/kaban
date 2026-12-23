local k = require("kaban")

return k.plugin {
  name = "example-subscription",
  api_version = 2,
  permissions = { "state.write" },
  subscriptions = {{
    id = "index",
    event = "ticket_created",
    durable = true,
    handle = function(input)
      k.state.set(input.event.ticket_id, input.event.id)
    end,
  }},
}
