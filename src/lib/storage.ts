export interface TeacherSession {
  code: string;
  token: string;
  presenterKey?: string;
}

export interface StudentSession {
  code: string;
  token: string;
  studentId: string;
  name: string;
}

const NAME_KEY = 'schulbuzzer.name';
const LAST_NAME_KEY = 'schulbuzzer.lastPlayerName';
const LAST_GAME_NAME_KEY = 'schulbuzzer.lastGameName';
const PLAYER_TOKEN_KEY = 'schulbuzzer.playerToken';
const memoryStore = new Map<string, string>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? memoryStore.get(key) ?? null;
  } catch {
    return memoryStore.get(key) ?? null;
  }
}

function write(key: string, value: string): void {
  memoryStore.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Private mode: keep it in memory for this tab. */
  }
}

function remove(key: string): void {
  memoryStore.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/* The player name is a short display cache. The durable name lives in the profile. */
function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key) ?? memoryStore.get(key) ?? null;
  } catch {
    return memoryStore.get(key) ?? null;
  }
}

function writeSession(key: string, value: string): void {
  memoryStore.set(key, value);
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    /* Private mode: keep it in memory for this tab. */
  }
}

export function loadName(): string {
  try {
    // Remove a name that older versions stored permanently.
    window.localStorage.removeItem(NAME_KEY);
  } catch {
    /* ignore */
  }
  return (readSession(NAME_KEY) ?? loadLastName() ?? '').trim().slice(0, 24);
}

export function saveName(name: string): void {
  writeSession(NAME_KEY, name.trim().slice(0, 24));
}

/* The last profile name is only a convenience prefill. It is not a login. */
export function loadLastName(): string {
  return (read(LAST_NAME_KEY) ?? '').trim().slice(0, 24);
}

export function saveLastName(name: string): void {
  const clean = name.trim().slice(0, 24);
  if (!clean || read(LAST_NAME_KEY) === clean) return;
  write(LAST_NAME_KEY, clean);
}

/* Remember the last game name so a teacher does not type it every lesson. */
export function loadLastGameName(): string {
  return (read(LAST_GAME_NAME_KEY) ?? '').trim().slice(0, 40);
}

export function saveLastGameName(name: string): void {
  write(LAST_GAME_NAME_KEY, name.trim().slice(0, 40));
}

/* A player token is the anonymous key to the durable profile.
   The server stores only a SHA-256 hash of this value. */
export function loadPlayerToken(): string {
  return read(PLAYER_TOKEN_KEY) ?? '';
}

export function savePlayerToken(token: string): void {
  write(PLAYER_TOKEN_KEY, token);
}

export function clearPlayerToken(): void {
  remove(PLAYER_TOKEN_KEY);
}

const teacherKey = (code: string) => `schulbuzzer.teacher.${code.toUpperCase()}`;
const studentKey = (code: string) => `schulbuzzer.student.${code.toUpperCase()}`;

function readJson<T>(key: string): T | null {
  const raw = read(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function loadTeacherSession(code: string): TeacherSession | null {
  return readJson<TeacherSession>(teacherKey(code));
}

export function saveTeacherSession(session: TeacherSession): void {
  write(teacherKey(session.code), JSON.stringify(session));
}

export function clearTeacherSession(code: string): void {
  remove(teacherKey(code));
}

export function loadStudentSession(code: string): StudentSession | null {
  return readJson<StudentSession>(studentKey(code));
}

export function saveStudentSession(session: StudentSession): void {
  write(studentKey(session.code), JSON.stringify(session));
}

export function clearStudentSession(code: string): void {
  remove(studentKey(code));
}
