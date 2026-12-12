// 카드 배틀룸 중계 서버: 같은 방 번호의 기기끼리 메시지를 전달만 한다. (게임 규칙은 방장 기기가 판정)
// 실행: npm install && node server.js   (PORT 환경변수 사용)
const http = require('http');
const { WebSocketServer } = require('ws');

const rooms = new Map(); // code -> Map(id -> ws)
const MAX_ROOM = 8, MAX_MSG = 300 * 1024;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' });
  res.end('card-battle-room relay ok\n');
});
const wss = new WebSocketServer({ server, maxPayload: MAX_MSG });

function send(ws, o) { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }

wss.on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://x');
  const code = (u.searchParams.get('room') || '').toUpperCase();
  const id = u.searchParams.get('id') || '';
  if (!/^[A-Z0-9\-]{4,12}$/.test(code) || !/^[a-z0-9]{6,20}$/.test(id)) { ws.close(1008, 'bad params'); return; }
  let room = rooms.get(code);
  if (!room) { room = new Map(); rooms.set(code, room); }
  if (room.size >= MAX_ROOM || room.has(id)) { ws.close(1008, 'full'); return; }
  send(ws, { k: 'peers', ids: [...room.keys()] });
  room.forEach((w) => send(w, { k: 'join', id }));
  room.set(id, ws);
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data) => {
    let o; try { o = JSON.parse(data); } catch (e) { return; }
    if (!o) return;
    if (o.k === 'ping') { send(ws, { k: 'pong' }); return; }
    if (o.k !== 'm' || typeof o.m !== 'string') return;
    const out = { k: 'm', from: id, m: o.m };
    if (o.to) { const t = room.get(o.to); if (t) send(t, out); }
    else room.forEach((w, pid) => { if (pid !== id) send(w, out); });
  });
  ws.on('close', () => {
    if (room.get(id) === ws) room.delete(id);
    room.forEach((w) => send(w, { k: 'leave', id }));
    if (!room.size) rooms.delete(code);
  });
});

setInterval(() => {
  wss.clients.forEach((ws) => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; ws.ping(); });
}, 25000);

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => console.log('relay listening on', PORT));
