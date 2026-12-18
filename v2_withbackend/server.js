import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { MongoClient, ObjectId } from 'mongodb';
import crypto from 'crypto';
import { promisify } from 'util';
import appData from './data/app-data.json' with { type: 'json' };

// Paths are built from this file's own folder, so they hold wherever the app is run or bundled from
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
const DB_NAME = process.env.DB_NAME || 'taskmaster';

let db;

// One MongoDB connection per server instance, reused by every request. A failed attempt is
// forgotten, so the next request tries again instead of the instance staying broken.
let dbPromise = null;
function getDb() {
  if (!dbPromise) {
    const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    dbPromise = client.connect().then(async () => {
      const database = client.db(DB_NAME);
      // Expired sessions delete themselves: MongoDB removes a session once its expiresAt (a Date) passes.
      // Created once per connection; if it fails, sessions are still rejected after expiry, just not deleted.
      try {
        await database.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      } catch (err) {
        console.error('Could not create the sessions TTL index:', err.message);
      }
      return database;
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}
async function withDb(req, res, next) {
  try {
    db = await getDb();
    next();
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
    res.status(503).json({ error: 'Database unavailable' });
  }
}

app.use(express.json({ limit: '100kb' }));

// public/ holds the only files anyone can download: the stylesheet, the scripts, and the login and
// sign-up pages. Vercel serves public/ itself; this line serves it when running locally.
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// Async scrypt, so hashing a password doesn't block other requests on the same instance
const scrypt = promisify(crypto.scrypt);
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, 64)).toString('hex');
  return `${salt}:${hash}`;
}
async function verifyPassword(password, stored) {
  const [salt, hash] = (stored || '').split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const calc = await scrypt(password, salt, 64);
  return expected.length === calc.length && crypto.timingSafeEqual(expected, calc);
}
async function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  // A Date, not a number: MongoDB's TTL index only expires documents whose field is a Date
  const expiresAt = new Date(now + 1000 * 60 * 60 * 24 * 7);
  await db.collection('sessions').insertOne({ token, userId, createdAt: now, expiresAt });
  return token;
}
async function getSession(token) {
  if (!token) return null;
  const s = await db.collection('sessions').findOne({ token });
  // Older sessions stored expiresAt as a number; new Date() reads both forms
  if (!s || (s.expiresAt && new Date(s.expiresAt).getTime() < Date.now())) return null;
  return s;
}
async function authRequired(req, res, next) {
  try {
    const h = req.headers['authorization'] || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    const session = await getSession(token);
    if (!session) return res.status(401).json({ error: 'Unauthorized' });
    req.userId = session.userId;
    next();
  } catch (e) {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

// Input checks. Errors name the field that's wrong but never repeat what was sent.
const PRIORITIES = ['High', 'Medium', 'Low'];
const STATUSES = ['backlog', 'in-progress', 'review', 'done'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isText = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
const normalEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
function validDeadline(v) {
  if (typeof v !== 'string' || v.length > 40) return false;
  return !Number.isNaN(Date.parse(v.replace(' ', 'T')));
}
// Checks the task fields present in body; with creating, title is required. Returns an error or null.
function taskError(body, creating) {
  if (creating || body.title !== undefined) {
    if (!isText(body.title, 1, 200)) return 'Title must be 1 to 200 characters';
  }
  if (body.priority !== undefined && !PRIORITIES.includes(body.priority)) return 'Priority must be High, Medium or Low';
  if (body.status !== undefined && !STATUSES.includes(body.status)) return 'Status must be backlog, in-progress, review or done';
  if (body.assignee !== undefined && !(typeof body.assignee === 'string' && body.assignee.length <= 80)) return 'Assignee must be at most 80 characters';
  if (body.starred !== undefined && typeof body.starred !== 'boolean') return 'Starred must be true or false';
  if (body.deadline !== undefined && body.deadline !== null && body.deadline !== '' && !validDeadline(body.deadline)) return 'Deadline must be a date';
  return null;
}

// A task id must be a 24-character hex ObjectId; anything else is a bad request, not a server error
const validId = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use(withDb);

app.get('/api/app-data', authRequired, (req, res) => {
  res.json(appData);
});

app.post('/api/auth/signup', async (req, res) => {
  try {
    const { name: rawName, email: rawEmail, password } = req.body || {};
    if (!isText(rawName, 1, 80)) return res.status(400).json({ error: 'Name must be 1 to 80 characters' });
    const name = rawName.trim();
    const email = normalEmail(rawEmail);
    if (!EMAIL.test(email) || email.length > 254) return res.status(400).json({ error: 'Enter a valid email address' });
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Password must be 8 to 128 characters' });
    const existing = await db.collection('users').findOne({ email });
    if (existing) return res.status(409).json({ error: 'Email already registered' });
    const passwordHash = await hashPassword(password);
    const result = await db.collection('users').insertOne({ name, email, passwordHash, createdAt: Date.now() });
    const token = await createSession(result.insertedId);
    res.status(201).json({ token, user: { id: result.insertedId, name, email } });
  } catch (e) {
    res.status(500).json({ error: 'Signup failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email: rawEmail, password } = req.body || {};
    const email = normalEmail(rawEmail);
    if (!email || typeof password !== 'string' || !password || password.length > 128) return res.status(400).json({ error: 'Missing fields' });
    const user = await db.collection('users').findOne({ email });
    if (!user || !(await verifyPassword(password, user.passwordHash))) return res.status(401).json({ error: 'Invalid credentials' });
    const token = await createSession(user._id);
    res.json({ token, user: { id: user._id, name: user.name, email: user.email } });
  } catch (e) {
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/auth/me', authRequired, async (req, res) => {
  const user = await db.collection('users').findOne({ _id: new ObjectId(req.userId) }, { projection: { name: 1, email: 1 } });
  if (!user) return res.status(404).json({ error: 'Not found' });
  res.json({ id: user._id, name: user.name, email: user.email });
});

app.post('/api/auth/logout', authRequired, async (req, res) => {
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  await db.collection('sessions').deleteOne({ token });
  res.json({ ok: true });
});
// Deletes the signed-in user's tasks, sessions and account, then clears the session cookie
app.delete('/api/auth/account', authRequired, async (req, res) => {
  try {
    const userId = new ObjectId(req.userId);
    await db.collection('tasks').deleteMany({ userId });
    await db.collection('sessions').deleteMany({ userId });
    await db.collection('users').deleteOne({ _id: userId });
    const https = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', `token=; Path=/; Max-Age=0; SameSite=Lax${https ? '; Secure' : ''}`);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Account deletion failed' });
  }
});
app.get('/api/tasks', authRequired, async (req, res) => {
  try {
    const tasks = await db.collection('tasks').find({ userId: new ObjectId(req.userId) }).sort({ _id: -1 }).toArray();
    res.json(tasks);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

app.post('/api/tasks', authRequired, async (req, res) => {
  try {
    const body = req.body || {};
    const invalid = taskError(body, true);
    if (invalid) return res.status(400).json({ error: invalid });
    const { priority = 'Medium', status = 'backlog', assignee = '', starred = false, deadline } = body;
    const title = body.title.trim();
    const now = new Date();
    const doc = {
      title,
      priority,
      status,
      assignee,
      starred: Boolean(starred),
      createdAt: Date.now(),
      assignedAt: now.toISOString(),
      assignedAtIST: now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true }),
      userId: new ObjectId(req.userId)
    };
    if (deadline) {
      // Accept both "YYYY-MM-DDTHH:MM" from datetime-local and ISO strings
      try {
        doc.deadline = new Date(String(deadline).replace(' ', 'T')).toISOString();
      } catch (_) { doc.deadline = null; }
    } else {
      doc.deadline = null;
    }
    const result = await db.collection('tasks').insertOne(doc);
    res.status(201).json({ _id: result.insertedId, ...doc });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create task' });
  }
});

app.patch('/api/tasks/:id', authRequired, async (req, res) => {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ error: 'Invalid task id' });
    const body = req.body || {};
    const invalid = taskError(body, false);
    if (invalid) return res.status(400).json({ error: invalid });
    const update = {};
    ['title','priority','status','assignee','starred','deadline'].forEach(k => {
      if (body[k] !== undefined) update[k] = body[k];
    });
    if (typeof update.title === 'string') update.title = update.title.trim();
    if (update.deadline) {
      try {
        let dstr = String(update.deadline).replace(' ', 'T');
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(dstr)) dstr += ':00';
        update.deadline = new Date(dstr).toISOString();
      } catch (_) { delete update.deadline; }
    }
    // If moving to done, stamp completedAt
    if (update.status === 'done') {
      const now = new Date();
      update.completedAt = now.toISOString();
      update.completedAtIST = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true });
    }
    // MongoDB driver 6 returns the updated document itself (or null), not { value }
    const updated = await db.collection('tasks').findOneAndUpdate(
      { _id: new ObjectId(id), userId: new ObjectId(req.userId) },
      { $set: update },
      { returnDocument: 'after' }
    );
    if (!updated) return res.status(404).json({ error: 'Not found' });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task' });
  }
});

app.delete('/api/tasks/:id', authRequired, async (req, res) => {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ error: 'Invalid task id' });
    const result = await db.collection('tasks').deleteOne({ _id: new ObjectId(id), userId: new ObjectId(req.userId) });
    if (!result.deletedCount) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

async function sessionFromRequest(req) {
  const h = req.headers['authorization'] || '';
  const tokenHeader = h.startsWith('Bearer ') ? h.slice(7) : '';
  const cookie = req.headers['cookie'] || '';
  const tokenCookie = (cookie.match(/(?:^|;\s*)token=([^;]+)/) || [])[1];
  return getSession(tokenHeader || tokenCookie || '');
}

// The signed-in pages live in views/, outside public/, so they're only ever sent after the session
// check. Each path is written out in full, relative to this file, so Vercel's file tracing finds
// and bundles them (paths built from process.cwd() were missed when tracing from the repo root).
const pages = {
  '/': path.join(__dirname, 'views', 'index.html'),
  '/index.html': path.join(__dirname, 'views', 'index.html'),
  '/tasks.html': path.join(__dirname, 'views', 'tasks.html'),
  '/inbox.html': path.join(__dirname, 'views', 'inbox.html'),
  '/analytics.html': path.join(__dirname, 'views', 'analytics.html'),
};
for (const [route, file] of Object.entries(pages)) {
  app.get(route, async (req, res) => {
    const s = await sessionFromRequest(req);
    if (!s) return res.redirect('/login.html');
    res.sendFile(file);
  });
}

// Request-body errors (over 100kb, or not valid JSON) come back as a JSON 400
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(400).json({ error: 'Request body too large' });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

// Vercel imports the app; `npm start` runs this file directly and listens on PORT.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}/`);
  });
}

export default app;
