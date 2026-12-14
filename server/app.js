import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import {
  buyItem,
  closeDatabase,
  createPlayer,
  equipItem,
  getPlayerById,
  getPlayerByToken,
  loginPlayer,
  renamePlayer,
  setPlayerPassword,
  saveGameResults,
  settlePendingGames,
  startPendingGame,
  touchPendingGames,
} from './db.js';
import { ITEM_BY_ID, SHOP_ITEMS } from './shop.js';

export const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
export const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  serveClient: false,
  pingInterval: 12000,
  pingTimeout: 12000,
  maxHttpBufferSize: 100_000,
});

/** Rooms live in memory. Player profiles, coins and purchases live in Netlify Database. */
const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_STUDENTS = 80;
const ROOM_TTL_MS = 8 * 60 * 60 * 1000;
const CORRECT_POINTS = 50;
const SPEED_POINTS = [100, 80, 60, 40, 20];
const TEACHER_GRACE_MS = Math.max(1000, Number(process.env.TEACHER_GRACE_MS) || 120000);

const cleanText = (value, maxLength) =>
  String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);

const normalizeCode = (value) =>
  String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);

const reply = (ack, data) => {
  if (typeof ack === 'function') ack(data);
};

/** Socket handlers may be async. A failed database call still answers the client. */
const safeHandler = (handler) => async (payload = {}, ack) => {
  try {
    await handler(payload ?? {}, ack);
  } catch (error) {
    console.error('Socket-Fehler:', error);
    reply(ack, { ok: false, error: 'Das hat nicht geklappt. Bitte versuche es noch einmal.' });
  }
};

/** Express 4 does not catch rejected promises, so async routes go through this. */
const route = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch((error) => {
    console.error('API-Fehler:', error);
    if (res.headersSent) return;
    res.status(500).json({
      ok: false,
      error: 'Der Server hat gerade ein Problem. Bitte versuche es gleich noch einmal.',
    });
  });
};

function makeCode() {
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function makeRoom({ teacherName, gameName, mode }) {
  const room = {
    code: makeCode(),
    teacherName,
    gameName,
    mode: mode === 'instant' ? 'instant' : 'all',
    teacherToken: crypto.randomBytes(24).toString('base64url'),
    presenterKey: crypto.randomBytes(18).toString('base64url'),
    status: 'lobby',
    paused: false,
    students: new Map(),
    teacherSocketIds: new Set(),
    presenterSocketIds: new Set(),
    autoEndTimer: null,
    blockedTokens: new Set(),
    blockedNames: new Set(),
    blockedPlayerIds: new Set(),
    question: '',
    questionNumber: 1,
    questionsShown: 0,
    lastActivity: Date.now(),
    firstCorrectId: null,
    raceSeq: 0,
    speedRaces: [],
    results: null,
    resultsSaved: false,
    round: {
      id: 0,
      raceId: null,
      state: 'idle',
      winnerId: null,
      winnerName: null,
      winnerMs: null,
      armedAt: null,
      pausedAt: null,
      pausedTotalMs: 0,
      speedOpen: false,
      result: null,
      excluded: [],
      buzzes: [],
    },
    history: [],
  };
  rooms.set(room.code, room);
  return room;
}

function publicStudent(student) {
  return {
    id: student.id,
    name: student.name,
    avatarEmoji: student.avatarEmoji || null,
    frameClass: student.frameClass || 'frame-classic',
    score: student.score,
    online: Boolean(student.socketId),
    ready: Boolean(student.ready),
    joinedAt: student.joinedAt,
  };
}

function publicResults(results) {
  if (!results) return null;
  return {
    endedAt: results.endedAt,
    questionsShown: results.questionsShown,
    rows: results.rows.map(({ playerId: _playerId, ...row }) => row),
    fastest: results.fastest,
  };
}

function publicBuzz(buzz) {
  return {
    studentId: buzz.studentId,
    name: buzz.name,
    avatarEmoji: buzz.avatarEmoji || null,
    ms: buzz.ms,
    rank: buzz.rank,
    points: buzz.points,
  };
}

function publicRoom(room) {
  return {
    code: room.code,
    teacherName: room.teacherName,
    gameName: room.gameName,
    mode: room.mode,
    status: room.status,
    paused: room.paused,
    students: [...room.students.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map(publicStudent),
    question: room.question,
    questionNumber: room.questionNumber,
    questionsShown: room.questionsShown,
    round: {
      id: room.round.id,
      state: room.round.state,
      winnerId: room.round.winnerId,
      winnerName: room.round.winnerName,
      winnerMs: room.round.winnerMs,
      speedOpen: room.round.speedOpen,
      result: room.round.result,
      excluded: [...room.round.excluded],
      buzzes: room.round.buzzes.map(publicBuzz),
    },
    history: room.history.slice(-8),
    results: publicResults(room.results),
  };
}

function broadcast(room) {
  room.lastActivity = Date.now();
  io.to(room.code).emit('room:update', publicRoom(room));
}

/** Push fresh coin balances to every open tab of the players in this game. */
async function emitPlayerUpdates(rows) {
  const ids = new Set(rows.map((row) => row.playerId).filter(Boolean));
  for (const id of ids) {
    try {
      const player = await getPlayerById(id);
      if (player) io.to(`player:${id}`).emit('player:update', { player });
    } catch (error) {
      console.error('Profil-Update konnte nicht gesendet werden:', error.message);
    }
  }
}

function getRoom(code) {
  const room = rooms.get(normalizeCode(code));
  return room || null;
}

function removeRoom(room, reason) {
  if (room.autoEndTimer) {
    clearTimeout(room.autoEndTimer);
    room.autoEndTimer = null;
  }
  io.to(room.code).emit('room:closed', { reason });
  io.in(room.code).socketsLeave(room.code);
  rooms.delete(room.code);
}

/** Save results and end a room exactly once. Parallel calls share one save. */
function finishGame(room) {
  if (room.status !== 'playing') return Promise.resolve(room.resultsSaved);
  if (!room.finishing) {
    room.finishing = saveAndEndGame(room).finally(() => {
      room.finishing = null;
    });
  }
  return room.finishing;
}

async function saveAndEndGame(room) {
  room.round.speedOpen = false;
  const results = buildGameResults(room);
  try {
    // Save even a short game with no question yet. The pending record is
    // deleted in the same transaction, so a restart cannot pay twice.
    await saveGameResults(results.rows, room.code);
  } catch (error) {
    console.error('Ergebnisse konnten nicht gespeichert werden:', error);
    return false;
  }
  room.results = results;
  room.resultsSaved = true;
  for (const student of room.students.values()) student.ready = false;
  room.status = 'ended';
  room.paused = false;
  room.round.state = 'ended';
  room.round.speedOpen = false;
  broadcast(room);
  void emitPlayerUpdates(results.rows);
  return true;
}

/** End a game when the teacher dashboard and presentation are both gone. */
function scheduleAutoEnd(room) {
  if (room.autoEndTimer || room.status !== 'playing') return;
  const attempt = async () => {
    room.autoEndTimer = null;
    if (room.status !== 'playing') return;
    if (room.teacherSocketIds.size > 0) return;
    if (!(await finishGame(room)) && room.status === 'playing' && !room.autoEndTimer) {
      room.autoEndTimer = setTimeout(attempt, 30000);
      room.autoEndTimer.unref?.();
    }
  };
  room.autoEndTimer = setTimeout(attempt, TEACHER_GRACE_MS);
  room.autoEndTimer.unref?.();
}

function teacherRoom(socket, code) {
  const room = getRoom(code);
  if (!room) return { error: 'Diesen Raum gibt es nicht mehr.' };
  if (socket.data.teacherOf !== room.code || socket.data.teacherToken !== room.teacherToken) {
    return { error: 'Du hast keine Berechtigung für diesen Raum.' };
  }
  return { room };
}

function studentRoom(socket, code) {
  const room = getRoom(code);
  if (!room) return { error: 'Diesen Raum gibt es nicht mehr.' };
  if (socket.data.studentOf !== room.code) {
    return { error: 'Du bist nicht in diesem Raum.' };
  }
  const student = room.students.get(socket.data.studentId);
  if (!student) return { error: 'Du bist nicht mehr in diesem Raum.' };
  return { room, student };
}

function roundStateForPublish(room) {
  room.round.id += 1;
  room.round.raceId = null;
  room.round.state = 'locked';
  room.round.winnerId = null;
  room.round.winnerName = null;
  room.round.winnerMs = null;
  room.round.armedAt = null;
  room.round.pausedAt = null;
  room.round.pausedTotalMs = 0;
  room.round.speedOpen = false;
  room.round.result = null;
  room.round.excluded = [];
  room.round.buzzes = [];
}

function resetRound(room, { clearQuestion }) {
  room.round.id += 1;
  room.round.raceId = null;
  room.round.state = 'idle';
  room.round.winnerId = null;
  room.round.winnerName = null;
  room.round.winnerMs = null;
  room.round.armedAt = null;
  room.round.pausedAt = null;
  room.round.pausedTotalMs = 0;
  room.round.speedOpen = false;
  room.round.result = null;
  room.round.excluded = [];
  room.round.buzzes = [];
  if (clearQuestion) room.question = '';
}

function armRound(room, question) {
  room.question = question;
  room.round.id += 1;
  room.round.state = 'armed';
  room.round.winnerId = null;
  room.round.winnerName = null;
  room.round.winnerMs = null;
  room.round.armedAt = Date.now();
  room.round.pausedAt = null;
  room.round.pausedTotalMs = 0;
  room.round.speedOpen = true;
  room.round.result = null;
  room.round.buzzes = [];
  room.raceSeq += 1;
  room.round.raceId = room.raceSeq;
  room.speedRaces.push({
    id: room.raceSeq,
    questionNumber: room.questionNumber,
    buzzes: room.round.buzzes,
    armedAt: room.round.armedAt,
  });
}

function resetGameStats(room) {
  room.firstCorrectId = null;
  room.raceSeq = 0;
  room.speedRaces = [];
  room.results = null;
  room.resultsSaved = false;
  room.questionsShown = 0;
  for (const student of room.students.values()) {
    student.score = 0;
    student.ready = false;
    student.correctAnswers = 0;
    student.speedPoints = 0;
    student.roundsWon = 0;
    student.buzzCount = 0;
    student.totalBuzzMs = 0;
    student.bestMs = null;
  }
}

function speedPointsForRank(rank) {
  return rank <= SPEED_POINTS.length ? SPEED_POINTS[rank - 1] : 10;
}

function pushHistory(room, correct) {
  const entry = {
    question: room.question,
    winnerName: room.round.winnerName,
    correct,
    at: Date.now(),
  };
  room.history = [...room.history, entry].slice(-20);
}

function attachTeacher(socket, room) {
  if (room.autoEndTimer) {
    clearTimeout(room.autoEndTimer);
    room.autoEndTimer = null;
  }
  room.teacherSocketIds.add(socket.id);
  socket.data.teacherOf = room.code;
  socket.data.teacherToken = room.teacherToken;
  socket.join(room.code);
}

function pendingPlayers(room) {
  return [...room.students.values()].map((student) => ({
    id: student.playerId,
    name: student.name,
    joinedAt: student.joinedAt,
  }));
}

/** Keep the crash-safety snapshot in sync with the room. */
function syncPendingGame(room) {
  if (room.status !== 'playing') return;
  startPendingGame(room.code, pendingPlayers(room)).catch((error) => {
    console.error('Teilnahme konnte nicht gesichert werden:', error.message);
  });
}

/** Kick a student and tell their device why. */
function removeStudent(room, student, reason) {
  if (student.socketId) {
    const studentSocket = io.sockets.sockets.get(student.socketId);
    if (studentSocket) {
      studentSocket.emit('you:removed', { reason });
      studentSocket.leave(room.code);
      studentSocket.data.studentOf = null;
      studentSocket.data.studentId = null;
    }
  }
  room.students.delete(student.id);
  syncPendingGame(room);
}

function makeRoomStudent(player) {
  return {
    id: crypto.randomUUID(),
    token: crypto.randomBytes(24).toString('base64url'),
    playerId: player.id,
    name: player.name,
    avatarEmoji: player.avatarEmoji ?? null,
    frameClass: player.frameClass ?? 'frame-classic',
    effectClass: player.effectClass ?? 'effect-classic',
    score: 0,
    ready: false,
    correctAnswers: 0,
    speedPoints: 0,
    roundsWon: 0,
    buzzCount: 0,
    totalBuzzMs: 0,
    bestMs: null,
    joinedAt: Date.now(),
    socketId: null,
  };
}

function buildGameResults(room) {
  const rows = [];

  for (const student of room.students.values()) {
    // Every child who was in the room when the game ends gets the participation coins.
    // This also covers a game that the teacher ends before the first question.
    const participation = 20;
    const firstCorrect = room.firstCorrectId === student.id ? 30 : 0;
    const coinsEarned = participation + firstCorrect;

    rows.push({
      playerId: student.playerId,
      studentId: student.id,
      name: student.name,
      avatarEmoji: student.avatarEmoji ?? null,
      frameClass: student.frameClass ?? 'frame-classic',
      effectClass: student.effectClass ?? 'effect-classic',
      score: student.score,
      speedPoints: student.speedPoints,
      correctAnswers: student.correctAnswers,
      roundsWon: student.roundsWon,
      buzzCount: student.buzzCount,
      totalBuzzMs: student.totalBuzzMs,
      bestMs: student.bestMs,
      joinedAt: student.joinedAt,
      coinsEarned,
      coinParts: {
        participation,
        firstCorrect,
        fastest: 0,
        second: 0,
      },
    });
  }

  rows.sort(
    (a, b) =>
      b.score - a.score ||
      b.correctAnswers - a.correctAnswers ||
      a.joinedAt - b.joinedAt,
  );
  rows.forEach((row, index) => {
    row.rank = index + 1;
  });

  const fastestCandidates = rows
    .filter((row) => row.bestMs !== null)
    .sort((a, b) => a.bestMs - b.bestMs || a.name.localeCompare(b.name, 'de'));

  // Show the five fastest players. If the fifth place is a tie, show all tied players.
  const cutoff = fastestCandidates[4]?.bestMs ?? null;
  let lastMs = null;
  let tiedRank = 0;
  const fastest = fastestCandidates
    .filter((row, index) => index < 5 || (cutoff !== null && row.bestMs === cutoff))
    .map((row, index) => {
      if (lastMs === null || row.bestMs !== lastMs) tiedRank = index + 1;
      lastMs = row.bestMs;
      return {
        studentId: row.studentId,
        name: row.name,
        avatarEmoji: row.avatarEmoji,
        frameClass: row.frameClass,
        bestMs: row.bestMs,
        rank: tiedRank,
      };
    });

  // Fastest and second-place bonuses are once per game, matching the 80-coin example.
  // They follow the visible ranks, so a tie at first leaves no second-place bonus.
  const rankByMs = new Map(fastest.map((entry) => [entry.bestMs, entry.rank]));
  for (const row of rows) {
    if (row.bestMs === null) continue;
    const speedRank = rankByMs.get(row.bestMs);
    row.coinParts.fastest = speedRank === 1 ? 20 : 0;
    row.coinParts.second = speedRank === 2 ? 10 : 0;
    row.coinsEarned = row.coinParts.participation + row.coinParts.firstCorrect +
      row.coinParts.fastest + row.coinParts.second;
  }

  return {
    endedAt: Date.now(),
    questionsShown: room.questionsShown,
    rows,
    fastest,
  };
}

/** API ------------------------------------------------------------------ */

app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

const bearerToken = (req) => {
  const header = String(req.headers.authorization ?? '');
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
};

const authPlayer = route(async (req, res, next) => {
  const player = await getPlayerByToken(bearerToken(req));
  if (!player) {
    return res.status(401).json({
      ok: false,
      error: 'Dein Profil wurde nicht gefunden. Bitte lade die Seite neu.',
    });
  }
  req.player = player;
  return next();
});

const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
const loginFailures = new Map();

const loginKey = (req, name) =>
  `${req.ip}|${name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE')}`;

function loginBlocked(key) {
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (entry.resetAt <= Date.now()) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

function noteLoginFailure(key) {
  const at = Date.now();
  if (loginFailures.size > 1000) {
    for (const [entryKey, entry] of loginFailures) {
      if (entry.resetAt <= at) loginFailures.delete(entryKey);
    }
  }
  const entry = loginFailures.get(key);
  if (!entry || entry.resetAt <= at) {
    loginFailures.set(key, { count: 1, resetAt: at + LOGIN_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

app.get('/api/shop', (_req, res) => {
  res.json({ ok: true, items: SHOP_ITEMS });
});

app.post('/api/players', route(async (req, res) => {
  const name = cleanText(req.body?.name, 24);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (name.length < 2) {
    return res.status(400).json({
      ok: false,
      error: 'Dein Name braucht mindestens 2 Zeichen.',
    });
  }
  if (password.length < 4) {
    return res.status(400).json({
      ok: false,
      error: 'Dein Passwort braucht mindestens 4 Zeichen.',
    });
  }
  if (password.length > 64) {
    return res.status(400).json({
      ok: false,
      error: 'Dein Passwort ist zu lang. Nimm höchstens 64 Zeichen.',
    });
  }
  const result = await createPlayer(name, password);
  if (!result.ok) {
    const message =
      result.reason === 'weak-password'
        ? 'Dein Passwort braucht mindestens 4 Zeichen.'
        : 'Diesen Namen gibt es schon. Wähle einen anderen Namen oder melde dich an.';
    return res.status(result.reason === 'weak-password' ? 400 : 409).json({
      ok: false,
      error: message,
    });
  }
  return res.status(201).json({ ok: true, token: result.token, player: result.player });
}));

app.post('/api/login', route(async (req, res) => {
  const name = cleanText(req.body?.name, 24);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (name.length < 2 || password.length < 1) {
    return res.status(400).json({
      ok: false,
      error: 'Bitte gib deinen Namen und dein Passwort ein.',
    });
  }
  const key = loginKey(req, name);
  if (loginBlocked(key)) {
    return res.status(429).json({
      ok: false,
      error: 'Zu viele Versuche. Warte ein paar Minuten und versuche es noch einmal.',
    });
  }
  const result = await loginPlayer(name, password);
  if (!result.ok) {
    noteLoginFailure(key);
    return res.status(401).json({ ok: false, error: 'Name oder Passwort stimmt nicht.' });
  }
  loginFailures.delete(key);
  return res.json({ ok: true, token: result.token, player: result.player });
}));

app.get('/api/me', authPlayer, (req, res) => {
  res.json({ ok: true, player: req.player });
});

app.patch('/api/me', authPlayer, route(async (req, res) => {
  const name = cleanText(req.body?.name, 24);
  if (name.length < 2) {
    return res.status(400).json({
      ok: false,
      error: 'Dein Name braucht mindestens 2 Zeichen.',
    });
  }
  const result = await renamePlayer(req.player.id, name);
  if (!result.ok) {
    return res.status(409).json({
      ok: false,
      error: 'Diesen Namen gibt es schon. Wähle einen anderen Namen.',
    });
  }
  return res.json({ ok: true, player: result.player });
}));

app.post('/api/me/password', authPlayer, route(async (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 4) {
    return res.status(400).json({
      ok: false,
      error: 'Dein Passwort braucht mindestens 4 Zeichen.',
    });
  }
  if (password.length > 64) {
    return res.status(400).json({
      ok: false,
      error: 'Dein Passwort ist zu lang. Nimm höchstens 64 Zeichen.',
    });
  }
  const result = await setPlayerPassword(req.player.id, password);
  if (!result.ok) {
    return res.status(409).json({
      ok: false,
      error: 'Du hast schon ein Passwort für dein Profil.',
    });
  }
  return res.json({ ok: true, player: result.player });
}));

app.post('/api/shop/buy', authPlayer, route(async (req, res) => {
  const item = ITEM_BY_ID.get(String(req.body?.itemId ?? ''));
  if (!item) return res.status(404).json({ ok: false, error: 'Diesen Gegenstand gibt es nicht.' });
  if (item.price === 0) {
    return res.status(400).json({ ok: false, error: 'Dieser Gegenstand kostet keine Coins.' });
  }
  const result = await buyItem(req.player.id, item);
  return res.status(result.ok ? 200 : 400).json(result);
}));

app.post('/api/shop/equip', authPlayer, route(async (req, res) => {
  const item = ITEM_BY_ID.get(String(req.body?.itemId ?? ''));
  if (!item) return res.status(404).json({ ok: false, error: 'Diesen Gegenstand gibt es nicht.' });
  const result = await equipItem(req.player.id, item);
  return res.status(result.ok ? 200 : 400).json(result);
}));

app.use('/api', (_req, res) => {
  res.status(404).json({ ok: false, error: 'Diese Adresse gibt es nicht.' });
});

/** Socket game ----------------------------------------------------------- */

io.on('connection', (socket) => {
  // A tab can watch one profile. The token is checked against the database.
  socket.on('player:subscribe', safeHandler(async (payload, ack) => {
    if (socket.data.playerRoom) {
      socket.leave(socket.data.playerRoom);
      socket.data.playerRoom = null;
    }
    const player = await getPlayerByToken(payload.token);
    if (!player) return reply(ack, { ok: true });
    const room = `player:${player.id}`;
    socket.join(room);
    socket.data.playerRoom = room;
    return reply(ack, { ok: true });
  }));

  socket.on('teacher:create', safeHandler(async (payload, ack) => {
    const teacherName = cleanText(payload.teacherName, 28);
    const gameName = cleanText(payload.gameName, 40) || 'Buzzer-Runde';
    const mode = payload.mode === 'instant' ? 'instant' : 'all';

    if (teacherName.length < 2) {
      return reply(ack, { ok: false, error: 'Bitte gib einen Namen mit mindestens 2 Zeichen ein.' });
    }

    const room = makeRoom({ teacherName, gameName, mode });
    attachTeacher(socket, room);
    reply(ack, {
      ok: true,
      code: room.code,
      token: room.teacherToken,
      presenterKey: room.presenterKey,
    });
    broadcast(room);
  }));

  socket.on('teacher:join', safeHandler(async (payload, ack) => {
    const room = getRoom(payload.code);
    if (!room) {
      return reply(ack, { ok: false, error: 'Diesen Raum gibt es nicht. Prüfe den Code.' });
    }
    if (String(payload.token || '') !== room.teacherToken) {
      return reply(ack, {
        ok: false,
        error: 'Diese Lehrkraft-Sitzung gehört nicht zu diesem Gerät. Erstelle einen neuen Raum.',
      });
    }
    attachTeacher(socket, room);
    reply(ack, { ok: true, room: publicRoom(room), presenterKey: room.presenterKey });
    broadcast(room);
  }));

  socket.on('presenter:join', safeHandler(async (payload, ack) => {
    const room = getRoom(payload.code);
    if (!room) {
      return reply(ack, { ok: false, error: 'Diesen Raum gibt es nicht. Prüfe den Code.' });
    }
    if (String(payload.key || '') !== room.presenterKey) {
      return reply(ack, {
        ok: false,
        error: 'Dieser Präsentations-Link ist nicht gültig. Öffne die Präsentation aus dem Lehrer-Dashboard.',
      });
    }
    room.presenterSocketIds.add(socket.id);
    socket.data.presenterOf = room.code;
    socket.join(room.code);
    reply(ack, { ok: true, room: publicRoom(room) });
  }));

  socket.on('teacher:start', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.status !== 'lobby') {
      return reply(ack, { ok: false, error: 'Das Spiel läuft schon.' });
    }
    if (room.mode === 'all' && room.students.size === 0) {
      return reply(ack, { ok: false, error: 'Warte, bis mindestens ein Kind beigetreten ist.' });
    }
    try {
      await startPendingGame(room.code, pendingPlayers(room));
    } catch (error) {
      console.error('Spielstart konnte nicht gesichert werden:', error.message);
      return reply(ack, {
        ok: false,
        error: 'Das Spiel konnte nicht gestartet werden. Versuche es noch einmal.',
      });
    }
    if (room.status !== 'lobby' || !rooms.has(room.code)) {
      return reply(ack, { ok: false, error: 'Das Spiel läuft schon.' });
    }
    room.status = 'playing';
    room.paused = false;
    room.questionNumber = 1;
    resetGameStats(room);
    resetRound(room, { clearQuestion: true });
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('teacher:publish', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.status !== 'playing') {
      return reply(ack, { ok: false, error: 'Das Spiel läuft gerade nicht.' });
    }
    const question = cleanText(payload.question, 220);
    if (question.length < 3) {
      return reply(ack, { ok: false, error: 'Gib zuerst eine Frage ein.' });
    }
    room.question = question;
    room.questionsShown += 1;
    roundStateForPublish(room);
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('teacher:arm', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.status !== 'playing') {
      return reply(ack, { ok: false, error: 'Das Spiel läuft gerade nicht.' });
    }
    if (room.paused) {
      return reply(ack, { ok: false, error: 'Das Spiel ist pausiert. Setze es zuerst fort.' });
    }
    if (room.round.state === 'armed' || room.round.state === 'winner') {
      return reply(ack, { ok: false, error: 'Der Buzzer ist schon freigegeben.' });
    }
    const question = cleanText(payload.question ?? room.question, 220);
    if (question.length < 3) {
      return reply(ack, { ok: false, error: 'Gib zuerst eine Frage ein.' });
    }
    armRound(room, question);
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('teacher:lock', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.round.state === 'armed') {
      room.round.state = 'locked';
      room.round.speedOpen = false;
      room.round.result = 'closed';
      reply(ack, { ok: true });
      broadcast(room);
      return;
    }
    if (room.round.state === 'winner' && room.round.speedOpen) {
      room.round.speedOpen = false;
      reply(ack, { ok: true });
      broadcast(room);
      return;
    }
    reply(ack, { ok: false, error: 'Der Buzzer ist nicht offen.' });
  }));

  socket.on('teacher:mark', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.round.state !== 'winner') {
      return reply(ack, { ok: false, error: 'Es gibt gerade keinen Gewinner.' });
    }
    const student = room.students.get(room.round.winnerId);
    if (!student) {
      return reply(ack, { ok: false, error: 'Der Gewinner ist nicht mehr im Raum.' });
    }
    const correct = Boolean(payload.correct);
    room.round.speedOpen = false;
    if (correct) {
      student.score += CORRECT_POINTS;
      student.correctAnswers += 1;
      if (!room.firstCorrectId) room.firstCorrectId = student.id;
      room.round.state = 'scored';
      room.round.result = 'correct';
    } else {
      room.round.state = 'wrong';
      room.round.result = 'wrong';
      for (const buzz of room.round.buzzes) {
        if (!room.round.excluded.includes(buzz.studentId)) {
          room.round.excluded.push(buzz.studentId);
        }
      }
      if (!room.round.excluded.includes(student.id)) room.round.excluded.push(student.id);
    }
    pushHistory(room, correct);
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('teacher:next', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.status !== 'playing') {
      return reply(ack, { ok: false, error: 'Das Spiel läuft gerade nicht.' });
    }
    resetRound(room, { clearQuestion: true });
    room.questionNumber += 1;
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('teacher:award', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    const student = room.students.get(String(payload.studentId || ''));
    if (!student) return reply(ack, { ok: false, error: 'Dieses Kind ist nicht im Raum.' });
    const delta = Math.trunc(Number(payload.delta));
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 5) {
      return reply(ack, { ok: false, error: 'Ungültige Punktzahl.' });
    }
    student.score = Math.max(0, student.score + delta);
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('teacher:kick', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    const student = room.students.get(String(payload.studentId || ''));
    if (!student) return reply(ack, { ok: false, error: 'Dieses Kind ist nicht im Raum.' });
    if (room.round.winnerId === student.id && room.round.state === 'winner') {
      room.round.state = 'locked';
      room.round.speedOpen = false;
      room.round.winnerId = null;
      room.round.winnerName = null;
      room.round.winnerMs = null;
    }
    if (student.token) room.blockedTokens.add(student.token);
    if (student.playerId) room.blockedPlayerIds.add(student.playerId);
    room.blockedNames.add(student.name.toLowerCase());
    removeStudent(room, student, 'Die Lehrkraft hat dich aus dem Raum genommen.');
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('teacher:pause', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.status !== 'playing') {
      return reply(ack, { ok: false, error: 'Das Spiel läuft gerade nicht.' });
    }
    const nextPaused = Boolean(payload.paused);
    if (nextPaused && !room.paused) {
      if (
        room.round.armedAt &&
        room.round.speedOpen &&
        (room.round.state === 'armed' || room.round.state === 'winner')
      ) {
        room.round.pausedAt = Date.now();
      }
    } else if (!nextPaused && room.paused) {
      if (room.round.pausedAt) {
        room.round.pausedTotalMs += Date.now() - room.round.pausedAt;
        room.round.pausedAt = null;
      }
    }
    room.paused = nextPaused;
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('teacher:end', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.status !== 'playing') {
      return reply(ack, { ok: false, error: 'Das Spiel läuft gerade nicht.' });
    }
    if (!(await finishGame(room))) {
      return reply(ack, {
        ok: false,
        error: 'Die Ergebnisse konnten nicht gespeichert werden. Versuche es noch einmal.',
      });
    }
    reply(ack, { ok: true });
  }));

  socket.on('teacher:restart', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.status !== 'ended') {
      return reply(ack, { ok: false, error: 'Das Spiel ist noch nicht beendet.' });
    }
    room.status = 'lobby';
    room.paused = false;
    room.question = '';
    room.questionNumber = 1;
    room.history = [];
    room.blockedTokens.clear();
    room.blockedNames.clear();
    room.blockedPlayerIds.clear();
    resetGameStats(room);
    resetRound(room, { clearQuestion: true });
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('teacher:delete', safeHandler(async (payload, ack) => {
    const gate = teacherRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room } = gate;
    if (room.status === 'playing' && !(await finishGame(room))) {
      return reply(ack, {
        ok: false,
        error: 'Die Ergebnisse konnten nicht gespeichert werden. Versuche es noch einmal.',
      });
    }
    removeRoom(room, 'Die Lehrkraft hat den Raum beendet.');
    reply(ack, { ok: true });
  }));

  socket.on('student:join', safeHandler(async (payload, ack) => {
    const room = getRoom(payload.code);
    if (!room) {
      return reply(ack, { ok: false, error: 'Diesen Raum gibt es nicht. Prüfe den Code noch einmal.' });
    }
    const player = await getPlayerByToken(payload.playerToken);
    if (rooms.get(room.code) !== room) {
      return reply(ack, { ok: false, error: 'Diesen Raum gibt es nicht mehr.' });
    }
    if (!player) {
      return reply(ack, {
        ok: false,
        error: 'Dein Profil wurde nicht gefunden. Lade die Seite neu und melde dich an.',
      });
    }
    if (room.blockedPlayerIds.has(player.id)) {
      return reply(ack, {
        ok: false,
        error: 'Die Lehrkraft hat dich aus diesem Raum genommen.',
      });
    }

    const token = String(payload.token || '');
    if (token && room.blockedTokens.has(token)) {
      return reply(ack, {
        ok: false,
        error: 'Die Lehrkraft hat dich aus diesem Raum genommen.',
      });
    }

    let student = token
      ? [...room.students.values()].find((entry) => entry.token === token)
      : null;
    if (student && student.playerId !== player.id) {
      return reply(ack, { ok: false, error: 'Diese Sitzung gehört zu einem anderen Profil.' });
    }
    if (!student) {
      student = [...room.students.values()].find((entry) => entry.playerId === player.id) ?? null;
    }

    if (!student && room.status === 'ended') {
      return reply(ack, { ok: false, error: 'Dieses Spiel ist schon zu Ende.' });
    }

    if (!student) {
      if (room.blockedNames.has(player.name.toLowerCase())) {
        return reply(ack, {
          ok: false,
          error: 'Die Lehrkraft hat dich aus diesem Raum genommen.',
        });
      }
      if (room.students.size >= MAX_STUDENTS) {
        return reply(ack, { ok: false, error: 'Der Raum ist voll. Bitte warte einen Moment.' });
      }
      const nameTaken = [...room.students.values()].some(
        (entry) => entry.name.toLowerCase() === player.name.toLowerCase(),
      );
      if (nameTaken) {
        return reply(ack, {
          ok: false,
          error: 'Dieser Name ist schon vergeben. Nimm bitte einen anderen Namen.',
        });
      }
      student = makeRoomStudent(player);
      room.students.set(student.id, student);
    }

    student.name = player.name;
    student.avatarEmoji = player.avatarEmoji ?? null;
    student.frameClass = player.frameClass ?? 'frame-classic';
    student.effectClass = player.effectClass ?? 'effect-classic';
    student.socketId = socket.id;
    socket.data.studentOf = room.code;
    socket.data.studentId = student.id;
    socket.join(room.code);
    syncPendingGame(room);

    reply(ack, {
      ok: true,
      studentId: student.id,
      token: student.token,
      name: student.name,
      room: publicRoom(room),
    });
    broadcast(room);
  }));

  socket.on('student:buzz', safeHandler(async (payload, ack) => {
    const gate = studentRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room, student } = gate;

    if (room.status !== 'playing') {
      return reply(ack, { ok: false, reason: 'closed', error: 'Das Spiel läuft gerade nicht.' });
    }
    if (room.paused) {
      return reply(ack, { ok: false, reason: 'paused', error: 'Das Spiel ist pausiert.' });
    }
    if (
      room.round.state !== 'armed' &&
      !(room.round.state === 'winner' && room.round.speedOpen)
    ) {
      return reply(ack, {
        ok: false,
        reason: 'late',
        error: room.round.winnerName
          ? `${room.round.winnerName} war schneller.`
          : 'Der Buzzer ist nicht freigegeben.',
      });
    }
    if (Number(payload.roundId) !== room.round.id) {
      return reply(ack, {
        ok: false,
        reason: 'closed',
        error: 'Der Buzzer ist noch nicht freigegeben.',
      });
    }
    if (student.socketId !== socket.id) {
      return reply(ack, { ok: false, reason: 'replaced', error: 'Du bist auf einem anderen Gerät angemeldet.' });
    }
    if (room.round.excluded.includes(student.id)) {
      return reply(ack, {
        ok: false,
        reason: 'excluded',
        error: 'Du hast diese Frage schon versucht.',
      });
    }
    if (room.round.buzzes.some((buzz) => buzz.studentId === student.id)) {
      return reply(ack, {
        ok: false,
        reason: 'late',
        error: 'Du hast in dieser Runde schon gebuzzert.',
      });
    }

    const now = Date.now();
    const ms = Math.max(0, now - room.round.armedAt - room.round.pausedTotalMs);
    const isFirst = room.round.state === 'armed';
    if (isFirst) {
      room.round.state = 'winner';
      room.round.winnerId = student.id;
      room.round.winnerName = student.name;
      room.round.winnerMs = ms;
      student.roundsWon += 1;
    }
    const rank = 1 + room.round.buzzes.filter((buzz) => buzz.ms < ms).length;
    const points = speedPointsForRank(rank);
    student.score += points;
    student.speedPoints += points;
    student.buzzCount += 1;
    student.totalBuzzMs += ms;
    student.bestMs = student.bestMs === null ? ms : Math.min(student.bestMs, ms);

    const buzz = {
      studentId: student.id,
      name: student.name,
      avatarEmoji: student.avatarEmoji ?? null,
      ms,
      rank,
      points,
      at: now,
    };
    room.round.buzzes.push(buzz);

    reply(ack, {
      ok: true,
      ms,
      rank,
      points,
      isFirst,
      winnerName: room.round.winnerName,
    });
    broadcast(room);
  }));

  socket.on('student:ready', safeHandler(async (payload, ack) => {
    const gate = studentRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room, student } = gate;
    if (room.status !== 'ended') {
      return reply(ack, { ok: false, error: 'Das Spiel läuft noch.' });
    }
    student.ready = true;
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('student:leave', safeHandler(async (payload, ack) => {
    const gate = studentRoom(socket, payload.code);
    if (gate.error) return reply(ack, { ok: false, error: gate.error });
    const { room, student } = gate;
    removeStudent(room, student, 'Du hast den Raum verlassen.');
    socket.data.studentOf = null;
    socket.data.studentId = null;
    reply(ack, { ok: true });
    broadcast(room);
  }));

  socket.on('disconnect', () => {
    for (const room of rooms.values()) {
      let changed = false;
      for (const student of room.students.values()) {
        if (student.socketId === socket.id) {
          student.socketId = null;
          changed = true;
        }
      }
      const teacherGone = room.teacherSocketIds.delete(socket.id);
      const presenterGone = room.presenterSocketIds.delete(socket.id);
      if (changed) broadcast(room);
      if ((teacherGone || presenterGone) && room.teacherSocketIds.size === 0) {
        scheduleAutoEnd(room);
      }
    }
  });
});

app.get('/healthz', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

let maintenanceTimer = null;

/** Close idle rooms, keep live games marked as running and settle interrupted ones. */
async function maintenance() {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    if (now - room.lastActivity > ROOM_TTL_MS) {
      if (room.status === 'playing' && !(await finishGame(room))) continue;
      removeRoom(room, 'Der Raum wurde nach langer Pause geschlossen.');
    }
  }
  const playing = [...rooms.values()].filter((room) => room.status === 'playing');
  await touchPendingGames(playing.map((room) => room.code));
  await settlePendingGames();
}

/**
 * Start housekeeping for this instance. The timer is unref'd, so it never keeps
 * the process alive on its own.
 */
export async function startBackground() {
  // Pay participation coins for games that were interrupted by a server stop.
  await settlePendingGames();
  if (maintenanceTimer) return;
  maintenanceTimer = setInterval(() => {
    maintenance().catch((error) => console.error('Wartung fehlgeschlagen:', error.message));
  }, 5 * 60 * 1000);
  maintenanceTimer.unref();
}

/** Save every running game before this instance stops. */
export async function finishAllGames() {
  if (maintenanceTimer) {
    clearInterval(maintenanceTimer);
    maintenanceTimer = null;
  }
  for (const room of [...rooms.values()]) {
    if (room.status !== 'playing') continue;
    try {
      await finishGame(room);
    } catch (error) {
      console.error('Spiel konnte beim Herunterfahren nicht gespeichert werden:', error.message);
    }
  }
}

/** Tell every open tab that this instance is restarting, so it reconnects right away. */
export function disconnectAllSockets() {
  io.disconnectSockets(true);
}

export { closeDatabase };
