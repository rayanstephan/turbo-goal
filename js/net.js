// Peer-to-peer rooms using PeerJS (WebRTC). The host's browser runs the game;
// everyone else sends inputs and receives snapshots.
const PREFIX = 'turbogoal-v1-';

function peerOptions() {
  const q = new URLSearchParams(location.search);
  const ph = q.get('peer'); // local testing: ?peer=localhost:9000
  if (ph) { const [host, port] = ph.split(':'); return { host, port: +port || 9000, path: '/', secure: false, debug: 1 }; }
  return { debug: 1 };
}

export function randomCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = ''; for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

export class HostNet {
  constructor() { this.clients = new Map(); this.handlers = {}; }
  start(code) {
    return new Promise((resolve, reject) => {
      const peer = this.peer = new Peer(PREFIX + code, peerOptions());
      let opened = false;
      peer.on('open', () => { opened = true; this.code = code; resolve(code); });
      peer.on('error', err => { if (!opened) reject(err); else console.warn('peer error', err); });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch { } });
      peer.on('connection', conn => {
        const id = conn.peer;
        conn.on('open', () => {
          let c = this.clients.get(id);
          if (!c) { c = { id }; this.clients.set(id, c); }
          c[conn.label === 'fast' ? 'fast' : 'ctl'] = conn;
          if (conn.label !== 'fast') this.handlers.join && this.handlers.join(id);
        });
        conn.on('data', d => this.handlers.data && this.handlers.data(id, d));
        conn.on('close', () => {
          const c = this.clients.get(id);
          if (c && conn.label !== 'fast') { this.clients.delete(id); this.handlers.leave && this.handlers.leave(id); }
        });
        conn.on('error', e => console.warn('conn error', e));
      });
    });
  }
  send(id, msg, fast) {
    const c = this.clients.get(id); if (!c) return;
    const conn = fast && c.fast && c.fast.open ? c.fast : c.ctl;
    if (conn && conn.open) { try { conn.send(msg); } catch (e) { console.warn(e); } }
  }
  broadcast(msg, fast) { for (const id of this.clients.keys()) this.send(id, msg, fast); }
  kick(id) { const c = this.clients.get(id); if (c) { c.ctl && c.ctl.close(); c.fast && c.fast.close(); } }
  close() { try { this.peer && this.peer.destroy(); } catch { } this.clients.clear(); }
}

export class ClientNet {
  constructor() { this.handlers = {}; }
  join(code) {
    return new Promise((resolve, reject) => {
      const peer = this.peer = new Peer(peerOptions());
      let done = false;
      const fail = (e) => { if (!done) { done = true; reject(e); } };
      const timer = setTimeout(() => fail(new Error('timeout')), 15000);
      peer.on('error', err => { if (!done) fail(err); else { console.warn(err); } });
      peer.on('open', id => {
        this.id = id;
        const host = PREFIX + code.toUpperCase();
        this.ctl = peer.connect(host, { label: 'ctl', reliable: true, serialization: 'json' });
        this.fast = peer.connect(host, { label: 'fast', reliable: false, serialization: 'json' });
        this.ctl.on('open', () => { clearTimeout(timer); done = true; resolve(id); });
        for (const c of [this.ctl, this.fast]) {
          c.on('data', d => this.handlers.data && this.handlers.data(d));
          c.on('error', e => console.warn('conn error', e));
        }
        this.ctl.on('close', () => this.handlers.close && this.handlers.close());
      });
    });
  }
  send(msg, fast) {
    const c = fast && this.fast && this.fast.open ? this.fast : this.ctl;
    if (c && c.open) { try { c.send(msg); } catch (e) { console.warn(e); } }
  }
  close() { try { this.peer && this.peer.destroy(); } catch { } }
}
