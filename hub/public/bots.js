'use strict';
// Lobby controls for adding bots. Call BotLobby.render(room, socket) whenever the lobby is drawn.
(() => {
  const css = `
    .bot-box { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .bot-box button { padding: 8px 14px; }
    .bot-box button:disabled { opacity: .45; cursor: default; }
    .bot-box label { flex-direction: row; align-items: center; gap: 8px; margin-left: auto; }
    .bot-box select { width: auto; padding: 8px 10px; }`;
  let box = null, sock = null;

  function build() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    box = document.createElement('div');
    box.className = 'bot-box';
    box.innerHTML = `
      <button type="button" data-bot="add">Add bot</button>
      <button type="button" data-bot="remove">Remove bot</button>
      <label>Bot skill <select data-bot="level"><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select></label>`;
    box.querySelector('[data-bot=add]').onclick = () => sock.emit('addBot');
    box.querySelector('[data-bot=remove]').onclick = () => sock.emit('removeBot');
    box.querySelector('[data-bot=level]').onchange = (e) => sock.emit('botLevel', { level: e.target.value });
    document.querySelector('#lobbyPeople, #lobbyPlayers').after(box);
  }

  window.BotLobby = {
    render(room, socket) {
      sock = socket;
      if (!box) build();
      box.style.display = room.isHost ? '' : 'none';
      box.querySelector('[data-bot=add]').disabled = !room.bots.canAdd;
      box.querySelector('[data-bot=remove]').style.display = room.bots.count ? '' : 'none';
      box.querySelector('label').style.display = room.bots.count ? '' : 'none';
      box.querySelector('[data-bot=level]').value = room.bots.level;
    },
  };
})();
