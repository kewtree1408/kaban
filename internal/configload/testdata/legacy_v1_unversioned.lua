return require('kaban').plugin {
  name = 'messenger', version = '1',
  channels = {{
    type = 'chat', settings = {{name = 'room', type = 'string', default = 'general'}},
    deliver = function() end,
  }},
}
