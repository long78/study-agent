// ============================================================
//  STUDY-AGENT: web site on tap co AI phan tich bai hoc
//  Backend thuan Node.js (khong can npm install):
//    - node:http      : phuc vu API + file tung
//    - node:sqlite    : co so du lieu (study.db)
//    - node:crypto    : hash mat khau (scrypt) + session token
//  Nen AI: neu co ANTHROPIC_API_KEY trong bien moi -> goi Claude
//  (model claude-sonnet-5-5) phan tich bai hoc; khong co thi dung
//  nen "local" (nam tu khoa + duong ke duong roi) de van chay duoc.
//
//  Cach chay:
//    node server.js
//    set ANTHROPIC_API_KEY=sk-ant-... && node server.js   (nén Claude that)
// ============================================================
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'study.db');
const PUB = path.join(__dirname, 'public');
const PUBLIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml',
};

// ---------------- CSDL ----------------
const db = new DatabaseSync(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    pass_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT UNIQUE NOT NULL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    format TEXT NOT NULL DEFAULT 'essay',   -- essay | mcq | practice
    aim_score REAL,                          -- diem muc tieu (AI dung de ve lo trinh)
    exam_date TEXT,                          -- ngay thi (dem nguoc tren man hinh)
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    lesson_id INTEGER NOT NULL,
    engine TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    lesson_id INTEGER,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    rdate TEXT NOT NULL,
    note TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

// ---------------- An toan ----------------
function hashPass(pass, salt) {
  return crypto.scryptSync(pass, salt, 64).toString('hex');
}
function newUser(email, name, pass) {
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO users (name, email, pass_hash, salt) VALUES (?,?,?,?)')
    .run(name, email, hashPass(pass, salt), salt);
  return db.prepare('SELECT id, name, email FROM users WHERE email = ?').get(email);
}
function checkUser(email, pass) {
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!u) return null;
  if (hashPass(pass, u.salt) !== u.pass_hash) return null;
  return { id: u.id, name: u.name, email: u.email };
}
function startSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id) VALUES (?,?)').run(token, user.id);
  return token;
}
function requireAuth(req) {
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ?`).get(token);
  return row || null;
}

// ---------------- AI: phan tich bai hoc ----------------
// Schema ket qua (luon JSON):
// { knowledge:[...], mcqs:[{q, options:[4], answer:0-3}], practice:[...],
//   roadmap:[{phase, title, items:[], est}], tips:[...] }
function localAnalysis(lesson, subject) {
  // Nen local: nam tu khoa chinh + ke duong roi theo ngay thi
  const text = (lesson.content || '').toLowerCase();
  const stop = new Set('là, của, cho, có, không, được, khi, một, với, như, nên, sẽ, để, trong, từ, các, này, vào, nếu, nhưng, mà, thì, vì, đó, ra, và, là, hai, ba, sau, trước, giữa, thể, gọi, biến, số, học, bài, thi, môn, ôn, tập, câu, đề, nội, dung, kiến, thức, lý, thuyết'.split(', '));
  const freq = {};
  for (const w of text.split(/[^a-zà-ỹđA-Z0-9]+/)) {
    if (w.length < 4 || stop.has(w)) continue;
    freq[w] = (freq[w] || 0) + 1;
  }
  const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w, n]) =>
    `Từ khóa chủ đề: “${w}” (xuất hiện ${n} lần) — tập trung nắm vững khái niệm này trước.`);
  const examDate = subject.exam_date ? new Date(subject.exam_date) : null;
  const days = examDate ? Math.max(1, Math.ceil((examDate - Date.now()) / 86400000)) : 30;
  const aim = subject.aim_score || 8;
  const strong = aim >= 9;
  return {
    engine: 'local',
    knowledge: top.length
      ? top
      : ['Nội dung bài chưa đủ dài để nắm từ khóa — hãy thêm nhiều nội dung hơn để AI phân tích sâu.'],
    mcqs: [],
    practice: [
      'Tổng kết lại bài thành 3 mức: định nghĩa — công thức / cách làm — ví dụ thực tế.',
      'Làm 5 câu hỏi tự luận (hoặc lấy từ đề thi) rồi đối chiếu đáp án.',
      'Giảng lại bài cho một người khác — nếu giảng được thì là hiểu thật.',
    ],
    roadmap: [
      { phase: 1, title: 'Đóng nền móng (ngày 1–' + Math.ceil(days * 0.4) + ')',
        items: ['Đọc bài + khoanh các từ khóa', 'Hiểu các khái niệm chính', strong ? 'Làm phần bài tập khó' : 'Làm bài tập cơ bản'],
        est: Math.ceil(days * 0.4) + ' ngày' },
      { phase: 2, title: 'Luyện đề (ngày ' + (Math.ceil(days * 0.4) + 1) + '–' + Math.ceil(days * 0.7) + ')',
        items: ['Làm câu hỏi trên máy', 'Tổng hợp các lỗi sai vào “sổ lỗi”'],
        est: Math.ceil(days * 0.3) + ' ngày' },
      { phase: 3, title: 'Ôn thi (giai đoạn cuối)',
        items: ['Ôn tập toàn bộ bài học', strong ? 'Làm đề thi thử đúng thời gian thi' : 'Làm đề mẫu lấy điểm cơ bản'],
        est: 'đến ngày thi' },
    ],
    tips: ['Chưa kết nối GEMINI_API_KEY: phân tích đang ở mức cơ bản (nắm từ khóa). Thêm API key vào file gemini-key.txt hoặc biến môi trường để AI tạo câu hỏi + lộ trình chi tiết.'],
  };
}

async function buildPrompt(subject, lesson) {
  return `Bạn là gia sư ôn thi. Hãy đọc và phân tích TOÀN BỘ nội dung bài học bên dưới, không bỏ sót phần nào, để học sinh đạt mục tiêu ${subject.aim_score || 8}/10, hình thức thi “${subject.format}”, ngày thi ${subject.exam_date || 'chưa rõ'}.` +
    ` Trả về CHÍNH XÁC một JSON có các trường: ` +
    `(1) chapters: mảng chia ĐỦ nội dung toàn bài thành 3-8 chương/đoạn theo đúng tiêu đề (bài, chương, mục...) hoặc chủ đề trong bài; mỗi chương là {title (tên chương), knowledge (mảng 3-8 chuỗi, kiến thức trọng tâm của RIÊNG chương đó), drills (mảng 2-3 chuỗi, dạng bài tập nên luyện của RIÊNG chương đó, nêu cụ thể kiểu bài như “Tìm GTNN-GTLN của f(x)=…”), quiz (mảng 5-10 câu {q, options (mảng 4 chuỗi), answer (số 0-3 là chỉ số đáp án đúng)}, câu bám sát nội dung chương đó, trộn các độ khó dễ-vừa-khó và không lặp ý)}; ` +
    `(2) knowledge: mảng 5-8 chuỗi, kiến thức quan trọng nhất của cả bài (chọn từ các chương); ` +
    `(3) practice: mảng 3 chuỗi nhiệm vụ thực hành; ` +
    `(4) roadmap: mảng 3-5 bước, mỗi bước {phase (số), title, items (mảng chuỗi), est (ước lượng thời gian)}, có cân nhắc mục tiêu điểm và ngày thi; ` +
    `(5) tips: 2-3 lời khuyên ngắn. KHÔNG kèm văn bản nào ngoài JSON.` +
    `\n\n--- BÀI HỌC: “${lesson.title}” (môn ${subject.name || '?'}) ---\n${lesson.content}`;
}

function geminiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  try { return fs.readFileSync(path.join(__dirname, 'gemini-key.txt'), 'utf8').trim() || null; } catch { return null; }
}
async function analyzeWithGemini(subject, lesson) {
  const key = geminiKey();
  if (!key) return localAnalysis(lesson, subject);
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const prompt = await buildPrompt(subject, lesson);
  const body = JSON.stringify({
      systemInstruction: { parts: [{ text: 'Bạn là máy phân tích bài học. Luôn trả về đúng một JSON hợp lệ, không kèm văn bản khác.' }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
    });
  console.log('[GEMINI-DEBUG] model=' + model + ' promptLen=' + prompt.length);
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body,
  });
  if (!res.ok) throw new Error('Gemini HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200));
  const data = await res.json();
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const raw = parts.map(p => p.text || '').join('').replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  let out;
  try { out = JSON.parse(raw); }
  catch (_) {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('AI trả về không phải JSON: ' + raw.slice(0, 200));
    out = JSON.parse(m[0]);
  }
  out.chapters = (Array.isArray(out.chapters) ? out.chapters : []).map(c => ({
      title: String(c.title || ''),
      knowledge: Array.isArray(c.knowledge) ? c.knowledge : [],
      drills: Array.isArray(c.drills) ? c.drills : [],
      quiz: (Array.isArray(c.quiz) ? c.quiz : []).map(q => ({
        q: String(q.q || ''), options: Array.isArray(q.options) ? q.options : [],
        answer: Number(q.answer) || 0,
      })),
    }));
  // quiz cua tung chuong duoc lam vao mcqs de endpoint /api/quiz va points van chay duoc
  out.mcqs = out.chapters.flatMap(c => c.quiz);
  out.knowledge = Array.isArray(out.knowledge) ? out.knowledge : [];
  out.practice = Array.isArray(out.practice) ? out.practice : [];
  out.roadmap = Array.isArray(out.roadmap) ? out.roadmap : [];
  out.tips = Array.isArray(out.tips) ? out.tips : [];
  out.engine = 'gemini';
  return out;
}

async function analyzeWithClaude(subject, lesson) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return localAnalysis(lesson, subject);
  const prompt = await buildPrompt(subject, lesson);
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 4000,
      system: 'Bạn là máy phân tích bài học. Luôn trả về đúng một JSON hợp lệ, không kèm văn bản khác.',
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  const data = await res.json();
  const raw = (data.content && data.content[0] && data.content[0].text) || '';
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('AI trả về không phải JSON: ' + raw.slice(0, 200));
  const out = JSON.parse(m[0]);
  out.engine = 'claude';
  return out;
}

// ---------------- He thong diem (man choi) ----------------
const POINT_RULES = {
  analyze: 10,   // hoan thanh phan tich
  quiz: 15,      // dung cau trac nghiem
  practice: 20,  // hoan thanh nhiem vu thuc hanh
};
// Hoi 3 mon deu co diem -> “thanh chuong man”: +50 bonus
function grantPoints(userId, lessonId, type) {
  const amt = POINT_RULES[type];
  if (!amt) return { ok: false, error: 'loại điểm không hợp lệ' };
  db.prepare('INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,?,?)')
    .run(userId, lessonId, amt, type);
  const have = (t) => db.prepare('SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?')
    .get(userId, lessonId, t).n > 0;
  if (have('analyze') && have('quiz') && have('practice') &&
      !db.prepare('SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?')
        .get(userId, lessonId, 'stage_complete').n) {
    db.prepare('INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,50,?)')
      .run(userId, lessonId, 'stage_complete');
    return { ok: true, amount: amt + 50, bonus: true };
  }
  return { ok: true, amount: amt, bonus: false };
}
function totalPoints(userId) {
  return db.prepare('SELECT COALESCE(SUM(amount),0) s FROM points WHERE user_id=?').get(userId).s;
}
function lessonFlags(userId, lessonId) {
  const has = (t) => db.prepare('SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?')
    .get(userId, lessonId, t).n > 0;
  return { analyze: has('analyze'), quiz: has('quiz'), practice: has('practice'), stage_complete: has('stage_complete') };
}

// ---------------- API ----------------
const api = {
  async signup(req, body) {
    const { name, email, password } = body;
    if (!name || !email || !password || password.length < 6)
      return { ok: false, status: 400, error: 'Thiếu họ tên, email hoặc mật khẩu (tối thiểu 6 ký tự).' };
    const exist = db.prepare('SELECT id FROM users WHERE email=?').get(email);
    if (exist) return { ok: false, status: 409, error: 'Email này đã được đăng ký.' };
    const u = newUser(email, name, password);
    return { ok: true, data: { user: u, token: startSession(u) } };
  },
  async login(req, body) {
    const u = checkUser(body.email, body.password);
    if (!u) return { ok: false, status: 401, error: 'Email hoặc mật khẩu không đúng.' };
    return { ok: true, data: { user: u, token: startSession(u) } };
  },
  me(req, user) { return { ok: true, data: { user } }; },
  logout(req, user) {
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
    return { ok: true };
  },

  listSubjects(req, user) {
    const rows = db.prepare('SELECT * FROM subjects WHERE user_id=? ORDER BY exam_date IS NULL, exam_date').all(user.id);
    return { ok: true, data: rows.map(s => ({
      ...s,
      lessons: db.prepare('SELECT * FROM lessons WHERE user_id=? AND subject_id=?').all(user.id, s.id),
      daysToExam: s.exam_date ? Math.max(0, Math.ceil((new Date(s.exam_date) - Date.now()) / 86400000)) : null,
    })) };
  },
  addSubject(req, user, body) {
    const { name, format, aimScore, examDate } = body;
    if (!name) return { ok: false, status: 400, error: 'Thiếu tên môn học.' };
    const fmt = ['essay', 'mcq', 'practice'].includes(format) ? format : 'essay';
    const r = db.prepare('INSERT INTO subjects (user_id, name, format, aim_score, exam_date) VALUES (?,?,?,?,?)')
      .run(user.id, name, fmt, aimScore || null, examDate || null);
    return { ok: true, data: { id: Number(r.lastInsertRowid) } };
  },
  deleteSubject(req, user, id) {
    db.prepare('DELETE FROM subjects WHERE user_id=? AND id=?').run(user.id, id);
    return { ok: true };
  },
  // Cap nhat muc tieu diem / ngay thi (AI hoi muc tieu roi luu lai day)
  updateSubject(req, user, id, body) {
    const fields = [], vals = [];
    if (body.aimScore !== undefined) { fields.push('aim_score=?'); vals.push(body.aimScore || null); }
    if (body.examDate !== undefined) { fields.push('exam_date=?'); vals.push(body.examDate || null); }
    if (fields.length) {
      vals.push(user.id, id);
      db.prepare('UPDATE subjects SET ' + fields.join(', ') + ' WHERE user_id=? AND id=?').run(...vals);
    }
    return { ok: true };
  },

  addLesson(req, user, body) {
    const { subjectId, title, content } = body;
    if (!subjectId || !title || !content)
      return { ok: false, status: 400, error: 'Thiếu thông tin (môn học, tên bài, nội dung).' };
    const r = db.prepare('INSERT INTO lessons (user_id, subject_id, title, content) VALUES (?,?,?,?)')
      .run(user.id, subjectId, title, content);
    return { ok: true, data: { id: Number(r.lastInsertRowid) } };
  },

  // AI phan tich bai hoc (ket noi voi agent)
  async analyze(req, user, id) {
    const lesson = db.prepare('SELECT l.*, s.name sname, s.format, s.aim_score, s.exam_date FROM lessons l JOIN subjects s ON s.id=l.subject_id WHERE l.id=? AND l.user_id=?').get(id, user.id);
    if (!lesson) return { ok: false, status: 404, error: 'Không tìm thấy bài học.' };
    const subject = { name: lesson.sname, aim_score: lesson.aim_score, format: lesson.format, exam_date: lesson.exam_date };
    let data;
    try {
      // Uu tien: Gemini (key tu bien moi hoac file gemini-key.txt) > Claude > nen local
      data = geminiKey()
        ? await analyzeWithGemini(subject, lesson)
        : await analyzeWithClaude(subject, lesson);
    } catch (e) {
      // AI that loi -> tra ve nen local de bai hoc van dung duoc
      data = localAnalysis(lesson, subject);
      data.tips = (data.tips || []).concat(['Lỗi gọi AI (' + e.message + ') — đang dùng nền local tạm thời. Kiểm tra API key / mạng.']);
    }
    db.prepare('INSERT INTO analyses (user_id, lesson_id, engine, data) VALUES (?,?,?,?)')
      .run(user.id, lesson.id, data.engine || 'local', JSON.stringify(data));
    grantPoints(user.id, lesson.id, 'analyze');
    return { ok: true, data };
  },
  lastAnalysis(req, user, id) {
    const row = db.prepare('SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1').get(user.id, id);
    return { ok: true, data: row ? JSON.parse(row.data) : null };
  },

  // Tra loi cau trac nghiem (diem +15)
  answerQuiz(req, user, body) {
    const { lessonId, index, choice } = body;
    const row = db.prepare('SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1').get(user.id, lessonId);
    if (!row) return { ok: false, status: 404, error: 'Chưa có phân tích để trả câu hỏi.' };
    const d = JSON.parse(row.data);
    const q = (d.mcqs || [])[index];
    if (!q) return { ok: false, status: 404, error: 'Câu hỏi không tồn tại.' };
    const correct = Number(choice) === Number(q.answer);
    if (correct) grantPoints(user.id, lessonId, 'quiz');
    return { ok: true, data: { correct, answer: Number(q.answer) } };
  },

  // Ghi nhan hoan thanh thuc hanh (diem +20)
  logPractice(req, user, lessonId) {
    const p = grantPoints(user.id, lessonId, 'practice');
    return { ok: true, data: p };
  },

  // Check qua trinh: tung bai + tong diem
  progress(req, user) {
    const lessons = db.prepare('SELECT l.id, l.title, l.subject_id, s.name sname FROM lessons l JOIN subjects s ON s.id=l.subject_id WHERE l.user_id=?').all(user.id);
    return {
      ok: true,
      data: {
        total: totalPoints(user.id),
        lessons: lessons.map(l => ({ ...l, flags: lessonFlags(user.id, l.id) })),
      },
    };
  },

  // Lich thi / nhac nho
  listReminders(req, user) {
    const rs = db.prepare('SELECT * FROM reminders WHERE user_id=? ORDER BY rdate').all(user.id);
    const subs = db.prepare('SELECT name, exam_date, aim_score FROM subjects WHERE user_id=? AND exam_date IS NOT NULL').all(user.id);
    return { ok: true, data: { reminders: rs, exams: subs } };
  },
  addReminder(req, user, body) {
    const { title, rdate, note } = body;
    if (!title || !rdate) return { ok: false, status: 400, error: 'Thiếu tiêu đề hoặc ngày.' };
    const r = db.prepare('INSERT INTO reminders (user_id, title, rdate, note) VALUES (?,?,?,?)').run(user.id, title, rdate, note || null);
    return { ok: true, data: { id: Number(r.lastInsertRowid) } };
  },
};

// ---------------- HTTP ----------------
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const url = new URL(req.url, 'http://localhost');

  // --- API ---
  if (url.pathname.startsWith('/api/')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    let body = {};
    if (req.method === 'POST' || req.method === 'PUT') {
      let raw = '';
      for await (const ch of req) raw += ch;
      try { body = JSON.parse(raw || '{}'); } catch { /* gi nguyen */ }
    }
    // Map duong dan -> hanh dong:
    //   /api/signup, /api/login, /api/me, /api/logout
    //   /api/subjects (GET danh sach, POST them)  /api/subjects/:id (DELETE)
    //   /api/lessons (POST them)  /api/lessons/:id/analyze (POST)  /api/lessons/:id/analysis (GET)
    //   /api/quiz (POST)  /api/practice/:id (POST)  /api/progress (GET)
    //   /api/schedule (GET)  /api/schedule/reminder (POST)
    const p = url.pathname.replace('/api/', '').split('/').filter(Boolean);
    const noAuth = new Set(['signup', 'login']);
    let user = null;
    if (!noAuth.has(p[0])) {
      user = requireAuth(req);
      if (!user) {
        res.writeHead(401);
        return res.end(JSON.stringify({ ok: false, status: 401, error: 'Chưa đăng nhập hoặc phiên đăng nhập đã hết hạn.' }));
      }
    }
    const handlers = {
      'signup': (req, user, body) => api.signup(req, body),
      'login': (req, user, body) => api.login(req, body),
      'me': (req, user) => api.me(req, user),
      'logout': (req, user) => api.logout(req, user),
      'subjects': (req, user, body, id) => p.length === 1
        ? (req.method === 'POST' ? api.addSubject(req, user, body) : api.listSubjects(req, user))
        : (req.method === 'PUT' ? api.updateSubject(req, user, id, body) : api.deleteSubject(req, user, id)),
      'lessons': (req, user, body, id) => p.length === 1 ? api.addLesson(req, user, body)
        : p[2] === 'analyze' ? api.analyze(req, user, id)
        : p[2] === 'analysis' ? api.lastAnalysis(req, user, id) : null,
      'quiz': (req, user, body) => api.answerQuiz(req, user, body),
      'practice': (req, user, body, id) => api.logPractice(req, user, id),
      'progress': (req, user) => api.progress(req, user),
      'schedule': (req, user, body) => p.length === 1 ? api.listReminders(req, user) : api.addReminder(req, user, body),
    };
    let fn = handlers[p[0]];
    if (!fn) { res.writeHead(404); return res.end(JSON.stringify({ ok: false, status: 404, error: 'API không tồn tại: ' + url.pathname })); }
    try {
      const out = await fn(req, user, body, p.length > 1 ? Number(p[1]) : null);
      if (!out) { res.writeHead(404); return res.end(JSON.stringify({ ok: false, status: 404, error: 'API không tồn tại' })); }
      res.writeHead(out.status || 200);
      res.end(JSON.stringify(out));
    } catch (e) {
      res.writeHead(500);
      res.end(JSON.stringify({ ok: false, status: 500, error: 'Lỗi phía máy chủ: ' + e.message }));
    }
    return;
  }

  // --- File tung ---
  let file = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!file.match(/\.(html|js|css|png|svg)$/)) { res.writeHead(404); return res.end('Không tìm thấy'); }
  const full = path.join(PUB, path.normalize(file).replace(/^([.][.][\/\\])+/, ''));
  if (!full.startsWith(PUB) || !fs.existsSync(full)) { res.writeHead(404); return res.end('404'); }
  res.setHeader('Content-Type', PUBLIC_TYPES[path.extname(full)] || 'application/octet-stream');
  res.end(fs.readFileSync(full));
});

server.listen(PORT, () => {
  console.log('Study-Agent chạy tại http://localhost:' + PORT + ' — nền AI: ' +
    (geminiKey() ? 'Gemini (' + (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite') + ')'
     : process.env.ANTHROPIC_API_KEY ? 'Claude (claude-sonnet-5-5)'
     : 'cơ bản local (đặt key Gemini vào gemini-key.txt để dùng AI thật)'));
});
