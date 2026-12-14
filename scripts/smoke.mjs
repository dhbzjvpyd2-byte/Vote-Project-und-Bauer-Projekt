/**
 * End-to-end server smoke test for SchulBuzzer.
 * Checks real server-measured buzz times, speed points, coins, profiles,
 * the shop, and persistence-friendly data. Run against a fresh test database.
 */
import fs from 'node:fs';
import { io } from 'socket.io-client';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const PASSWORD = 'buzzer123';
const failures = [];
const sockets = [];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function check(name, condition, detail = '') {
  const mark = condition ? 'OK ' : 'FAIL';
  console.log(`${mark} ${name}${detail ? ` (${detail})` : ''}`);
  if (!condition) failures.push(name);
  return condition;
}

function must(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitFor(fn, label, timeout = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = fn();
    if (value) return value;
    await sleep(25);
  }
  throw new Error(`Timeout: ${label}`);
}

async function http(path, options = {}) {
  const { method = 'GET', token = '', body } = options;
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, ...data };
}

function connect() {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      timeout: 6000,
    });
    sockets.push(socket);
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 7000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function emit(socket, event, payload = {}) {
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, payload, (error, response) => {
      if (error) resolve({ ok: false, error: String(error) });
      else resolve(response ?? { ok: false, error: 'empty response' });
    });
  });
}

async function createPlayer(name, password = PASSWORD) {
  const result = await http('/api/players', { method: 'POST', body: { name, password } });
  must(result.ok && result.token && result.player, `Profil ${name} konnte nicht erstellt werden`);
  return { name, token: result.token, player: result.player };
}

async function me(profile) {
  return http('/api/me', { token: profile.token });
}

try {
  console.log('SchulBuzzer smoke test', BASE);

  // Profile creation and authentication.
  const badMe = await http('/api/me', { token: 'definitely-not-a-real-token' });
  check('unknown profile token is rejected', badMe.status === 401);
  const shortName = await http('/api/players', { method: 'POST', body: { name: 'A', password: PASSWORD } });
  check('name needs at least two characters', shortName.status === 400);
  const noPassword = await http('/api/players', { method: 'POST', body: { name: 'Ohne Passwort' } });
  check('profile needs a password', noPassword.status === 400);
  const shortPassword = await http('/api/players', { method: 'POST', body: { name: 'Kurzes Passwort', password: '123' } });
  check('password needs at least four characters', shortPassword.status === 400);

  const shop = await http('/api/shop');
  check('shop catalog is available', shop.ok && shop.items.length >= 20, `${shop.items?.length ?? 0} items`);

  const names = ['Anna Test', 'Ben Test', 'Carla Test', 'David Test', 'Emma Test', 'Fynn Test'];
  const players = [];
  for (const name of names) players.push(await createPlayer(name));
  const anna = players[0];
  check('new profile starts with zero coins and free items', anna.player.coins === 0 && anna.player.owned.length >= 5);

  // Name and password authentication.
  const duplicate = await http('/api/players', {
    method: 'POST',
    body: { name: 'anna test', password: PASSWORD },
  });
  check('player name is unique across letter case', duplicate.status === 409);
  const wrongLogin = await http('/api/login', {
    method: 'POST',
    body: { name: 'Anna Test', password: 'falsch' },
  });
  check('wrong password is rejected', wrongLogin.status === 401);
  const login = await http('/api/login', {
    method: 'POST',
    body: { name: 'anna test', password: PASSWORD },
  });
  check(
    'login with name and password works',
    login.ok && Boolean(login.token) && login.player?.name === 'Anna Test',
    login.error ?? '',
  );
  check('new profiles store a password', Boolean(login.player?.hasPassword));
  must(login.ok && login.token, 'Login token missing');
  anna.token = login.token;
  fs.writeFileSync('/tmp/schulbuzzer-anna-token', anna.token, { mode: 0o600 });
  const passwordAgain = await http('/api/me/password', {
    method: 'POST',
    token: anna.token,
    body: { password: 'anderes123' },
  });
  check('the legacy password route cannot overwrite a password', passwordAgain.status === 409);
  const nameConflict = await http('/api/me', {
    method: 'PATCH',
    token: anna.token,
    body: { name: 'Ben Test' },
  });
  check('renaming to an existing name is rejected', nameConflict.status === 409);

  // A second tab can watch the profile. The server pushes the new coin balance at game end.
  const watcher = await connect();
  const liveProfiles = [];
  watcher.on('player:update', (payload) => {
    if (payload?.player?.id === anna.player.id) liveProfiles.push(payload.player);
  });
  const watched = await emit(watcher, 'player:subscribe', { token: anna.token });
  check('player can subscribe to live profile updates', watched.ok, watched.error ?? '');

  // Teacher room and student joins.
  const teacher = await connect();
  const created = await emit(teacher, 'teacher:create', {
    teacherName: 'Frau Test',
    gameName: 'Speed-Test',
    mode: 'instant',
  });
  must(created.ok, `Raum konnte nicht erstellt werden: ${created.error}`);
  const code = created.code;
  let latest = null;
  teacher.on('room:update', (room) => {
    if (room.code === code) latest = room;
  });
  const teacherJoin = await emit(teacher, 'teacher:join', {
    code,
    token: created.token,
  });
  must(teacherJoin.ok, `Teacher rejoin failed: ${teacherJoin.error}`);
  latest = teacherJoin.room;

  const students = [];
  for (const profile of players) {
    const socket = await connect();
    let studentLatest = null;
    socket.on('room:update', (room) => {
      if (room.code === code) studentLatest = room;
    });
    const joined = await emit(socket, 'student:join', {
      code,
      playerToken: profile.token,
      name: 'Ignored fake name',
    });
    must(joined.ok, `Join ${profile.name} failed: ${joined.error}`);
    check(
      `server uses profile name for ${profile.name}`,
      joined.name === profile.name,
      joined.name,
    );
    students.push({ socket, profile, sessionToken: joined.token, studentId: joined.studentId, get latest() { return studentLatest; } });
  }
  await waitFor(() => latest.students.length === 6, 'six students in room');
  check('six players joined', latest.students.length === 6);

  const started = await emit(teacher, 'teacher:start', { code });
  must(started.ok, `Start failed: ${started.error}`);
  await waitFor(() => latest.status === 'playing', 'game starts');

  const publish1 = await emit(teacher, 'teacher:publish', {
    code,
    question: 'Welcher Planet ist der Sonne am nächsten?',
  });
  must(publish1.ok, `Publish failed: ${publish1.error}`);
  await waitFor(() => latest.round.state === 'locked', 'question is visible and locked');

  const earlyBuzz = await emit(students[0].socket, 'student:buzz', {
    code,
    roundId: latest.round.id,
  });
  check('buzz before release is rejected', earlyBuzz.ok === false);

  const arm1 = await emit(teacher, 'teacher:arm', { code });
  must(arm1.ok, `Arm failed: ${arm1.error}`);
  const round1 = await waitFor(
    () => (latest.round.state === 'armed' ? latest.round : null),
    'buzzer armed',
  );

  const expectedPoints = [100, 80, 60, 40, 20, 10];
  const firstResults = [];
  for (let index = 0; index < students.length; index += 1) {
    await sleep(90);
    const result = await emit(students[index].socket, 'student:buzz', {
      code,
      roundId: round1.id,
    });
    firstResults.push(result);
    check(`buzz ${index + 1} accepted`, result.ok, result.error ?? '');
    check(`buzz ${index + 1} rank ${index + 1}`, result.rank === index + 1, `rank ${result.rank}`);
    check(
      `buzz ${index + 1} earns ${expectedPoints[index]} speed points`,
      result.points === expectedPoints[index],
      `${result.points}`,
    );
    check(`buzz ${index + 1} has a measured time`, Number.isFinite(result.ms) && result.ms >= 0, `${result.ms} ms`);
    check(`buzz ${index + 1} first flag`, Boolean(result.isFirst) === (index === 0));
  }
  await waitFor(() => latest.round.buzzes.length === 6, 'six measured buzzes');
  check('all six buzzes are ranked', latest.round.buzzes.length === 6);
  check('winner is the first buzzer', latest.round.winnerName === 'Anna Test', latest.round.winnerName);
  check(
    'round buzz times are ordered',
    latest.round.buzzes.every((buzz, index) => index === 0 || buzz.ms >= latest.round.buzzes[index - 1].ms),
  );

  const mark1 = await emit(teacher, 'teacher:mark', { code, correct: true });
  must(mark1.ok, `Mark failed: ${mark1.error}`);
  await waitFor(() => latest.round.state === 'scored', 'correct answer stored');
  const annaAfterCorrect = latest.students.find((student) => student.name === 'Anna Test');
  check('correct answer adds 50 points', annaAfterCorrect.score === 150, `${annaAfterCorrect.score}`);
  check('speed points were added before the answer', annaAfterCorrect.score === 150);

  // Second round: different fastest buzzer.
  const next = await emit(teacher, 'teacher:next', { code });
  must(next.ok, `Next failed: ${next.error}`);
  await waitFor(() => latest.round.state === 'idle', 'next question state');
  const publish2 = await emit(teacher, 'teacher:publish', {
    code,
    question: 'Wie heißt die Hauptstadt von Frankreich?',
  });
  must(publish2.ok, `Publish 2 failed: ${publish2.error}`);
  await waitFor(() => latest.round.state === 'locked', 'second question locked');
  const arm2 = await emit(teacher, 'teacher:arm', { code });
  must(arm2.ok, `Arm 2 failed: ${arm2.error}`);
  const round2 = await waitFor(() => (latest.round.state === 'armed' ? latest.round : null), 'second arm');

  await sleep(80);
  const benBuzz = await emit(students[1].socket, 'student:buzz', { code, roundId: round2.id });
  await sleep(80);
  const annaBuzz2 = await emit(students[0].socket, 'student:buzz', { code, roundId: round2.id });
  check('second round has a new winner', benBuzz.ok && benBuzz.isFirst, benBuzz.error ?? '');
  check('second fastest gets 80 points', annaBuzz2.ok && annaBuzz2.points === 80, `${annaBuzz2.points}`);
  await waitFor(() => latest.round.buzzes.length === 2, 'second race buzzes');
  const mark2 = await emit(teacher, 'teacher:mark', { code, correct: true });
  must(mark2.ok, `Mark 2 failed: ${mark2.error}`);
  await waitFor(() => latest.round.state === 'scored', 'second correct answer stored');

  const end = await emit(teacher, 'teacher:end', { code });
  must(end.ok, `End failed: ${end.error}`);
  await waitFor(() => latest.status === 'ended' && latest.results, 'results broadcast');
  const resultRoom = latest;
  const results = resultRoom.results;
  check('result page has all six players', results.rows.length === 6);
  check('two questions were counted', results.questionsShown === 2);

  const row = (name) => results.rows.find((entry) => entry.name === name);
  check('Anna has 230 points', row('Anna Test')?.score === 230, `${row('Anna Test')?.score}`);
  check('Ben has 230 points', row('Ben Test')?.score === 230, `${row('Ben Test')?.score}`);
  check('Anna has one correct answer', row('Anna Test')?.correctAnswers === 1);
  check('Ben has one correct answer', row('Ben Test')?.correctAnswers === 1);
  const annaRow = row('Anna Test');
  const benRow = row('Ben Test');
  const carlaRow = row('Carla Test');
  const rankOneIds = results.fastest.filter((entry) => entry.rank === 1).map((entry) => entry.studentId);
  const rankTwoIds = results.fastest.filter((entry) => entry.rank === 2).map((entry) => entry.studentId);
  const annaCoins = annaRow?.coinsEarned;
  const benCoins = benRow?.coinsEarned;
  const liveAnna = await waitFor(
    () => liveProfiles.find((profile) => profile.coins === annaCoins) ?? null,
    'live profile coin update',
  );
  check('live profile update carries the new coin balance', liveAnna.coins === annaCoins, `${liveAnna.coins}`);
  check('Carla earned 20 participation coins', carlaRow?.coinsEarned === 20, `${carlaRow?.coinsEarned}`);
  check('coin breakdown marks participation', carlaRow?.coinParts.participation === 20);
  check('first correct bonus is stored for Anna', annaRow?.coinParts.firstCorrect === 30);
  check('fastest list entries have explicit ranks', results.fastest.every((entry) => Number.isInteger(entry.rank) && entry.rank >= 1));
  check('fastest coin goes to rank one only', results.rows.every((entry) => entry.coinParts.fastest === (rankOneIds.includes(entry.studentId) ? 20 : 0)));
  check('second coin goes to rank two only', results.rows.every((entry) => entry.coinParts.second === (rankTwoIds.includes(entry.studentId) ? 10 : 0)));
  check('fastest bonus is once per game', results.rows.reduce((sum, entry) => sum + entry.coinParts.fastest, 0) === 20);
  check('second bonus is once per game', results.rows.reduce((sum, entry) => sum + entry.coinParts.second, 0) === 10);
  check('coin totals use all four parts', results.rows.every((entry) => entry.coinsEarned === entry.coinParts.participation + entry.coinParts.firstCorrect + entry.coinParts.fastest + entry.coinParts.second));
  check('coin totals stay within the 80-coin example', results.rows.every((entry) => entry.coinsEarned <= 80));
  check(
    'Anna has the expected coin total',
    annaCoins === 20 + 30 + (rankOneIds.includes(annaRow.studentId) ? 20 : 0) + (rankTwoIds.includes(annaRow.studentId) ? 10 : 0),
    `${annaCoins}`,
  );
  check(
    'Ben has the expected coin total',
    benCoins === 20 + (rankOneIds.includes(benRow.studentId) ? 20 : 0) + (rankTwoIds.includes(benRow.studentId) ? 10 : 0),
    `${benCoins}`,
  );
  check('speed times are in the top five list', results.fastest.length >= 5 && results.fastest.length <= 6, `${results.fastest.length}`);
  check(
    'top five times are sorted',
    results.fastest.every((entry, index) => index === 0 || entry.bestMs >= results.fastest[index - 1].bestMs),
  );
  check('every top time is real', results.fastest.every((entry) => Number.isFinite(entry.bestMs) && entry.bestMs >= 0));

  const ready = await emit(students[0].socket, 'student:ready', { code });
  check('student can mark ready for the next round', ready.ok, ready.error ?? '');
  await waitFor(() => latest.students.some((student) => student.name === 'Anna Test' && student.ready), 'ready flag broadcast');

  // A reload after the end must still show the saved results and allow ready.
  const reconnect = await connect();
  const rejoin = await emit(reconnect, 'student:join', { code, playerToken: anna.token });
  check(
    'existing student can reopen the ended results',
    rejoin.ok && rejoin.room?.status === 'ended' && rejoin.room.results?.rows.length === 6,
    rejoin.error ?? '',
  );
  const readyAfterRejoin = await emit(reconnect, 'student:ready', { code });
  check('rejoined student can mark ready', readyAfterRejoin.ok, readyAfterRejoin.error ?? '');
  const newcomer = await createPlayer('Neuling Test');
  const newcomerSocket = await connect();
  const newcomerJoin = await emit(newcomerSocket, 'student:join', { code, playerToken: newcomer.token });
  check('new student cannot join an ended room', newcomerJoin.ok === false, newcomerJoin.error ?? '');
  await waitFor(() => latest.students.find((student) => student.name === 'Anna Test')?.ready === true, 'rejoined ready flag broadcast');

  // Persistence to the player profiles.
  const annaMe = await me(anna);
  check('profile keeps earned coins', annaMe.player?.coins === annaCoins, `${annaMe.player?.coins}`);
  check('profile keeps total points', annaMe.player?.totalPoints === 230, `${annaMe.player?.totalPoints}`);
  check('profile counts games', annaMe.player?.gamesPlayed === 1);
  check('profile counts buzzer round wins', annaMe.player?.roundsWon === 1);
  check('profile counts correct answers', annaMe.player?.correctAnswers === 1);
  check('profile counts buzzes', annaMe.player?.buzzCount === 2, `${annaMe.player?.buzzCount}`);
  check('profile stores average speed', Number.isFinite(annaMe.player?.avgMs));
  check('profile stores best speed', Number.isFinite(annaMe.player?.bestMs));
  check('profile keeps lifetime coin total', annaMe.player?.coinsEarned === annaCoins);

  const benMe = await me(players[1]);
  check('other players keep their own coins', benMe.player?.coins === benCoins, `${benMe.player?.coins}`);
  check('other players keep their own points', benMe.player?.totalPoints === 230);

  // Shop: purchase, ownership, equip, rejections.
  const fox = shop.items.find((item) => item.id === 'avatar-fox');
  must(fox, 'avatar-fox exists');
  const buyFox = await http('/api/shop/buy', {
    method: 'POST',
    token: anna.token,
    body: { itemId: fox.id },
  });
  check('buying a real item works', buyFox.ok === true, buyFox.error ?? '');
  check('coins are deducted server-side', buyFox.player?.coins === annaCoins - 40, `${buyFox.player?.coins}`);
  check('purchased item is owned', buyFox.player?.owned.includes('avatar-fox'));
  const buyAgain = await http('/api/shop/buy', {
    method: 'POST',
    token: anna.token,
    body: { itemId: fox.id },
  });
  check('buying an owned item is rejected', buyAgain.ok === false);
  const tooExpensive = await http('/api/shop/buy', {
    method: 'POST',
    token: anna.token,
    body: { itemId: 'skin-gold' },
  });
  check('buying without enough coins is rejected', tooExpensive.ok === false, tooExpensive.error ?? '');
  const equipUnowned = await http('/api/shop/equip', {
    method: 'POST',
    token: anna.token,
    body: { itemId: 'skin-gold' },
  });
  check('equipping an unowned item is rejected', equipUnowned.ok === false);
  const equipFox = await http('/api/shop/equip', {
    method: 'POST',
    token: anna.token,
    body: { itemId: fox.id },
  });
  check('owned item can be equipped', equipFox.ok === true, equipFox.error ?? '');
  check('equipped avatar is persisted', equipFox.player?.equipped.avatar === 'avatar-fox');
  check('avatar emoji is resolved from the catalog', equipFox.player?.avatarEmoji === '🦊');
  const annaFinal = await me(anna);
  check('shop state survives a fresh profile request', annaFinal.player?.equipped.avatar === 'avatar-fox' && annaFinal.player?.coins === annaCoins - 40);

  const unknown = await http('/api/shop/buy', {
    method: 'POST',
    token: anna.token,
    body: { itemId: 'does-not-exist' },
  });
  check('unknown shop item is rejected', unknown.status === 404);

  // Teacher restart keeps profiles and resets the room.
  const restart = await emit(teacher, 'teacher:restart', { code });
  check('teacher can start another round', restart.ok, restart.error ?? '');
  await waitFor(() => latest.status === 'lobby', 'room is a lobby again');
  check('room scores reset for a new game', latest.students.every((student) => student.score === 0));
  const restartAgain = await emit(teacher, 'teacher:restart', { code });
  check('restart is rejected outside the results', restartAgain.ok === false);
  const afterRestartProfile = await me(anna);
  check('restart does not erase profile progress', afterRestartProfile.player?.totalPoints === 230 && afterRestartProfile.player?.coins === annaCoins - 40);

  // Kicked player cannot rejoin with the same durable profile.
  const teacher2 = await connect();
  const kickCreated = await emit(teacher2, 'teacher:create', {
    teacherName: 'Frau Test',
    gameName: 'Kick-Test',
    mode: 'instant',
  });
  must(kickCreated.ok, `Kick room failed: ${kickCreated.error}`);
  const kickCode = kickCreated.code;
  let kickRoom = null;
  teacher2.on('room:update', (room) => {
    if (room.code === kickCode) kickRoom = room;
  });
  const kickJoin = await emit(teacher2, 'teacher:join', {
    code: kickCode,
    token: kickCreated.token,
  });
  must(kickJoin.ok, `Kick teacher rejoin failed: ${kickJoin.error}`);
  kickRoom = kickJoin.room;
  const kickedProfile = players[5];
  const fynnSocket = await connect();
  const fynnJoin = await emit(fynnSocket, 'student:join', { code: kickCode, playerToken: kickedProfile.token });
  must(fynnJoin.ok, `Kick test join failed: ${fynnJoin.error}`);
  await waitFor(() => kickRoom.students.length === 1, 'kick test student');
  const kick = await emit(teacher2, 'teacher:kick', {
    code: kickCode,
    studentId: fynnJoin.studentId,
  });
  check('teacher can kick a student', kick.ok, kick.error ?? '');
  await waitFor(() => kickRoom.students.length === 0, 'kicked student removed');
  const fynnRetrySocket = await connect();
  const fynnRetry = await emit(fynnRetrySocket, 'student:join', {
    code: kickCode,
    playerToken: kickedProfile.token,
  });
  check('kicked profile cannot rejoin the room', fynnRetry.ok === false, fynnRetry.error ?? '');
  await emit(teacher2, 'teacher:delete', { code: kickCode });

  // A started game that ends before the first question still pays participation coins.
  console.log('\nShort game without a question …');
  const zoe = await createPlayer('Zoe Test');
  const shortTeacher = await connect();
  const shortCreated = await emit(shortTeacher, 'teacher:create', {
    teacherName: 'Frau Kurz',
    gameName: 'Kurz-Test',
    mode: 'all',
  });
  must(shortCreated.ok, `Short room failed: ${shortCreated.error}`);
  const shortCode = shortCreated.code;
  let shortRoom = null;
  shortTeacher.on('room:update', (room) => {
    if (room.code === shortCode) shortRoom = room;
  });
  const shortTeacherJoin = await emit(shortTeacher, 'teacher:join', {
    code: shortCode,
    token: shortCreated.token,
  });
  must(shortTeacherJoin.ok, `Short teacher rejoin failed: ${shortTeacherJoin.error}`);
  shortRoom = shortTeacherJoin.room;
  const zoeSocket = await connect();
  const zoeJoin = await emit(zoeSocket, 'student:join', {
    code: shortCode,
    playerToken: zoe.token,
  });
  must(zoeJoin.ok, `Short join failed: ${zoeJoin.error}`);
  await waitFor(() => shortRoom.students.length === 1, 'short game student');
  const shortStart = await emit(shortTeacher, 'teacher:start', { code: shortCode });
  must(shortStart.ok, `Short start failed: ${shortStart.error}`);
  await waitFor(() => shortRoom.status === 'playing', 'short game starts');
  const shortEnd = await emit(shortTeacher, 'teacher:end', { code: shortCode });
  check('game can end before the first question', shortEnd.ok, shortEnd.error ?? '');
  await waitFor(() => shortRoom.status === 'ended' && shortRoom.results, 'short results broadcast');
  const zoeRow = shortRoom.results.rows.find((row) => row.name === 'Zoe Test');
  check('participation coins are paid without a question', zoeRow?.coinsEarned === 20, `${zoeRow?.coinsEarned}`);
  check('short game records zero questions', shortRoom.results.questionsShown === 0);
  const zoeMe = await me(zoe);
  check('short game coins are stored on the profile', zoeMe.player?.coins === 20, `${zoeMe.player?.coins}`);
  check('short game counts as a played game', zoeMe.player?.gamesPlayed === 1);
  await emit(shortTeacher, 'teacher:delete', { code: shortCode });

  await emit(teacher, 'teacher:delete', { code });
} catch (error) {
  console.error('SMOKE_ERROR', error);
  failures.push(error.message || 'unexpected error');
}

for (const socket of sockets) socket.disconnect();

if (failures.length > 0) {
  console.log(`\nSMOKE RESULT: FAIL (${failures.length})`);
  failures.forEach((failure) => console.log(` - ${failure}`));
  process.exit(1);
}

console.log('\nSMOKE RESULT: OK');
