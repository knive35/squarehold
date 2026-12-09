'use strict';
// Small helpers shared by the puzzles (served at /puzzle.js).
window.PZ = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function toast(msg) {
    let t = $('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast hidden'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), 2800);
  }
  // Wires a <dialog> to an open button and its close button.
  function dialog(id, openId) {
    const d = $(id);
    const open = () => (d.showModal ? d.showModal() : d.setAttribute('open', ''));
    if (openId) $(openId).onclick = open;
    d.querySelector('.close')?.addEventListener('click', () => d.close());
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    return { open, close: () => d.close() };
  }
  const store = (key) => ({
    get(def) { try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; } },
    set(v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} },
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return { $, esc, toast, dialog, store, sleep };
})();
