'use strict';
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const session = require('express-session');
const connectSqlite3 = require('connect-sqlite3');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, 'study-with-friends.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    username TEXT COLLATE NOCASE,
    email TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    school TEXT DEFAULT 'Study With Friends',
    bio TEXT DEFAULT '',
    avatar_hue INTEGER DEFAULT 160,
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS workspace (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS direct_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at TEXT
  );
  CREATE INDEX IF NOT EXISTS direct_messages_pair ON direct_messages(sender_id, recipient_id, id);
  CREATE INDEX IF NOT EXISTS direct_messages_reverse_pair ON direct_messages(recipient_id, sender_id, id);
`);

const userColumns = new Set(db.pragma('table_info(users)').map(column => column.name));
if (!userColumns.has('username')) db.exec('ALTER TABLE users ADD COLUMN username TEXT COLLATE NOCASE');
if (!userColumns.has('last_login_at')) db.exec('ALTER TABLE users ADD COLUMN last_login_at TEXT');
const legacyUsers = db.prepare("SELECT id,email FROM users WHERE username IS NULL OR username = ''").all();
const findUsername = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE');
const setUsername = db.prepare('UPDATE users SET username = ? WHERE id = ?');
for (const user of legacyUsers) {
  const stem = String(user.email.split('@')[0]).toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 20) || 'user';
  let username = stem, suffix = 2;
  while (findUsername.get(username)) {
    const tail = `_${suffix++}`;
    username = `${stem.slice(0, 24 - tail.length)}${tail}`;
  }
  setUsername.run(username, user.id);
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique ON users(username COLLATE NOCASE)');

const adminEmail = String(process.env.ADMIN_EMAIL || 'zohaib@edu.com').trim().toLowerCase();
const adminPassword = String(process.env.ADMIN_PASSWORD || 'zohaib@00');
const adminUsername = adminEmail.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24) || 'admin';
const adminExists = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
if (!adminExists) {
  const hash = bcrypt.hashSync(adminPassword, 12);
  db.prepare(`INSERT INTO users(public_id,name,username,email,password_hash,role,school,bio,avatar_hue)
    VALUES(?,?,?,?,?,?,?,?,?)`).run('admin', 'Muhammad Zohaib', adminUsername, adminEmail, hash, 'admin', 'Study With Friends · Admin', 'Founder and administrator of Study With Friends.', 160);
}

const SQLiteStore = connectSqlite3(session);
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: DATA_DIR, concurrentDB: true }),
  secret: process.env.SESSION_SECRET || 'development-only-change-this-session-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use('/api/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false }));

const publicUser = row => ({ id: row.public_id, name: row.name, username: row.username, email: row.email, role: row.role, school: row.school || 'Study With Friends', bio: row.bio || '', h: row.avatar_hue || 160 });
const getUser = req => req.session.userId ? db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId) : null;
function requireAuth(req, res, next) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ error: 'Please sign in again.' });
  req.user = user;
  next();
}
function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
  next();
}

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'Study With Friends', database: 'connected' }));
app.post('/api/login', async (req, res) => {
  const identifier = String(req.body.email || req.body.username || '').trim();
  const password = String(req.body.password || '');
  if (!identifier || !password) return res.status(400).json({ error: 'Enter your username or email and password.' });
  const row = db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE OR username = ? COLLATE NOCASE').get(identifier, identifier);
  if (!row || !(await bcrypt.compare(password, row.password_hash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
  db.prepare('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?').run(row.id);
  req.session.userId = row.id;
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(row.id)) });
});
app.get('/api/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));
app.post('/api/logout', (req, res) => req.session.destroy(err => {
  if (err) return res.status(500).json({ error: 'Could not sign out.' });
  res.clearCookie('connect.sid');
  res.json({ ok: true });
}));

app.get('/api/members', requireAuth, requireAdmin, (req, res) => {
  const members = db.prepare("SELECT public_id AS id,name,username,email,role,school,bio,avatar_hue AS h,created_at AS createdAt,last_login_at AS lastLoginAt FROM users WHERE role='member' ORDER BY id ASC").all();
  res.json({ members, count: members.length, limit: 10 });
});
app.get('/api/people', requireAuth, (req, res) => {
  const people = db.prepare(`SELECT public_id AS id,name,username,role,school,bio,avatar_hue AS h
    FROM users WHERE id != ? ORDER BY name COLLATE NOCASE`).all(req.user.id);
  res.json({ people });
});
app.get('/api/admin/overview', requireAuth, requireAdmin, (req, res) => {
  const workspace = db.prepare('SELECT state_json FROM workspace WHERE id = 1').get();
  const state = workspace ? JSON.parse(workspace.state_json) : {};
  const groups = Array.isArray(state.groups) ? state.groups : [];
  const accounts = db.prepare(`SELECT u.public_id AS id,u.name,u.username,u.email,u.role,u.school,u.bio,
    u.avatar_hue AS h,u.created_at AS createdAt,u.last_login_at AS lastLoginAt,
    (SELECT COUNT(*) FROM direct_messages WHERE sender_id=u.id) AS messagesSent,
    (SELECT COUNT(*) FROM direct_messages WHERE recipient_id=u.id) AS messagesReceived
    FROM users u ORDER BY CASE u.role WHEN 'admin' THEN 0 ELSE 1 END,u.name COLLATE NOCASE`).all()
    .map(account => ({
      ...account,
      groupCount: groups.filter(group => (group.members || []).includes(account.id) ||
        (account.role === 'admin' && (group.members || []).includes('me'))).length
    }));
  res.json({
    stats: {
      users: accounts.length,
      members: accounts.filter(account => account.role === 'member').length,
      groups: groups.length,
      directMessages: db.prepare('SELECT COUNT(*) AS count FROM direct_messages').get().count
    },
    accounts
  });
});
app.post('/api/members', requireAuth, requireAdmin, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const username = String(req.body.username || '').trim().toLowerCase();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (name.length < 2) return res.status(400).json({ error: 'Enter the friend’s full name.' });
  if (!/^[a-z0-9._-]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username must be 3–24 letters, numbers, dots, underscores or hyphens.' });
  if (!/^[^\s@]+@gmail\.com$/i.test(email)) return res.status(400).json({ error: 'Please use a valid Gmail address ending in @gmail.com.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must contain at least 8 characters.' });
  if (db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='member'").get().n >= 10) return res.status(400).json({ error: 'You have reached the maximum of 10 friend accounts.' });
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'This email already has an account.' });
  if (findUsername.get(username)) return res.status(409).json({ error: 'That username is already in use.' });
  const hue = [200,280,30,100,340,160,220,15,260,60][db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='member'").get().n];
  const publicId = 'member_' + require('crypto').randomBytes(8).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  const info = db.prepare(`INSERT INTO users(public_id,name,username,email,password_hash,role,school,bio,avatar_hue)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(publicId, name, username, email, hash, 'member', 'Study With Friends', 'Study together with friends.', hue);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ member: publicUser(user), count: db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='member'").get().n });
});
app.patch('/api/members/:publicId', requireAuth, requireAdmin, async (req, res) => {
  const member = db.prepare("SELECT * FROM users WHERE public_id = ? AND role = 'member'").get(req.params.publicId);
  if (!member) return res.status(404).json({ error: 'Member account not found.' });
  const name = String(req.body.name ?? member.name).trim();
  const username = String(req.body.username ?? member.username).trim().toLowerCase();
  const email = String(req.body.email ?? member.email).trim().toLowerCase();
  const school = String(req.body.school ?? member.school ?? '').trim().slice(0, 120);
  const bio = String(req.body.bio ?? member.bio ?? '').trim().slice(0, 500);
  const password = String(req.body.password || '');
  if (name.length < 2) return res.status(400).json({ error: 'Name must contain at least 2 characters.' });
  if (!/^[a-z0-9._-]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username must be 3–24 letters, numbers, dots, underscores or hyphens.' });
  if (!/^[^\s@]+@gmail\.com$/i.test(email)) return res.status(400).json({ error: 'Please use a valid Gmail address ending in @gmail.com.' });
  if (password && password.length < 8) return res.status(400).json({ error: 'Password must contain at least 8 characters.' });
  const conflicting = db.prepare('SELECT id FROM users WHERE (email = ? COLLATE NOCASE OR username = ? COLLATE NOCASE) AND id != ?').get(email, username, member.id);
  if (conflicting) return res.status(409).json({ error: 'That email or username is already in use.' });
  db.prepare('UPDATE users SET name=?,username=?,email=?,school=?,bio=? WHERE id=?')
    .run(name, username, email, school, bio, member.id);
  if (password) {
    const hash = await bcrypt.hash(password, 12);
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash, member.id);
  }
  res.json({ member: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(member.id)) });
});
app.delete('/api/members/:publicId', requireAuth, requireAdmin, (req, res) => {
  const removeMember = db.transaction(publicId => {
    const member = db.prepare('SELECT id,role FROM users WHERE public_id = ?').get(publicId);
    if (!member) return 'not-found';
    if (member.role !== 'member') return 'not-member';

    db.prepare('DELETE FROM users WHERE id = ?').run(member.id);
    const workspace = db.prepare('SELECT state_json FROM workspace WHERE id = 1').get();
    if (workspace) {
      const state = JSON.parse(workspace.state_json);
      state.friends = (state.friends || []).filter(id => id !== publicId);
      state.requests = (state.requests || []).filter(id => id !== publicId);
      state.suggested = (state.suggested || []).filter(id => id !== publicId);
      state.sentRequests = (state.sentRequests || []).filter(id => id !== publicId);
      state.groups = (state.groups || []).map(group => {
        const updated = {
          ...group,
          members: (group.members || []).filter(id => id !== publicId)
        };
        if (group.last?.who === publicId) delete updated.last;
        return updated;
      });
      state.sessions = (state.sessions || []).map(session => ({
        ...session,
        going: (session.going || []).filter(id => id !== publicId)
      }));
      if (state.socials?.friends) delete state.socials.friends[publicId];
      for (const room of Object.values(state.rooms || {})) {
        room.messages = (room.messages || []).filter(message => message.who !== publicId);
      }
      state.notifs = (state.notifs || []).filter(notification => notification.who !== publicId);
      db.prepare('UPDATE workspace SET state_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1')
        .run(JSON.stringify(state));
    }
    return 'deleted';
  });

  const result = removeMember(req.params.publicId);
  if (result === 'not-found') return res.status(404).json({ error: 'Member account not found.' });
  if (result === 'not-member') return res.status(400).json({ error: 'The administrator account cannot be deleted here.' });
  res.json({ ok: true });
});
app.delete('/api/groups/:groupId', requireAuth, requireAdmin, (req, res) => {
  const removeGroup = db.transaction((groupId, initialState) => {
    const workspace = db.prepare('SELECT state_json FROM workspace WHERE id = 1').get();
    const state = workspace ? JSON.parse(workspace.state_json) : initialState;
    if (!state || typeof state !== 'object' || !Array.isArray(state.groups)) return 'invalid-state';
    delete state.user;
    if (!(state.groups || []).some(group => group.id === groupId)) return false;

    state.groups = state.groups.filter(group => group.id !== groupId);
    state.joined = (state.joined || []).filter(id => id !== groupId);
    state.requested = (state.requested || []).filter(id => id !== groupId);
    state.reminders = (state.reminders || []).filter(id => id !== groupId);
    state.sessions = (state.sessions || []).filter(session => session.group !== groupId);
    if (state.rooms) delete state.rooms[groupId];
    if (state.socials?.groups) delete state.socials.groups[groupId];
    if (state.timer?.room === groupId) {
      state.timer.running = false;
      state.timer.room = null;
    }

    const json = JSON.stringify(state);
    if (json.length > 1_500_000) return 'too-large';
    if (workspace) {
      db.prepare('UPDATE workspace SET state_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1').run(json);
    } else {
      db.prepare('INSERT INTO workspace(id,state_json,updated_at) VALUES(1,?,CURRENT_TIMESTAMP)').run(json);
    }
    return 'deleted';
  });

  const result = removeGroup(req.params.groupId, req.body?.state);
  if (result === 'invalid-state') return res.status(400).json({ error: 'Invalid workspace data.' });
  if (result === 'too-large') return res.status(413).json({ error: 'Workspace data is too large.' });
  if (result === false) return res.status(404).json({ error: 'Study group not found.' });
  res.json({ ok: true });
});

app.get('/api/messages/:peerId', requireAuth, (req, res) => {
  const peer = db.prepare('SELECT id,public_id,name,username FROM users WHERE public_id = ?').get(req.params.peerId);
  if (!peer || peer.id === req.user.id) return res.status(404).json({ error: 'Conversation not found.' });
  db.prepare(`UPDATE direct_messages SET read_at = CURRENT_TIMESTAMP
    WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL`).run(peer.id, req.user.id);
  const messages = db.prepare(`SELECT m.id,m.body,m.created_at AS createdAt,
      sender.public_id AS senderId,recipient.public_id AS recipientId
    FROM direct_messages m
    JOIN users sender ON sender.id = m.sender_id
    JOIN users recipient ON recipient.id = m.recipient_id
    WHERE (m.sender_id = ? AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = ?)
    ORDER BY m.id DESC LIMIT 200`).all(req.user.id, peer.id, peer.id, req.user.id).reverse();
  res.json({ peer: { id: peer.public_id, name: peer.name, username: peer.username }, messages });
});
const directMessageLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });
app.post('/api/messages/:peerId', requireAuth, directMessageLimiter, (req, res) => {
  const peer = db.prepare('SELECT id FROM users WHERE public_id = ?').get(req.params.peerId);
  if (!peer || peer.id === req.user.id) return res.status(404).json({ error: 'Conversation not found.' });
  const body = String(req.body.body || '').trim();
  if (!body) return res.status(400).json({ error: 'Message cannot be empty.' });
  if (body.length > 2000) return res.status(400).json({ error: 'Message must be 2,000 characters or fewer.' });
  const result = db.prepare('INSERT INTO direct_messages(sender_id,recipient_id,body) VALUES(?,?,?)')
    .run(req.user.id, peer.id, body);
  const message = db.prepare(`SELECT id,body,created_at AS createdAt,
      (SELECT public_id FROM users WHERE id=sender_id) AS senderId,
      (SELECT public_id FROM users WHERE id=recipient_id) AS recipientId
    FROM direct_messages WHERE id=?`).get(result.lastInsertRowid);
  res.status(201).json({ message });
});

app.get('/api/workspace', requireAuth, (req, res) => {
  const row = db.prepare('SELECT state_json,updated_at FROM workspace WHERE id=1').get();
  res.json({ state: row ? JSON.parse(row.state_json) : null, updatedAt: row?.updated_at || null });
});
app.put('/api/workspace', requireAuth, (req, res) => {
  if (!req.body || typeof req.body.state !== 'object' || Array.isArray(req.body.state)) return res.status(400).json({ error: 'Invalid workspace data.' });
  const state = { ...req.body.state };
  delete state.user;
  const json = JSON.stringify(state);
  if (json.length > 1_500_000) return res.status(413).json({ error: 'Workspace data is too large.' });
  db.prepare(`INSERT INTO workspace(id,state_json,updated_at) VALUES(1,?,CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET state_json=excluded.state_json,updated_at=CURRENT_TIMESTAMP`).run(json);
  res.json({ ok: true });
});
app.patch('/api/profile', requireAuth, (req, res) => {
  const name = String(req.body.name ?? req.user.name).trim();
  const username = String(req.body.username ?? req.user.username).trim().toLowerCase();
  const school = String(req.body.school ?? req.user.school ?? '').trim().slice(0,120);
  const bio = String(req.body.bio ?? req.user.bio ?? '').trim().slice(0,500);
  const hue = Number.isFinite(Number(req.body.h)) ? Math.max(0, Math.min(360, Number(req.body.h))) : req.user.avatar_hue;
  if (name.length < 2) return res.status(400).json({ error: 'Name must contain at least 2 characters.' });
  if (!/^[a-z0-9._-]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username must be 3–24 letters, numbers, dots, underscores or hyphens.' });
  const conflicting = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE AND id != ?').get(username, req.user.id);
  if (conflicting) return res.status(409).json({ error: 'That username is already in use.' });
  db.prepare('UPDATE users SET name=?,username=?,school=?,bio=?,avatar_hue=? WHERE id=?').run(name, username, school, bio, hue, req.user.id);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)) });
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error. Check the terminal for details.' });
});
app.listen(PORT, () => console.log(`\nStudy With Friends is running at http://localhost:${PORT}\nDatabase: ${path.join(DATA_DIR, 'study-with-friends.sqlite')}\nAdmin: ${adminEmail}\n`));
