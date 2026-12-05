'use strict';
// Gets this game's own Socket.IO namespace (/<folder-name>). Keep all state in here.
module.exports = function attach(io) {
  io.on('connection', (socket) => {
    socket.emit('hello', { message: 'Connected' });
  });
};
