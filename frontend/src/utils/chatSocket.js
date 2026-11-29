/**
 * One shared WebSocket for group chat, opened while anything subscribes
 * (the Sidebar badge keeps it open app-wide; the Chat page listens too).
 *
 * Protocol (backend/app/routes/chat.py): send {type:'auth', token} first,
 * wait for {type:'ready'}, ping every 25 s. Reconnects with backoff.
 * Every server event is also re-broadcast as the CHAT_CHANGED window event.
 */

export const CHAT_CHANGED = 'chat:changed';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
const PING_MS = 25000;

let ws = null;
let pingTimer = null;
let retryTimer = null;
let retryDelay = 1000;
const listeners = new Set();

function socketUrl() {
  const base = API_BASE.replace(/\/$/, '');
  if (/^https?:\/\//.test(base)) return `${base.replace(/^http/, 'ws')}/chat/ws`;
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${window.location.host}${base}/chat/ws`;
}

function emit(event) {
  listeners.forEach((fn) => {
    try { fn(event); } catch (e) { console.error('[chat] listener failed', e); }
  });
  if (event.type !== 'pong') window.dispatchEvent(new CustomEvent(CHAT_CHANGED, { detail: event }));
}

function open() {
  let token = null;
  try { token = localStorage.getItem('hrms_token'); } catch { /* storage blocked */ }
  if (!token || ws) return;

  const sock = new WebSocket(socketUrl());
  ws = sock;
  sock.onopen = () => sock.send(JSON.stringify({ type: 'auth', token }));
  sock.onmessage = (e) => {
    let event;
    try { event = JSON.parse(e.data); } catch { return; }
    if (event.type === 'ready') {
      retryDelay = 1000;
      clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: 'ping' }));
      }, PING_MS);
    }
    emit(event);
  };
  sock.onclose = (e) => {
    clearInterval(pingTimer);
    if (ws === sock) ws = null;
    emit({ type: 'disconnected' });
    // 4401 = token rejected (logged out, exited, plan ended): don't hammer the server.
    if (listeners.size === 0 || e.code === 4401) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(open, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  };
}

function close() {
  clearTimeout(retryTimer);
  clearInterval(pingTimer);
  if (ws) {
    const sock = ws;
    ws = null;
    sock.onclose = null;
    sock.close();
  }
}

/** Subscribe to chat events; returns an unsubscribe function. */
export function subscribeChat(fn) {
  listeners.add(fn);
  open();
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) close();
  };
}
