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
const db = require('./db'); // SQLite local hoac Postgres (Render) tu dong theo DATABASE_URL

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const PUBLIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml',
};

// ---------------- An toan & chuan hoa ----------------
function normalizeEmail(raw) {
  return String(raw || '').trim().toLowerCase();
}
function normalizeName(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ').toLowerCase();
}
function hashPass(pass, salt) {
  return crypto.scryptSync(pass, salt, 64).toString('hex');
}
async function newUser(email, name, pass) {
  const cleanEmail = normalizeEmail(email);
  const cleanName = String(name || '').trim().replace(/\s+/g, ' ');
  const salt = crypto.randomBytes(16).toString('hex');
  await db.run('INSERT INTO users (name, email, pass_hash, salt) VALUES (?,?,?,?)',
    [cleanName, cleanEmail, hashPass(pass, salt), salt]);
  return db.get('SELECT id, name, email FROM users WHERE LOWER(TRIM(email)) = ?', [cleanEmail]);
}
async function checkUser(email, pass) {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return null;
  const u = await db.get('SELECT * FROM users WHERE LOWER(TRIM(email)) = ?', [cleanEmail]);
  if (!u) return null;
  if (hashPass(pass, u.salt) !== u.pass_hash) return null;
  return { id: u.id, name: u.name, email: u.email };
}
async function startSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.run('INSERT INTO sessions (token, user_id) VALUES (?,?)', [token, user.id]);
  return token;
}
async function requireAuth(req) {
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return null;
  const row = await db.get(`
    SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ?`, [token]);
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
    tips: ['Chưa cấu hình AI provider (GROQ_API_KEY / OPENROUTER_API_KEY / ANTHROPIC_API_KEY / GEMINI_API_KEY): phân tích đang ở mức cơ bản (nắm từ khóa). Hãy thêm biến môi trường trên Vercel (khuyến nghị GROQ_API_KEY miễn phí, rất nhanh) để AI tạo câu hỏi + lộ trình chi tiết.'],
  };
}

// ---------------- Nen gon van ban & nhan dang bai trung (tiet kiem token) ----------------
function compactTextForTokens(raw) {
  const orig = String(raw || '');
  const origChars = orig.length;
  if (!origChars) return { text: '', origChars: 0, finalChars: 0, savedChars: 0, savedPct: 0 };

  let lines = orig
    .replace(/\r\n?/g, '\n')
    .replace(/\.{4,}/g, ' ') // bo dau cham muc luc "Chuong 1 .......... 12"
    .split('\n')
    .map(l => l.replace(/[ \t]{2,}/g, ' ').trim());

  // Dem so lan xuat hien cua cac dong ngan de loc header/footer lap lai o moi trang PDF
  const lineFreq = new Map();
  for (const l of lines) {
    if (l.length >= 4 && l.length <= 90) {
      const k = l.toLowerCase();
      lineFreq.set(k, (lineFreq.get(k) || 0) + 1);
    }
  }

  const pageNumRe = /^(trang|page|p\.|tr\.)?\s*\d+(\s*[/\-]\s*\d+)?$/i;
  const decorRe = /^[\s=\-_*~•·|\\/]{4,}$/;
  const seenPara = new Set();
  const kept = [];

  for (const l of lines) {
    if (!l) {
      if (kept.length && kept[kept.length - 1] !== '') kept.push('');
      continue;
    }
    if (pageNumRe.test(l) || decorRe.test(l)) continue;
    const lk = l.toLowerCase();
    // Loai header/footer lap lai >= 3 lan (nhu ten truong/ten giao trinh o dau trang PDF)
    if (l.length <= 90 && (lineFreq.get(lk) || 0) >= 3) continue;
    // Loai doan van dai bi trung y het
    if (l.length >= 40) {
      if (seenPara.has(lk)) continue;
      seenPara.add(lk);
    }
    kept.push(l);
  }

  const text = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim() || orig.trim();
  const finalChars = text.length;
  const savedChars = Math.max(0, origChars - finalChars);
  const savedPct = origChars ? Math.round((savedChars / origChars) * 100) : 0;
  return { text, origChars, finalChars, savedChars, savedPct };
}

function contentFingerprint(raw) {
  const norm = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]+/g, '');
  return crypto.createHash('sha256').update(norm).digest('hex');
}

function shingleSet(raw) {
  const words = String(raw || '')
    .toLowerCase()
    .split(/[^a-z0-9àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]+/)
    .filter(w => w.length >= 2);
  const set = new Set();
  if (words.length < 4) {
    words.forEach(w => set.add(w));
    return set;
  }
  const step = words.length > 600 ? Math.floor(words.length / 400) : 1;
  for (let i = 0; i <= words.length - 4; i += step) {
    set.add(words[i] + ' ' + words[i + 1] + ' ' + words[i + 2] + ' ' + words[i + 3]);
  }
  return set;
}

function textSimilarity(a, b) {
  const sa = shingleSet(a);
  const sb = shingleSet(b);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  const [small, big] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
  for (const x of small) if (big.has(x)) inter++;
  return inter / (sa.size + sb.size - inter);
}

function fitContentForLimit(content, maxChars) {
  const s = String(content || '');
  if (!maxChars || s.length <= maxChars) return { text: s, trimmed: false };
  // Chia đều thành 10 lát cắt trải dài từ đầu đến cuối tài liệu để không bỏ sót các chương cuối
  const slices = 10;
  const perSlice = Math.floor((maxChars - 500) / slices);
  const step = Math.floor(s.length / slices);
  const parts = [];
  for (let i = 0; i < slices; i++) {
    const start = i * step;
    parts.push(s.slice(start, start + perSlice));
  }
  return {
    text: parts.join('\n\n[... lược bớt phần lặp giữa các đoạn do tài liệu vượt quá giới hạn context ...]\n\n'),
    trimmed: true,
  };
}

async function buildPrompt(subject, lesson) {
  return `Bạn là gia sư ôn thi. Hãy đọc và phân tích TOÀN BỘ nội dung bài học bên dưới, không bỏ sót phần nào, để học sinh đạt mục tiêu ${subject.aim_score || 8}/10, hình thức thi “${subject.format}”, ngày thi ${subject.exam_date || 'chưa rõ'}.` +
    ` Trả về CHÍNH XÁC một JSON gọn sạch (không lặp lại văn bản thừa) có các trường: ` +
    `(1) chapters: mảng chia ĐỦ nội dung toàn bài thành 3-7 chương/đoạn theo đúng tiêu đề (bài, chương, mục...) hoặc chủ đề trong bài; mỗi chương là {title (tên chương), knowledge (mảng 3-6 chuỗi súc tích, kiến thức trọng tâm của RIÊNG chương đó), drills (mảng 2-3 chuỗi ngắn, dạng bài tập nên luyện của RIÊNG chương đó), quiz (mảng 4-6 câu {q, options (mảng 4 chuỗi ngắn), answer (số 0-3)}, bám sát chương đó, trộn độ khó dễ-vừa-khó), subLessons (mảng 1-3 bài học nhỏ của chương đó — chương ngắn chỉ cần 1 bài, chương dài thì tách 2-3 bài; mỗi bài CHỈ gồm {title (vd "Bài 1: ..."), kIdx (mảng chỉ số 0-based trỏ vào knowledge), dIdx (số chỉ số 0-based trỏ vào drills), qIdx (mảng chỉ số 0-based trỏ vào quiz)} — KHÔNG viết lại nội dung đã có trong knowledge/drills)}; ` +
    `(2) knowledge: mảng 4-6 chuỗi, kiến thức quan trọng nhất của cả bài; ` +
    `(3) practice: mảng 3 chuỗi nhiệm vụ thực hành; ` +
    `(4) roadmap: mảng 3-4 bước, mỗi bước {phase (số), title, items (mảng 2-3 chuỗi ngắn), est (ước lượng thời gian)}; ` +
    `(5) tips: 2-3 lời khuyên ngắn. KHÔNG kèm văn bản nào ngoài JSON.` +
    `\n\n--- BÀI HỌC: “${lesson.title}” (môn ${subject.name || '?'}) ---\n${lesson.content}`;
}

// ---------------- Phan tich & tu sua JSON tu AI (chong loi cat cut / ky tu la) ----------------
function sanitizeJsonText(str) {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (inStr) {
      if (esc) {
        out += ch;
        esc = false;
      } else if (ch === '\\') {
        out += ch;
        esc = true;
      } else if (ch === '"') {
        out += ch;
        inStr = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        // skip CR inside string
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') inStr = true;
      out += ch;
    }
  }
  // Loai bo dau phay thua truoc ] hoac }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function repairTruncatedJson(str) {
  const s = sanitizeJsonText(str);
  // Quet tim cac vi tri ket thuc phan tu/gia tri an toan va thu dong ngoac tu cuoi nguoc len
  const cutPoints = [s.length];
  let inStr = false;
  let esc = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === '}' || ch === ']' || ch === ',') cutPoints.push(i + 1);
    }
  }
  // Thu tu vi tri cuoi cung (cat it nhat) nguoc ve truoc toi da 60 moc
  for (let k = cutPoints.length - 1; k >= Math.max(0, cutPoints.length - 60); k--) {
    let prefix = s.slice(0, cutPoints[k]).trimEnd();
    // Bo dau phay / hai cham treo o cuoi
    while (prefix.endsWith(',') || prefix.endsWith(':')) {
      prefix = prefix.slice(0, -1).trimEnd();
    }
    // Neu ket thuc bang key dang treo ("key") sau dau { hoac , -> bo key do
    prefix = prefix.replace(/([,{]\s*)"(?:\\.|[^"\\])*"\s*$/, '$1').trimEnd();
    while (prefix.endsWith(',')) prefix = prefix.slice(0, -1).trimEnd();

    // Tinh stack ngoac dang mo o prefix
    const stack = [];
    let ins = false, es = false;
    for (let i = 0; i < prefix.length; i++) {
      const c = prefix[i];
      if (ins) {
        if (es) es = false;
        else if (c === '\\') es = true;
        else if (c === '"') ins = false;
      } else {
        if (c === '"') ins = true;
        else if (c === '{') stack.push('}');
        else if (c === '[') stack.push(']');
        else if (c === '}' || c === ']') stack.pop();
      }
    }
    if (ins) continue;
    const candidate = prefix.replace(/,\s*([}\]])/g, '$1') + stack.reverse().join('');
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && (Array.isArray(parsed.chapters) || Array.isArray(parsed.knowledge))) {
        return parsed;
      }
    } catch (_) { /* try earlier cut point */ }
  }
  return null;
}

function parseAiJson(raw, providerName) {
  const cleaned = String(raw || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  const start = cleaned.indexOf('{');
  if (start === -1) throw new Error(`${providerName} trả về không phải JSON: ` + cleaned.slice(0, 200));
  const slice = cleaned.slice(start);
  const lastBrace = slice.lastIndexOf('}');
  const candidate = lastBrace > 0 ? slice.slice(0, lastBrace + 1) : slice;

  // 1. Parse truc tiep
  try { return JSON.parse(candidate); } catch (_) {}
  // 2. Parse sau khi lam sach dau phay thua / ky tu dieu khien
  const sanitized = sanitizeJsonText(candidate);
  try { return JSON.parse(sanitized); } catch (firstErr) {
    // 3. Tu dong phuc hoi neu JSON bi cat cut do cham gioi han max_tokens
    const repaired = repairTruncatedJson(slice);
    if (repaired) return repaired;
    throw new Error(firstErr.message);
  }
}

function envKey(name) {
  return (process.env[name] || '').trim() || null;
}
function geminiKeys() {
  const raw = envKey('GEMINI_API_KEY');
  if (raw) return raw.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
  try {
    const f = fs.readFileSync(path.join(__dirname, 'gemini-key.txt'), 'utf8').trim();
    return f ? f.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean) : [];
  } catch { return []; }
}
function geminiKey() {
  return geminiKeys()[0] || null;
}
async function analyzeWithGemini(subject, lesson) {
  const keys = geminiKeys();
  if (!keys.length) throw new Error('No GEMINI_API_KEY');
  const preferred = envKey('GEMINI_MODEL');
  const models = [...new Set([
    ...(preferred ? preferred.split(/[\s,;]+/).filter(Boolean) : []),
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3-flash-preview',
    'gemini-flash-latest',
  ])];
  const prompt = await buildPrompt(subject, lesson);
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: 'Bạn là máy phân tích bài học. Luôn trả về đúng một JSON hợp lệ, không kèm văn bản khác.' }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
  });

  let lastErr = null;
  for (const key of keys) {
    for (const model of models) {
      try {
        console.log('[GEMINI-DEBUG] model=' + model + ' promptLen=' + prompt.length);
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body,
          signal: AbortSignal.timeout(28000),
        });
        if (!res.ok) {
          const errText = (await res.text()).slice(0, 200);
          lastErr = new Error(`Gemini (${model}) HTTP ${res.status}: ${errText}`);
          if (res.status === 429 || res.status === 404 || res.status === 503) continue;
          throw lastErr;
        }
        const data = await res.json();
        const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        const raw = parts.map(p => p.text || '').join('');
        const out = parseAiJson(raw, 'Gemini');
        out.engine = 'gemini:' + model;
        return normalizeAnalysis(out);
      } catch (e) {
        lastErr = e;
        if (/429|404|503|timeout|abort/i.test(String(e.message))) continue;
      }
    }
  }
  throw lastErr || new Error('Gemini không phản hồi');
}

async function analyzeWithClaude(subject, lesson) {
  const key = envKey('ANTHROPIC_API_KEY');
  if (!key) throw new Error('No ANTHROPIC_API_KEY');
  const model = envKey('ANTHROPIC_MODEL') || 'claude-3-5-sonnet-latest';
  const prompt = await buildPrompt(subject, lesson);
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      system: 'Bạn là máy phân tích bài học. Luôn trả về đúng một JSON hợp lệ, không kèm văn bản khác.',
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error('Claude HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200));
  const data = await res.json();
  const raw = (data.content && data.content[0] && data.content[0].text) || '';
  const out = parseAiJson(raw, 'Claude');
  out.engine = 'claude';
  return normalizeAnalysis(out);
}

function deepseekKey() {
  return envKey('DEEPSEEK_API_KEY') || envKey('DEEPSEEK_KEY') || null;
}

// --- DeepSeek (nạp tối thiểu $2, context 128K token, output tối đa 8K token) ---
async function analyzeWithDeepSeek(subject, lesson) {
  const key = deepseekKey();
  if (!key) throw new Error('No DEEPSEEK_API_KEY');
  const model = envKey('DEEPSEEK_MODEL') || 'deepseek-chat';
  // 128K token tiếng Việt ≈ 180.000–220.000 ký tự an toàn (dư chỗ cho output 8K token)
  const fitted = fitContentForLimit(lesson.content, 180000);
  const prompt = await buildPrompt(subject, { ...lesson, content: fitted.text });
  const res = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'Bạn là máy phân tích bài học. Luôn trả về đúng một JSON hợp lệ, không kèm văn bản khác.' },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: 8192,
    }),
    signal: AbortSignal.timeout(55000),
  });
  if (!res.ok) throw new Error('DeepSeek HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200));
  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content || '';
  const out = parseAiJson(raw, 'DeepSeek');
  out.engine = 'deepseek:' + model;
  const norm = normalizeAnalysis(out);
  if (fitted.trimmed) {
    norm.tips.unshift('Tài liệu rất dài (>180.000 ký tự) nên hệ thống đã tự động lấy mẫu trải đều từ đầu đến cuối để vừa khung 128K token của DeepSeek. Để AI hỏi sâu từng chi tiết nhỏ nhất, bạn nên tách theo từng 2–3 chương mỗi lần phân tích.');
  }
  return norm;
}

// --- OpenAI (gpt-4.1-mini / gpt-4o-mini) ---
async function analyzeWithOpenAI(subject, lesson) {
  const key = envKey('OPENAI_API_KEY');
  if (!key) throw new Error('No OPENAI_API_KEY');
  const model = envKey('OPENAI_MODEL') || 'gpt-4.1-mini';
  const prompt = await buildPrompt(subject, lesson);
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'Bạn là máy phân tích bài học. Luôn trả về đúng một JSON hợp lệ, không kèm văn bản khác.' },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: 4000,
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error('OpenAI HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200));
  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content || '';
  const out = parseAiJson(raw, 'OpenAI');
  out.engine = 'openai:' + model;
  return normalizeAnalysis(out);
}

// --- Groq (free tier không cần thẻ, rất nhanh, tự xoay model nếu gặp 429) ---
async function analyzeWithGroq(subject, lesson) {
  const key = envKey('GROQ_API_KEY');
  if (!key) throw new Error('No GROQ_API_KEY');
  const preferred = envKey('GROQ_MODEL');
  const models = [...new Set([
    ...(preferred ? preferred.split(/[\s,;]+/).filter(Boolean) : []),
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
  ])];
  const prompt = await buildPrompt(subject, lesson);
  let lastErr = null;
  for (const model of models) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'Bạn là máy phân tích bài học. Luôn trả về đúng một JSON hợp lệ, không kèm văn bản khác.' },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.3,
          max_tokens: 4000,
        }),
        signal: AbortSignal.timeout(28000),
      });
      if (!res.ok) {
        lastErr = new Error(`Groq (${model}) HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
        if (res.status === 429 || res.status === 404 || res.status === 503) continue;
        throw lastErr;
      }
      const data = await res.json();
      const raw = data.choices?.[0]?.message?.content || '';
      const out = parseAiJson(raw, 'Groq');
      out.engine = 'groq:' + model;
      return normalizeAnalysis(out);
    } catch (e) {
      lastErr = e;
      if (/429|404|503|timeout|abort/i.test(String(e.message))) continue;
    }
  }
  throw lastErr || new Error('Groq không phản hồi');
}

// --- Ollama (local, free hoàn toàn) ---
async function analyzeWithOllama(subject, lesson) {
  const base = envKey('OLLAMA_BASE');
  if (!base) throw new Error('No OLLAMA_BASE');
  const model = envKey('OLLAMA_MODEL') || 'qwen2.5:7b';
  const prompt = await buildPrompt(subject, lesson);
  const res = await fetch(`${base.replace(/\/$/, '')}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, prompt, format: 'json', stream: false, options: { temperature: 0.3, num_predict: 4000 } }),
  });
  if (!res.ok) throw new Error('Ollama HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200));
  const data = await res.json();
  const raw = data.response || '';
  const out = parseAiJson(raw, 'Ollama');
  out.engine = 'ollama';
  return normalizeAnalysis(out);
}

// --- OpenRouter (nhiều model, free tier) ---
async function analyzeWithOpenRouter(subject, lesson) {
  const key = envKey('OPENROUTER_API_KEY');
  if (!key) throw new Error('No OPENROUTER_API_KEY');
  const model = envKey('OPENROUTER_MODEL') || 'meta-llama/llama-3.3-70b-instruct:free';
  const prompt = await buildPrompt(subject, lesson);
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${key}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': envKey('VERCEL_URL')
        ? 'https://' + envKey('VERCEL_URL')
        : (envKey('RENDER_EXTERNAL_URL') || 'http://localhost:3000'),
      'X-Title': 'Study-Agent',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'Bạn là máy phân tích bài học. Luôn trả về đúng một JSON hợp lệ, không kèm văn bản khác.' },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: 4000,
    }),
  });
  if (!res.ok) throw new Error('OpenRouter HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200));
  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content || '';
  const out = parseAiJson(raw, 'OpenRouter');
  out.engine = 'openrouter';
  return normalizeAnalysis(out);
}

// Chuẩn hóa output từ các provider (chapters, mcqs, knowledge, practice, roadmap, tips)
function normalizeAnalysis(out) {
  out.chapters = (Array.isArray(out.chapters) ? out.chapters : []).map(c => {
    const knowledge = Array.isArray(c.knowledge) ? c.knowledge.map(String) : [];
    const drills = Array.isArray(c.drills) ? c.drills.map(String) : [];
    const quiz = (Array.isArray(c.quiz) ? c.quiz : []).map(q => ({
      q: String(q.q || ''), options: Array.isArray(q.options) ? q.options.map(String) : [],
      answer: Number(q.answer) || 0,
    })).filter(q => q.q && q.options.length >= 2);

    const subLessons = Array.isArray(c.subLessons) ? c.subLessons.map((sl, si) => {
      const kIdx = Array.isArray(sl?.kIdx) ? sl.kIdx.map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < knowledge.length) : [];
      const summary = Array.isArray(sl?.summary) && sl.summary.length
        ? sl.summary.map(String)
        : kIdx.map(i => knowledge[i]);
      const dIdx = Number.isInteger(Number(sl?.dIdx)) ? Number(sl.dIdx) : -1;
      const drill = sl?.drill
        ? String(sl.drill)
        : (dIdx >= 0 && dIdx < drills.length ? drills[dIdx] : '');
      const rawQIdx = Array.isArray(sl?.qIdx) ? sl.qIdx : (Array.isArray(sl?.quizIndices) ? sl.quizIndices : []);
      const quizIndices = rawQIdx.map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < quiz.length);
      return {
        title: String(sl?.title || `Bài ${si + 1}`),
        summary,
        drill,
        quizIndices,
      };
    }) : [];

    return { title: String(c.title || ''), knowledge, drills, quiz, subLessons };
  }).filter(c => c.title || c.knowledge.length || c.quiz.length);
  out.mcqs = out.chapters.flatMap(c => c.quiz);
  out.knowledge = Array.isArray(out.knowledge) ? out.knowledge : [];
  out.practice = Array.isArray(out.practice) ? out.practice : [];
  out.roadmap = Array.isArray(out.roadmap) ? out.roadmap : [];
  out.tips = Array.isArray(out.tips) ? out.tips : [];
  return out;
}

// ---------------- Xay dung danh sach Man (Chuong) & Bai nho ----------------
function deriveUnitTitle(snippet, unitIdx, unitCount) {
  const clean = String(snippet || '').replace(/^[-•*\d.)\s]+/, '').trim();
  if (clean) {
    const colonLead = clean.split(/[:—–]/)[0].trim();
    if (colonLead.length >= 6 && colonLead.length <= 44) {
      return `Bài ${unitIdx + 1}: ${colonLead}`;
    }
    const commaLead = clean.split(/[;,(]/)[0].trim();
    if (commaLead.length >= 8 && commaLead.length <= 44) {
      return `Bài ${unitIdx + 1}: ${commaLead}`;
    }
    if (clean.length <= 44) {
      return `Bài ${unitIdx + 1}: ${clean}`;
    }
    const cut = clean.slice(0, 42).replace(/\s+\S*$/, '').trim();
    if (cut.length >= 6) {
      return `Bài ${unitIdx + 1}: ${cut}…`;
    }
  }
  if (unitCount === 1) return 'Bài 1: Trọng tâm & Thử thách chương';
  const fallbacks = ['Nền tảng & Khái niệm', 'Phân tích & Vận dụng', 'Luyện tập nâng cao', 'Tổng hợp & Đánh giá'];
  return `Bài ${unitIdx + 1}: ${fallbacks[unitIdx % fallbacks.length]}`;
}

function splitArrayEvenly(arr, parts) {
  const list = Array.isArray(arr) ? arr : [];
  const res = Array.from({ length: parts }, () => []);
  if (!list.length) return res;
  const base = Math.floor(list.length / parts);
  let rem = list.length % parts;
  let cursor = 0;
  for (let i = 0; i < parts; i++) {
    const take = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
    res[i] = list.slice(cursor, cursor + take);
    cursor += take;
  }
  return res;
}

function buildStageChapters(analysisData, lessonTitle) {
  const d = analysisData || {};
  const rawChapters = Array.isArray(d.chapters) && d.chapters.length
    ? d.chapters
    : (Array.isArray(d.roadmap) && d.roadmap.length
      ? d.roadmap.map((r, ri) => ({
          title: r.title ? `Chương ${ri + 1}: ${r.title}` : `Chương ${ri + 1}`,
          knowledge: Array.isArray(r.items) && r.items.length
            ? r.items
            : (Array.isArray(d.knowledge) ? d.knowledge.slice(ri * 2, ri * 2 + 3) : []),
          drills: Array.isArray(d.practice) && d.practice[ri] ? [d.practice[ri]] : [],
          quiz: [],
          subLessons: [],
        }))
      : [{
          title: lessonTitle || 'Chương 1: Kiến thức trọng tâm',
          knowledge: Array.isArray(d.knowledge) ? d.knowledge : [],
          drills: Array.isArray(d.practice) ? d.practice : [],
          quiz: Array.isArray(d.mcqs) ? d.mcqs : [],
          subLessons: [],
        }]);

  return rawChapters.map((ch, ci) => {
    const kList = Array.isArray(ch.knowledge) ? ch.knowledge : [];
    const drList = Array.isArray(ch.drills) ? ch.drills : [];
    const qList = Array.isArray(ch.quiz) ? ch.quiz : [];
    const explicit = Array.isArray(ch.subLessons) && ch.subLessons.length ? ch.subLessons : null;

    let units = [];
    if (explicit) {
      const usedQ = new Set();
      units = explicit.map((sl, ui) => {
        const pickedQ = (sl.quizIndices || [])
          .filter((idx) => idx >= 0 && idx < qList.length && !usedQ.has(idx))
          .map((idx) => { usedQ.add(idx); return qList[idx]; });
        return {
          unitIndex: ui,
          title: String(sl.title || `Bài ${ui + 1}`),
          summary: Array.isArray(sl.summary) && sl.summary.length ? sl.summary : [],
          drill: sl.drill || drList[ui % Math.max(1, drList.length)] || '',
          quiz: pickedQ,
        };
      });
      // Distribute any unassigned quiz questions across units
      const leftoverQ = qList.filter((_, idx) => !usedQ.has(idx));
      if (leftoverQ.length && units.length) {
        leftoverQ.forEach((q, idx) => {
          units[idx % units.length].quiz.push(q);
        });
      }
      // Ensure every unit has summary items
      const kChunks = splitArrayEvenly(kList, units.length);
      units.forEach((u, ui) => {
        if (!u.summary.length) u.summary = kChunks[ui].length ? kChunks[ui] : kList.slice(0, 2);
      });
    } else {
      // Auto-determine variable lesson count (1-4) based on chapter depth/content
      let unitCount = 1;
      if (qList.length >= 9 || (kList.length >= 8 && drList.length >= 3)) unitCount = 4;
      else if (kList.length >= 6 || qList.length >= 6 || (drList.length >= 3 && kList.length >= 5)) unitCount = 3;
      else if (kList.length >= 4 || qList.length >= 4 || drList.length >= 2) unitCount = 2;
      else unitCount = 1;

      const kChunks = splitArrayEvenly(kList, unitCount);
      const dChunks = splitArrayEvenly(drList, unitCount);
      const qChunks = splitArrayEvenly(qList, unitCount);

      units = Array.from({ length: unitCount }, (_, ui) => {
        const sum = kChunks[ui].length ? kChunks[ui] : (kList.length ? [kList[ui % kList.length]] : ['Ôn tập kiến thức trọng tâm của phần này.']);
        const dr = dChunks[ui]?.[0] || drList[ui % Math.max(1, drList.length)] || 'Tự tổng kết lại các ý chính và ví dụ minh họa của bài này.';
        return {
          unitIndex: ui,
          title: deriveUnitTitle(sum[0] || dr, ui, unitCount),
          summary: sum,
          drill: dr,
          quiz: qChunks[ui] || [],
        };
      });
    }

    return {
      chapterIndex: ci,
      title: String(ch.title || `Chương ${ci + 1}`),
      knowledgeCount: kList.length,
      drillCount: drList.length,
      quizCount: qList.length,
      units,
    };
  });
}

// ---------------- He thong diem (man choi) ----------------
const POINT_RULES = {
  analyze: 10,   // hoan thanh phan tich
  quiz: 15,      // dung cau trac nghiem
  practice: 20,  // hoan thanh nhiem vu thuc hanh
};
// Hoi 3 mon deu co diem -> "thanh chuong man": +50 bonus
async function grantPoints(userId, lessonId, type) {
  const amt = POINT_RULES[type];
  if (!amt) return { ok: false, error: 'loại điểm không hợp lệ' };
  await db.run('INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,?,?)',
    [userId, lessonId, amt, type]);
  const have = async (t) => (Number((await db.get('SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?',
    [userId, lessonId, t])).n) > 0);
  if (await have('analyze') && await have('quiz') && await have('practice') &&
      !(await have('stage_complete'))) {
    await db.run('INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,50,?)',
      [userId, lessonId, 'stage_complete']);
    return { ok: true, amount: amt + 50, bonus: true };
  }
  return { ok: true, amount: amt, bonus: false };
}
async function totalPoints(userId) {
  return Number((await db.get('SELECT COALESCE(SUM(amount),0) s FROM points WHERE user_id=?', [userId])).s);
}
async function lessonFlags(userId, lessonId) {
  const has = async (t) => (Number((await db.get('SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?',
    [userId, lessonId, t])).n) > 0);
  return { analyze: await has('analyze'), quiz: await has('quiz'), practice: await has('practice'), stage_complete: await has('stage_complete') };
}

// ---------------- API ----------------
const api = {
  async signup(req, body) {
    const { name, email, password } = body;
    const cleanEmail = normalizeEmail(email);
    const cleanName = String(name || '').trim().replace(/\s+/g, ' ');
    if (!cleanName || !cleanEmail || !password || password.length < 6)
      return { ok: false, status: 400, error: 'Thiếu họ tên, email hoặc mật khẩu (tối thiểu 6 ký tự).' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))
      return { ok: false, status: 400, error: 'Email không đúng định dạng.' };
    const exist = await db.get('SELECT id FROM users WHERE LOWER(TRIM(email)) = ?', [cleanEmail]);
    if (exist) return { ok: false, status: 409, error: 'Email này đã được đăng ký rồi — mỗi email chỉ tạo được 1 tài khoản.' };
    try {
      const u = await newUser(cleanEmail, cleanName, password);
      return { ok: true, data: { user: u, token: await startSession(u) } };
    } catch (e) {
      if (/unique|23505|duplicate/i.test(String(e.message))) {
        return { ok: false, status: 409, error: 'Email này đã được đăng ký rồi — mỗi email chỉ tạo được 1 tài khoản.' };
      }
      throw e;
    }
  },
  async login(req, body) {
    const u = await checkUser(body.email, body.password);
    if (!u) return { ok: false, status: 401, error: 'Email hoặc mật khẩu không đúng.' };
    return { ok: true, data: { user: u, token: await startSession(u) } };
  },
  me(req, user) { return { ok: true, data: { user } }; },
  async logout(req, user) {
    await db.run('DELETE FROM sessions WHERE user_id=?', [user.id]);
    return { ok: true };
  },

  async listSubjects(req, user) {
    const rows = await db.all('SELECT * FROM subjects WHERE user_id=? ORDER BY exam_date IS NULL, exam_date', [user.id]);
    return { ok: true, data: await Promise.all(rows.map(async s => ({
      ...s,
      lessons: await db.all('SELECT * FROM lessons WHERE user_id=? AND subject_id=?', [user.id, s.id]),
      daysToExam: s.exam_date ? Math.max(0, Math.ceil((new Date(s.exam_date) - Date.now()) / 86400000)) : null,
    }))) };
  },
  async addSubject(req, user, body) {
    const { name, format, aimScore, examDate } = body;
    const cleanName = String(name || '').trim().replace(/\s+/g, ' ');
    if (!cleanName) return { ok: false, status: 400, error: 'Thiếu tên môn học.' };
    const existingSubs = await db.all('SELECT id, name FROM subjects WHERE user_id=?', [user.id]);
    const dup = existingSubs.find(s => normalizeName(s.name) === normalizeName(cleanName));
    if (dup) {
      return { ok: false, status: 409, error: `Môn “${dup.name}” đã tồn tại trong danh sách của bạn.` };
    }
    const fmt = ['essay', 'mcq', 'practice'].includes(format) ? format : 'essay';
    const r = await db.run('INSERT INTO subjects (user_id, name, format, aim_score, exam_date) VALUES (?,?,?,?,?)',
      [user.id, cleanName, fmt, aimScore || null, examDate || null]);
    return { ok: true, data: { id: Number(r.lastInsertRowid) } };
  },
  async deleteSubject(req, user, id) {
    await db.run('DELETE FROM subjects WHERE user_id=? AND id=?', [user.id, id]);
    return { ok: true };
  },
  // Cap nhat muc tieu diem / ngay thi (AI hoi muc tieu roi luu lai day)
  async updateSubject(req, user, id, body) {
    const fields = [], vals = [];
    if (body.aimScore !== undefined) { fields.push('aim_score=?'); vals.push(body.aimScore || null); }
    if (body.examDate !== undefined) { fields.push('exam_date=?'); vals.push(body.examDate || null); }
    if (fields.length) {
      vals.push(user.id, id);
      await db.run('UPDATE subjects SET ' + fields.join(', ') + ' WHERE user_id=? AND id=?', vals);
    }
    return { ok: true };
  },

  async addLesson(req, user, body) {
    const { subjectId, title, content } = body;
    const cleanTitle = String(title || '').trim().replace(/\s+/g, ' ');
    if (!subjectId || !cleanTitle || !content)
      return { ok: false, status: 400, error: 'Thiếu thông tin (môn học, tên bài, nội dung).' };

    // Nen gon truoc & kiem tra xem bai hoc da ton tai / trung noi dung chua
    const compact = compactTextForTokens(content);
    const newFp = contentFingerprint(compact.text);
    const existingLessons = await db.all(
      'SELECT id, title, content FROM lessons WHERE user_id=? ORDER BY id DESC',
      [user.id]
    );
    for (const prev of existingLessons) {
      const prevCompact = compactTextForTokens(prev.content);
      const exactDup = contentFingerprint(prevCompact.text) === newFp;
      const nearDup = !exactDup && textSimilarity(prevCompact.text, compact.text) >= 0.85;
      if (exactDup || nearDup) {
        return {
          ok: true,
          data: {
            id: prev.id,
            duplicate: true,
            matchedTitle: prev.title,
            similarity: exactDup ? 100 : 85,
          },
        };
      }
    }

    const r = await db.run('INSERT INTO lessons (user_id, subject_id, title, content) VALUES (?,?,?,?)',
      [user.id, subjectId, cleanTitle, compact.text]);
    return {
      ok: true,
      data: {
        id: Number(r.lastInsertRowid),
        duplicate: false,
        compacted: {
          origChars: compact.origChars,
          finalChars: compact.finalChars,
          savedChars: compact.savedChars,
          savedPct: compact.savedPct,
        },
      },
    };
  },

  // AI phan tich bai hoc (tu dung cache neu bai trung + rut gon van ban tiet kiem token)
  async analyze(req, user, id) {
    const lesson = await db.get('SELECT l.*, s.name sname, s.format, s.aim_score, s.exam_date FROM lessons l JOIN subjects s ON s.id=l.subject_id WHERE l.id=? AND l.user_id=?', [id, user.id]);
    if (!lesson) return { ok: false, status: 404, error: 'Không tìm thấy bài học.' };

    // 1. Kiem tra cache phan tich AI cho chinh bai nay hoac bai trung noi dung (tiet kiem 100% token)
    const compact = compactTextForTokens(lesson.content);
    const curFp = contentFingerprint(compact.text);

    const ownCached = await db.get(
      "SELECT engine, data FROM analyses WHERE user_id=? AND lesson_id=? AND engine <> 'local' ORDER BY id DESC LIMIT 1",
      [user.id, lesson.id]
    );
    if (ownCached) {
      const cachedData = JSON.parse(ownCached.data);
      cachedData.cached = true;
      cachedData.matchedTitle = lesson.title;
      cachedData.tips = cachedData.tips || [];
      const note = `Phát hiện bài trùng với “${lesson.title}” đã phân tích trước đó — dùng lại kết quả sẵn có, tiết kiệm 100% token!`;
      if (!cachedData.tips[0]?.includes('tiết kiệm 100% token')) cachedData.tips.unshift(note);
      return { ok: true, data: cachedData };
    }

    const otherAnalyses = await db.all(
      "SELECT a.data, l.title, l.content FROM analyses a JOIN lessons l ON l.id = a.lesson_id WHERE a.user_id=? AND a.lesson_id <> ? AND a.engine <> 'local' ORDER BY a.id DESC LIMIT 40",
      [user.id, lesson.id]
    );
    for (const prev of otherAnalyses) {
      const prevCompact = compactTextForTokens(prev.content);
      if (contentFingerprint(prevCompact.text) === curFp || textSimilarity(prevCompact.text, compact.text) >= 0.85) {
        const cachedData = JSON.parse(prev.data);
        cachedData.cached = true;
        cachedData.matchedTitle = prev.title;
        cachedData.tips = cachedData.tips || [];
        const note = `Phát hiện bài trùng với “${prev.title}” đã phân tích trước đó — dùng lại kết quả sẵn có, tiết kiệm 100% token!`;
        if (!cachedData.tips[0]?.includes('tiết kiệm 100% token')) cachedData.tips.unshift(note);
        return { ok: true, data: cachedData };
      }
    }

    // 2. Goi AI voi van ban da nen gon (shortcut) de tiet kiem token
    const compactLesson = { ...lesson, content: compact.text };
    const subject = { name: lesson.sname, aim_score: lesson.aim_score, format: lesson.format, exam_date: lesson.exam_date };
    let data;
    // Chỉ thử các provider thực sự đã cấu hình key/URL.
    // Thứ tự ưu tiên: DeepSeek → Groq → OpenAI → Ollama → OpenRouter → Claude → Gemini → Local
    const providers = [];
    if (deepseekKey()) providers.push({ name: 'DeepSeek', fn: () => analyzeWithDeepSeek(subject, compactLesson) });
    if (envKey('GROQ_API_KEY')) providers.push({ name: 'Groq', fn: () => analyzeWithGroq(subject, compactLesson) });
    if (envKey('OPENAI_API_KEY')) providers.push({ name: 'OpenAI', fn: () => analyzeWithOpenAI(subject, compactLesson) });
    if (envKey('OLLAMA_BASE')) providers.push({ name: 'Ollama', fn: () => analyzeWithOllama(subject, compactLesson) });
    if (envKey('OPENROUTER_API_KEY')) providers.push({ name: 'OpenRouter', fn: () => analyzeWithOpenRouter(subject, compactLesson) });
    if (envKey('ANTHROPIC_API_KEY')) providers.push({ name: 'Claude', fn: () => analyzeWithClaude(subject, compactLesson) });
    if (geminiKey()) providers.push({ name: 'Gemini', fn: () => analyzeWithGemini(subject, compactLesson) });

    const errors = [];
    for (const p of providers) {
      try {
        data = await p.fn();
        break;
      } catch (e) {
        console.log(`[FALLBACK][${p.name}]`, e.message);
        errors.push(`${p.name}: ${e.message}`);
      }
    }
    if (data && errors.length) {
      data.tips = data.tips || [];
      data.tips.unshift('Lưu ý chuyển dự phòng: ' + errors.join(' | ') + ' → đã tự chuyển sang ' + (data.engine || 'AI dự phòng') + '.');
    }
    if (!data) {
      data = localAnalysis(compactLesson, subject);
      if (errors.length) {
        const joined = errors.join(' | ');
        const tips = ['Lỗi gọi AI (' + joined + ') — đang dùng nền local tạm thời.'];
        if (/429|quota/i.test(joined)) {
          tips.push('API AI đang tạm chạm hạn mức miễn phí (429). Không cần thẻ ngân hàng: bạn có thể tạo GROQ_API_KEY miễn phí tại console.groq.com/keys rồi thêm vào Vercel → Settings → Environment Variables (hoặc dán nhiều GEMINI_API_KEY cách nhau bằng dấu phẩy).');
        }
        if (/User location is not supported/i.test(joined)) {
          tips.push('Server đang ở vùng không được Google Gemini API hỗ trợ. Cách khắc phục nhanh: thêm GROQ_API_KEY (miễn phí tại console.groq.com/keys) hoặc OPENROUTER_API_KEY vào Environment Variables, hoặc chọn region US (như iad1 trên Vercel).');
        }
        data.tips = tips;
      }
    } else if (compact.savedPct >= 3) {
      data.compacted = {
        origChars: compact.origChars,
        finalChars: compact.finalChars,
        savedChars: compact.savedChars,
        savedPct: compact.savedPct,
      };
      data.tips = data.tips || [];
      data.tips.unshift(`Đã tự động rút gọn ${compact.savedPct}% ký tự thừa (số trang, tiêu đề lặp, đoạn trùng) trước khi gửi AI để tiết kiệm token.`);
    }
    await db.run('INSERT INTO analyses (user_id, lesson_id, engine, data) VALUES (?,?,?,?)',
      [user.id, lesson.id, data.engine || 'local', JSON.stringify(data)]);
    const alreadyGranted = Number((await db.get(
      'SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?',
      [user.id, lesson.id, 'analyze']
    )).n) > 0;
    if (!alreadyGranted) await grantPoints(user.id, lesson.id, 'analyze');
    return { ok: true, data };
  },
  async lastAnalysis(req, user, id) {
    const row = await db.get('SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1', [user.id, id]);
    return { ok: true, data: row ? JSON.parse(row.data) : null };
  },

  // Tra loi cau trac nghiem (diem +15)
  async answerQuiz(req, user, body) {
    const { lessonId, index, choice } = body;
    const row = await db.get('SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1', [user.id, lessonId]);
    if (!row) return { ok: false, status: 404, error: 'Chưa có phân tích để trả câu hỏi.' };
    const d = JSON.parse(row.data);
    const q = (d.mcqs || [])[index];
    if (!q) return { ok: false, status: 404, error: 'Câu hỏi không tồn tại.' };
    const correct = Number(choice) === Number(q.answer);
    if (correct) await grantPoints(user.id, lessonId, 'quiz');
    return { ok: true, data: { correct, answer: Number(q.answer) } };
  },

  // Ghi nhan hoan thanh thuc hanh (diem +20)
  async logPractice(req, user, lessonId) {
    const p = await grantPoints(user.id, lessonId, 'practice');
    return { ok: true, data: p };
  },

  // Check qua trinh: tung bai + tong diem
  async progress(req, user) {
    const lessons = await db.all('SELECT l.id, l.title, l.subject_id, s.name sname FROM lessons l JOIN subjects s ON s.id=l.subject_id WHERE l.user_id=?', [user.id]);
    return {
      ok: true,
      data: {
        total: await totalPoints(user.id),
        lessons: await Promise.all(lessons.map(async l => ({ ...l, flags: await lessonFlags(user.id, l.id) }))),
      },
    };
  },

  // Lich thi / nhac nho
  async listReminders(req, user) {
    const rs = await db.all('SELECT * FROM reminders WHERE user_id=? ORDER BY rdate', [user.id]);
    const subs = await db.all('SELECT name, exam_date, aim_score FROM subjects WHERE user_id=? AND exam_date IS NOT NULL', [user.id]);
    return { ok: true, data: { reminders: rs, exams: subs } };
  },
  async addReminder(req, user, body) {
    const { title, rdate, note } = body;
    if (!title || !rdate) return { ok: false, status: 400, error: 'Thiếu tiêu đề hoặc ngày.' };
    const r = await db.run('INSERT INTO reminders (user_id, title, rdate, note) VALUES (?,?,?,?)', [user.id, title, rdate, note || null]);
    return { ok: true, data: { id: Number(r.lastInsertRowid) } };
  },
  async deleteReminder(req, user, id) {
    await db.run('DELETE FROM reminders WHERE id=? AND user_id=?', [id, user.id]);
    return { ok: true, data: { deleted: true } };
  },
  async listLessons(req, user) {
    const rows = await db.all(
      `SELECT l.id, l.title, l.subject_id, l.created_at, s.name AS sname, s.format
       FROM lessons l JOIN subjects s ON s.id=l.subject_id
       WHERE l.user_id=? ORDER BY l.id DESC`,
      [user.id]
    );
    const anaIds = new Set(
      (await db.all('SELECT DISTINCT lesson_id FROM analyses WHERE user_id=?', [user.id])).map((r) => Number(r.lesson_id))
    );
    return {
      ok: true,
      data: rows.map((r) => ({ ...r, has_analysis: anaIds.has(Number(r.id)) })),
    };
  },

  // ---------------- Ban do Man choi (Chuong -> Bai, mo khoa tuan tu) ----------------
  async listStages(req, user) {
    const lessons = await db.all(
      'SELECT l.id, l.title, l.subject_id, s.name sname, s.format FROM lessons l JOIN subjects s ON s.id=l.subject_id WHERE l.user_id=? ORDER BY l.id DESC',
      [user.id]
    );
    const progRows = await db.all(
      'SELECT lesson_id, chapter_index, item_index, score FROM stage_progress WHERE user_id=?',
      [user.id]
    );
    const progMap = new Map();
    for (const row of progRows) {
      const key = `${row.lesson_id}:${row.chapter_index}:${row.item_index}`;
      progMap.set(key, Number(row.score) || 0);
    }

    const courses = [];
    for (const l of lessons) {
      const anaRow = await db.get(
        'SELECT engine, data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1',
        [user.id, l.id]
      );
      if (!anaRow) continue;
      let parsed = {};
      try { parsed = JSON.parse(anaRow.data); } catch { parsed = {}; }
      const rawChapters = buildStageChapters(parsed, l.title);

      let prevChapterCompleted = true;
      let clearedChapters = 0;
      let totalUnits = 0;
      let completedUnits = 0;

      const chapters = rawChapters.map((ch) => {
        const ci = ch.chapterIndex;
        const chapterMarkedDone = progMap.has(`${l.id}:${ci}:-1`);
        const chapterUnlocked = ci === 0 || prevChapterCompleted;

        let prevUnitCompleted = true;
        const units = ch.units.map((u) => {
          const ui = u.unitIndex;
          const done = chapterMarkedDone || progMap.has(`${l.id}:${ci}:${ui}`);
          const unlocked = chapterUnlocked && (ui === 0 || prevUnitCompleted);
          if (done) completedUnits++;
          totalUnits++;
          prevUnitCompleted = done;
          return {
            unitIndex: ui,
            title: u.title,
            summary: u.summary,
            drill: u.drill,
            quiz: (u.quiz || []).map((q, qi) => ({
              qIndex: qi,
              q: q.q,
              options: q.options || [],
            })),
            completed: done,
            unlocked,
          };
        });

        const chapterCompleted = chapterMarkedDone || (units.length > 0 && units.every(u => u.completed));
        if (chapterCompleted) clearedChapters++;
        prevChapterCompleted = chapterCompleted;

        return {
          chapterIndex: ci,
          title: ch.title,
          unlocked: chapterUnlocked,
          completed: chapterCompleted,
          status: chapterCompleted ? 'cleared' : (chapterUnlocked ? 'active' : 'locked'),
          completedUnits: units.filter(u => u.completed).length,
          totalUnits: units.length,
          units,
        };
      });

      courses.push({
        lessonId: l.id,
        subjectId: l.subject_id,
        subjectName: l.sname,
        format: l.format,
        title: l.title,
        engine: anaRow.engine,
        clearedChapters,
        totalChapters: chapters.length,
        completedUnits,
        totalUnits,
        chapters,
      });
    }

    // Gop gon cac ban sao cung (subjectId, title) neu nguoi dung tung tai trung truoc day:
    // uu tien ban da co tien do hoc -> ban AI co nhieu chuong nhat -> ban moi nhat
    const bestByKey = new Map();
    for (const c of courses) {
      const k = `${c.subjectId}::${normalizeName(c.title)}`;
      const prev = bestByKey.get(k);
      if (!prev) {
        bestByKey.set(k, c);
        continue;
      }
      const score = (x) =>
        (x.completedUnits > 0 ? 10000 + x.completedUnits * 10 : 0) +
        (x.engine && x.engine !== 'local' ? 1000 : 0) +
        x.totalChapters * 20;
      if (score(c) > score(prev)) bestByKey.set(k, c);
    }
    const dedupedCourses = Array.from(bestByKey.values());

    return {
      ok: true,
      data: {
        totalPoints: await totalPoints(user.id),
        courses: dedupedCourses,
      },
    };
  },

  async stageQuizCheck(req, user, body) {
    const lessonId = Number(body.lessonId);
    const chapterIndex = Number(body.chapterIndex);
    const unitIndex = Number(body.unitIndex);
    const qIndex = Number(body.qIndex);
    const choice = Number(body.choice);

    const lesson = await db.get('SELECT id, title FROM lessons WHERE id=? AND user_id=?', [lessonId, user.id]);
    if (!lesson) return { ok: false, status: 404, error: 'Không tìm thấy bài học.' };
    const anaRow = await db.get(
      'SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1',
      [user.id, lessonId]
    );
    if (!anaRow) return { ok: false, status: 404, error: 'Chưa có dữ liệu phân tích.' };
    const chapters = buildStageChapters(JSON.parse(anaRow.data), lesson.title);
    const ch = chapters[chapterIndex];
    const unit = ch?.units?.[unitIndex];
    const q = unit?.quiz?.[qIndex];
    if (!q) return { ok: false, status: 404, error: 'Câu hỏi không tồn tại.' };

    const correct = choice === Number(q.answer);
    let xpEarned = 0;
    if (correct) {
      const reasonKey = `sq_${chapterIndex}_${unitIndex}_${qIndex}`;
      const exist = Number((await db.get(
        'SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?',
        [user.id, lessonId, reasonKey]
      )).n) > 0;
      if (!exist) {
        await db.run('INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,?,?)',
          [user.id, lessonId, 10, reasonKey]);
        xpEarned = 10;
      }
      // Dong bo co 'quiz' de tab Tien do cap nhat
      const hasQuizFlag = Number((await db.get(
        'SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?',
        [user.id, lessonId, 'quiz']
      )).n) > 0;
      if (!hasQuizFlag) {
        await grantPoints(user.id, lessonId, 'quiz');
      }
    }
    return {
      ok: true,
      data: {
        correct,
        answer: Number(q.answer),
        xpEarned,
        totalPoints: await totalPoints(user.id),
      },
    };
  },

  async completeStageUnit(req, user, body) {
    const lessonId = Number(body.lessonId);
    const chapterIndex = Number(body.chapterIndex);
    const unitIndex = Number(body.unitIndex);
    const score = Number(body.score) || 100;

    const lesson = await db.get('SELECT id, title FROM lessons WHERE id=? AND user_id=?', [lessonId, user.id]);
    if (!lesson) return { ok: false, status: 404, error: 'Không tìm thấy bài học.' };
    const anaRow = await db.get(
      'SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1',
      [user.id, lessonId]
    );
    if (!anaRow) return { ok: false, status: 404, error: 'Chưa có phân tích để mở màn.' };

    const chapters = buildStageChapters(JSON.parse(anaRow.data), lesson.title);
    const ch = chapters[chapterIndex];
    if (!ch || !ch.units[unitIndex]) {
      return { ok: false, status: 404, error: 'Màn chơi hoặc bài học không tồn tại.' };
    }

    // Kiem tra thu tu mo khoa chuong truoc
    if (chapterIndex > 0) {
      const prevCh = chapters[chapterIndex - 1];
      const prevRows = await db.all(
        'SELECT item_index FROM stage_progress WHERE user_id=? AND lesson_id=? AND chapter_index=?',
        [user.id, lessonId, chapterIndex - 1]
      );
      const prevSet = new Set(prevRows.map(r => Number(r.item_index)));
      const prevDone = prevSet.has(-1) || prevCh.units.every(u => prevSet.has(u.unitIndex));
      if (!prevDone) {
        return { ok: false, status: 403, error: `Bạn cần hoàn thành Màn ${chapterIndex} trước khi mở khóa màn này.` };
      }
    }

    // Kiem tra thu tu mo khoa bai truoc trong cung chuong
    if (unitIndex > 0) {
      const prevUnitDone = await db.get(
        'SELECT id FROM stage_progress WHERE user_id=? AND lesson_id=? AND chapter_index=? AND item_index IN (?, -1)',
        [user.id, lessonId, chapterIndex, unitIndex - 1]
      );
      if (!prevUnitDone) {
        return { ok: false, status: 403, error: `Hãy hoàn thành Bài ${unitIndex} trước khi sang Bài ${unitIndex + 1}.` };
      }
    }

    // Luu tien do bai hoc (idempotent)
    const existUnit = await db.get(
      'SELECT id FROM stage_progress WHERE user_id=? AND lesson_id=? AND chapter_index=? AND item_index=?',
      [user.id, lessonId, chapterIndex, unitIndex]
    );
    let xpEarned = 0;
    const alreadyCompleted = !!existUnit;
    if (!existUnit) {
      await db.run(
        'INSERT INTO stage_progress (user_id, lesson_id, chapter_index, item_index, score) VALUES (?,?,?,?,?)',
        [user.id, lessonId, chapterIndex, unitIndex, score]
      );
      const uReason = `unit_${chapterIndex}_${unitIndex}`;
      const hasUp = Number((await db.get(
        'SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?',
        [user.id, lessonId, uReason]
      )).n) > 0;
      if (!hasUp) {
        await db.run('INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,?,?)',
          [user.id, lessonId, 15, uReason]);
        xpEarned += 15;
      }
    }

    // Kiem tra xem da hoan thanh TAT CA cac bai trong chuong nay chua
    const doneRows = await db.all(
      'SELECT item_index FROM stage_progress WHERE user_id=? AND lesson_id=? AND chapter_index=?',
      [user.id, lessonId, chapterIndex]
    );
    const doneSet = new Set(doneRows.map(r => Number(r.item_index)));
    const allUnitsDone = ch.units.every(u => doneSet.has(u.unitIndex));
    let chapterJustCompleted = false;
    let chapterCompleted = doneSet.has(-1) || allUnitsDone;

    if (allUnitsDone && !doneSet.has(-1)) {
      await db.run(
        'INSERT INTO stage_progress (user_id, lesson_id, chapter_index, item_index, score) VALUES (?,?,?,-1,100)',
        [user.id, lessonId, chapterIndex]
      );
      chapterJustCompleted = true;
      chapterCompleted = true;
      const cReason = `chapter_${chapterIndex}`;
      const hasCp = Number((await db.get(
        'SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?',
        [user.id, lessonId, cReason]
      )).n) > 0;
      if (!hasCp) {
        await db.run('INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,?,?)',
          [user.id, lessonId, 50, cReason]);
        xpEarned += 50;
      }
    }

    // Dong bo trang thai voi tab Tien do khi hoan thanh toan bo cac chuong cua bai hoc
    const allClearedRows = await db.all(
      'SELECT DISTINCT chapter_index FROM stage_progress WHERE user_id=? AND lesson_id=? AND item_index=-1',
      [user.id, lessonId]
    );
    const allChaptersCompleted = chapters.length > 0 && allClearedRows.length >= chapters.length;
    if (allChaptersCompleted) {
      for (const rType of ['quiz', 'practice']) {
        const hasFlag = Number((await db.get(
          'SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?',
          [user.id, lessonId, rType]
        )).n) > 0;
        if (!hasFlag) await grantPoints(user.id, lessonId, rType);
      }
    }

    const nextChapterIndex = (chapterCompleted && chapterIndex + 1 < chapters.length)
      ? chapterIndex + 1
      : null;

    return {
      ok: true,
      data: {
        unitCompleted: true,
        alreadyCompleted,
        chapterCompleted,
        chapterJustCompleted,
        unlockedNextChapter: chapterJustCompleted ? nextChapterIndex : null,
        nextUnitIndex: (!chapterCompleted && unitIndex + 1 < ch.units.length) ? unitIndex + 1 : null,
        allChaptersCompleted,
        xpEarned,
        totalPoints: await totalPoints(user.id),
      },
    };
  },

  // ---------------- PRO MAX VIP: Study Sessions (Luu gio hoc thuc te vao Neon/SQLite) ----------------
  async listStudySessions(req, user) {
    const rows = await db.all(
      `SELECT ss.id, ss.subject_id, ss.lesson_id, ss.duration_sec, ss.mode, ss.note, ss.started_at, ss.ended_at,
              s.name AS subject_name
       FROM study_sessions ss
       LEFT JOIN subjects s ON s.id = ss.subject_id
       WHERE ss.user_id=?
       ORDER BY ss.id DESC LIMIT 60`,
      [user.id]
    );
    const todayKey = vnDateKey(new Date());
    const weekAgoMs = Date.now() - 6 * 86400000;
    let todaySec = 0, weekSec = 0, totalSec = 0;
    for (const r of rows) {
      const sec = Number(r.duration_sec) || 0;
      totalSec += sec;
      const dKey = vnDateKey(r.ended_at || r.started_at);
      if (dKey === todayKey) todaySec += sec;
      const tMs = parseTsMs(r.ended_at || r.started_at);
      if (tMs >= weekAgoMs) weekSec += sec;
    }
    return { ok: true, data: { sessions: rows, todaySec, weekSec, totalSec, sessionCount: rows.length } };
  },

  async addStudySession(req, user, body) {
    const rawSec = Math.round(Number(body.duration_sec) || 0);
    if (rawSec < 10) return { ok: false, status: 400, error: 'Phiên học cần tối thiểu 10 giây.' };
    const durationSec = Math.min(43200, rawSec);
    const mode = ['pomodoro', 'deep_focus', 'exam_sim', 'manual'].includes(body.mode) ? body.mode : 'pomodoro';
    const subjectId = body.subject_id ? Number(body.subject_id) : null;
    const lessonId = body.lesson_id ? Number(body.lesson_id) : null;
    const note = body.note ? String(body.note).trim().slice(0, 220) : null;
    const endDate = new Date();
    const startDate = body.started_at ? new Date(body.started_at) : new Date(endDate.getTime() - durationSec * 1000);
    const startedIso = isNaN(startDate.getTime()) ? new Date(endDate.getTime() - durationSec * 1000).toISOString() : startDate.toISOString();
    const endedIso = endDate.toISOString();

    const r = await db.run(
      'INSERT INTO study_sessions (user_id, subject_id, lesson_id, duration_sec, mode, note, started_at, ended_at) VALUES (?,?,?,?,?,?,?,?)',
      [user.id, subjectId, lessonId, durationSec, mode, note, startedIso, endedIso]
    );
    const mins = Math.max(1, Math.round(durationSec / 60));
    const xpEarned = Math.min(120, Math.max(5, mins));
    await db.run(
      'INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,?,?)',
      [user.id, lessonId, xpEarned, 'focus']
    );
    return {
      ok: true,
      data: {
        id: Number(r.lastInsertRowid),
        duration_sec: durationSec,
        mode,
        xpEarned,
        totalPoints: await totalPoints(user.id),
      },
    };
  },

  async deleteStudySession(req, user, id) {
    await db.run('DELETE FROM study_sessions WHERE id=? AND user_id=?', [id, user.id]);
    return { ok: true, data: { deleted: true } };
  },

  // ---------------- PRO MAX VIP: Analytics, Streak & 12-Week Heatmap ----------------
  async analytics(req, user) {
    const [sessions, ptsRows, subjects, cards, pref] = await Promise.all([
      db.all(
        `SELECT ss.id, ss.subject_id, ss.lesson_id, ss.duration_sec, ss.mode, ss.note, ss.started_at, ss.ended_at,
                s.name AS subject_name
         FROM study_sessions ss LEFT JOIN subjects s ON s.id = ss.subject_id
         WHERE ss.user_id=? ORDER BY ss.id DESC`,
        [user.id]
      ),
      db.all('SELECT amount, reason, created_at FROM points WHERE user_id=?', [user.id]),
      db.all('SELECT id, name, format FROM subjects WHERE user_id=?', [user.id]),
      db.all('SELECT id, repetitions, next_review_at FROM flashcards WHERE user_id=?', [user.id]),
      db.get('SELECT daily_goal_min FROM user_prefs WHERE user_id=?', [user.id]),
    ]);

    const dailyGoalMin = Number(pref?.daily_goal_min) || 120;
    const dayMap = new Map(); // YYYY-MM-DD -> { min, xp, sessions }
    const bumpDay = (key) => {
      if (!key) return null;
      if (!dayMap.has(key)) dayMap.set(key, { min: 0, xp: 0, sessions: 0 });
      return dayMap.get(key);
    };

    let totalSec = 0;
    const subMap = new Map();
    for (const s of subjects) subMap.set(Number(s.id), { subjectId: Number(s.id), name: s.name, sec: 0, sessions: 0 });
    const uncategorized = { subjectId: 0, name: 'Tự học chung', sec: 0, sessions: 0 };

    for (const ss of sessions) {
      const sec = Number(ss.duration_sec) || 0;
      totalSec += sec;
      const d = bumpDay(vnDateKey(ss.ended_at || ss.started_at));
      if (d) { d.min += sec / 60; d.sessions += 1; }
      const sid = Number(ss.subject_id || 0);
      if (sid && subMap.has(sid)) {
        const entry = subMap.get(sid);
        entry.sec += sec;
        entry.sessions += 1;
      } else {
        uncategorized.sec += sec;
        uncategorized.sessions += 1;
      }
    }

    for (const p of ptsRows) {
      const d = bumpDay(vnDateKey(p.created_at));
      if (d) d.xp += Number(p.amount) || 0;
    }

    // Build 84-day (12 weeks) heatmap in VN timezone
    const nowVn = new Date(Date.now() + 7 * 3600000);
    const todayKey = nowVn.toISOString().slice(0, 10);
    const heatmap = [];
    for (let i = 83; i >= 0; i--) {
      const dt = new Date(nowVn.getTime() - i * 86400000);
      const key = dt.toISOString().slice(0, 10);
      const rec = dayMap.get(key) || { min: 0, xp: 0, sessions: 0 };
      const score = rec.min + rec.xp * 0.4;
      let level = 0;
      if (score >= 90) level = 4;
      else if (score >= 45) level = 3;
      else if (score >= 20) level = 2;
      else if (score > 0) level = 1;
      heatmap.push({ date: key, minutes: Math.round(rec.min), xp: rec.xp, sessions: rec.sessions, level });
    }

    // Weekly 7-day bars
    const dayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const weeklyBars = [];
    let weekMin = 0;
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(nowVn.getTime() - i * 86400000);
      const key = dt.toISOString().slice(0, 10);
      const rec = dayMap.get(key) || { min: 0, xp: 0, sessions: 0 };
      const mins = Math.round(rec.min);
      weekMin += mins;
      weeklyBars.push({
        date: key,
        label: dayNames[dt.getUTCDay()],
        minutes: mins,
        xp: rec.xp,
        isToday: i === 0,
      });
    }

    // Compute currentStreak & bestStreak
    const activeDates = Array.from(dayMap.entries())
      .filter(([, v]) => v.min > 0 || v.xp > 0)
      .map(([k]) => k)
      .sort();
    const activeSet = new Set(activeDates);

    let currentStreak = 0;
    let cursorOffset = activeSet.has(todayKey) ? 0 : 1;
    while (true) {
      const key = new Date(nowVn.getTime() - cursorOffset * 86400000).toISOString().slice(0, 10);
      if (activeSet.has(key)) {
        currentStreak++;
        cursorOffset++;
      } else break;
    }

    let bestStreak = 0;
    let run = 0;
    let prevMs = null;
    for (const k of activeDates) {
      const ms = Date.parse(k + 'T00:00:00Z');
      if (prevMs !== null && ms - prevMs === 86400000) run++;
      else run = 1;
      if (run > bestStreak) bestStreak = run;
      prevMs = ms;
    }

    const todayRec = dayMap.get(todayKey) || { min: 0, xp: 0, sessions: 0 };
    const subjectBreakdown = Array.from(subMap.values())
      .concat(uncategorized.sec > 0 ? [uncategorized] : [])
      .filter((x) => x.sec > 0)
      .sort((a, b) => b.sec - a.sec)
      .map((x) => ({
        subjectId: x.subjectId,
        name: x.name,
        minutes: Math.round(x.sec / 60),
        hours: Number((x.sec / 3600).toFixed(2)),
        sessions: x.sessions,
      }));

    const nowMs = Date.now();
    let dueCards = 0, masteredCards = 0;
    for (const c of cards) {
      if (parseTsMs(c.next_review_at) <= nowMs) dueCards++;
      if ((Number(c.repetitions) || 0) >= 3) masteredCards++;
    }

    return {
      ok: true,
      data: {
        dailyGoalMin,
        todayMin: Math.round(todayRec.min),
        weekMin,
        totalHours: Number((totalSec / 3600).toFixed(2)),
        totalMinutes: Math.round(totalSec / 60),
        totalSessions: sessions.length,
        currentStreak,
        bestStreak,
        heatmap,
        weeklyBars,
        subjectBreakdown,
        flashcardStats: { total: cards.length, due: dueCards, mastered: masteredCards },
        recentSessions: sessions.slice(0, 15),
        dbEngine: db.isPg ? 'Neon Postgres' : 'SQLite Local',
      },
    };
  },

  async updateDailyGoal(req, user, body) {
    const mins = Math.max(15, Math.min(720, Math.round(Number(body.daily_goal_min) || 120)));
    const ex = await db.get('SELECT user_id FROM user_prefs WHERE user_id=?', [user.id]);
    if (ex) {
      await db.run('UPDATE user_prefs SET daily_goal_min=?, updated_at=? WHERE user_id=?', [mins, new Date().toISOString(), user.id]);
    } else {
      await db.run('INSERT INTO user_prefs (user_id, daily_goal_min, updated_at) VALUES (?,?,?)', [user.id, mins, new Date().toISOString()]);
    }
    return { ok: true, data: { daily_goal_min: mins } };
  },

  // ---------------- PRO MAX VIP: Flashcards & SM-2 Spaced Repetition ----------------
  async listFlashcards(req, user) {
    const rows = await db.all(
      `SELECT f.*, s.name AS subject_name, l.title AS lesson_title
       FROM flashcards f
       LEFT JOIN subjects s ON s.id = f.subject_id
       LEFT JOIN lessons l ON l.id = f.lesson_id
       WHERE f.user_id=?
       ORDER BY f.id DESC`,
      [user.id]
    );
    const nowMs = Date.now();
    const cards = rows.map((r) => {
      const nextMs = parseTsMs(r.next_review_at);
      return {
        ...r,
        is_due: nextMs <= nowMs,
        is_mastered: (Number(r.repetitions) || 0) >= 3,
      };
    });
    const due = cards.filter((c) => c.is_due).length;
    const mastered = cards.filter((c) => c.is_mastered).length;
    return { ok: true, data: { cards, stats: { total: cards.length, due, mastered } } };
  },

  async addFlashcard(req, user, body) {
    const front = String(body.front || '').trim();
    const back = String(body.back || '').trim();
    const hint = body.hint ? String(body.hint).trim().slice(0, 240) : null;
    if (!front || !back) return { ok: false, status: 400, error: 'Cần nhập cả mặt trước (câu hỏi) và mặt sau (đáp án).' };
    const subjectId = body.subject_id ? Number(body.subject_id) : null;
    const lessonId = body.lesson_id ? Number(body.lesson_id) : null;
    const nowIso = new Date().toISOString();
    const r = await db.run(
      'INSERT INTO flashcards (user_id, subject_id, lesson_id, front, back, hint, next_review_at) VALUES (?,?,?,?,?,?,?)',
      [user.id, subjectId, lessonId, front.slice(0, 600), back.slice(0, 1200), hint, nowIso]
    );
    return { ok: true, data: { id: Number(r.lastInsertRowid) } };
  },

  async generateFlashcards(req, user, body) {
    const lessonId = Number(body.lesson_id);
    if (!lessonId) return { ok: false, status: 400, error: 'Chọn một bài học đã phân tích để tạo thẻ nhớ.' };
    const lesson = await db.get('SELECT * FROM lessons WHERE id=? AND user_id=?', [lessonId, user.id]);
    if (!lesson) return { ok: false, status: 404, error: 'Không tìm thấy bài học.' };
    const anaRow = await db.get(
      'SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1',
      [user.id, lessonId]
    );
    if (!anaRow) return { ok: false, status: 400, error: 'Bài học chưa có phân tích AI. Hãy phân tích trước.' };

    let parsed = {};
    try { parsed = JSON.parse(anaRow.data); } catch { parsed = {}; }

    const existing = await db.all('SELECT front FROM flashcards WHERE user_id=? AND lesson_id=?', [user.id, lessonId]);
    const existingSet = new Set(existing.map((e) => String(e.front || '').trim().toLowerCase()));

    const candidates = [];
    // 1. From chapter quizzes (highest quality Q&A)
    for (const ch of (parsed.chapters || [])) {
      const chTitle = String(ch.title || lesson.title);
      for (const q of (ch.quiz || [])) {
        if (!q.q || !Array.isArray(q.options) || !q.options[q.answer]) continue;
        candidates.push({
          front: String(q.q).trim(),
          back: String(q.options[q.answer]).trim(),
          hint: chTitle,
        });
      }
      // 2. From chapter core knowledge
      const kList = Array.isArray(ch.knowledge) ? ch.knowledge : [];
      if (kList.length) {
        candidates.push({
          front: `Những kiến thức trọng tâm của "${chTitle}" là gì?`,
          back: kList.slice(0, 4).map((k, idx) => `${idx + 1}. ${k}`).join('\n'),
          hint: lesson.title,
        });
      }
    }
    // 3. From top-level core knowledge if few cards
    if (candidates.length < 4 && Array.isArray(parsed.knowledge)) {
      parsed.knowledge.slice(0, 6).forEach((k, idx) => {
        const text = String(k || '').trim();
        const splitIdx = text.indexOf(':');
        if (splitIdx > 4 && splitIdx < 90) {
          candidates.push({
            front: text.slice(0, splitIdx).trim() + ' là gì?',
            back: text.slice(splitIdx + 1).trim(),
            hint: lesson.title,
          });
        } else if (text.length > 15) {
          candidates.push({
            front: `Ý cốt lõi #${idx + 1} trong "${lesson.title}"`,
            back: text,
            hint: lesson.title,
          });
        }
      });
    }

    let created = 0;
    const nowIso = new Date().toISOString();
    for (const c of candidates.slice(0, 24)) {
      const key = c.front.toLowerCase();
      if (existingSet.has(key)) continue;
      existingSet.add(key);
      await db.run(
        'INSERT INTO flashcards (user_id, subject_id, lesson_id, front, back, hint, next_review_at) VALUES (?,?,?,?,?,?,?)',
        [user.id, lesson.subject_id, lessonId, c.front.slice(0, 600), c.back.slice(0, 1200), c.hint ? c.hint.slice(0, 200) : null, nowIso]
      );
      created++;
    }
    return { ok: true, data: { created, totalCandidates: candidates.length } };
  },

  async reviewFlashcard(req, user, id, body) {
    const card = await db.get('SELECT * FROM flashcards WHERE id=? AND user_id=?', [id, user.id]);
    if (!card) return { ok: false, status: 404, error: 'Không tìm thấy thẻ nhớ.' };
    // Map UI 1..4 (Again, Hard, Good, Easy) -> SM-2 quality 1..5
    const qUi = Math.max(1, Math.min(4, Number(body.quality) || 3));
    const qMap = { 1: 1, 2: 3, 3: 4, 4: 5 };
    const q = qMap[qUi];

    let ef = Number(card.ease_factor) || 2.5;
    let reps = Number(card.repetitions) || 0;
    let interval = Number(card.interval_days) || 0;

    if (q < 3) {
      reps = 0;
      interval = 1;
    } else {
      if (reps === 0) interval = 1;
      else if (reps === 1) interval = 6;
      else interval = Math.max(1, Math.round(interval * ef));
      if (qUi === 2) interval = Math.max(1, Math.round(interval * 0.75));
      if (qUi === 4) interval = Math.max(2, Math.round(interval * 1.35));
      reps += 1;
    }
    ef = Math.max(1.3, Number((ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2)));
    const nextIso = new Date(Date.now() + (qUi === 1 ? 10 * 60 * 1000 : interval * 86400000)).toISOString();

    await db.run(
      'UPDATE flashcards SET ease_factor=?, interval_days=?, repetitions=?, next_review_at=? WHERE id=? AND user_id=?',
      [ef, interval, reps, nextIso, id, user.id]
    );
    const xpEarned = qUi === 1 ? 2 : 5;
    await db.run('INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,?,?)', [user.id, card.lesson_id || null, xpEarned, 'flashcard']);
    return {
      ok: true,
      data: {
        id,
        ease_factor: ef,
        interval_days: interval,
        repetitions: reps,
        next_review_at: nextIso,
        xpEarned,
        totalPoints: await totalPoints(user.id),
      },
    };
  },

  async deleteFlashcard(req, user, id) {
    await db.run('DELETE FROM flashcards WHERE id=? AND user_id=?', [id, user.id]);
    return { ok: true, data: { deleted: true } };
  },

  // ---------------- PRO MAX VIP: AI Tutor Socratic Chat ----------------
  async listTutorMessages(req, user) {
    const messages = await db.all(
      'SELECT id, subject_id, lesson_id, role, content, engine, created_at FROM tutor_messages WHERE user_id=? ORDER BY id DESC LIMIT 40',
      [user.id]
    );
    return { ok: true, data: { messages: messages.reverse() } };
  },

  async askTutor(req, user, body) {
    const message = String(body.message || '').trim();
    if (!message) return { ok: false, status: 400, error: 'Hãy nhập câu hỏi cho Gia sư AI.' };
    const subjectId = body.subject_id ? Number(body.subject_id) : null;
    const lessonId = body.lesson_id ? Number(body.lesson_id) : null;

    let contextParts = [];
    let lessonTitle = '';
    let lessonContent = '';
    if (subjectId) {
      const sub = await db.get('SELECT name, format, aim_score, exam_date FROM subjects WHERE id=? AND user_id=?', [subjectId, user.id]);
      if (sub) {
        contextParts.push(`Môn học: ${sub.name} (Hình thức: ${sub.format}, Mục tiêu: ${sub.aim_score || 'chưa đặt'}/10, Ngày thi: ${sub.exam_date || 'chưa đặt'})`);
      }
    }
    if (lessonId) {
      const lesson = await db.get('SELECT title, content FROM lessons WHERE id=? AND user_id=?', [lessonId, user.id]);
      if (lesson) {
        lessonTitle = lesson.title;
        lessonContent = String(lesson.content || '').slice(0, 6000);
        contextParts.push(`Bài học đang ôn: ${lesson.title}\nTrích đoạn tài liệu:\n${lessonContent}`);
      }
      const ana = await db.get('SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1', [user.id, lessonId]);
      if (ana) {
        try {
          const parsed = JSON.parse(ana.data);
          if (Array.isArray(parsed.knowledge) && parsed.knowledge.length) {
            contextParts.push('Kiến thức cốt lõi đã rút gọn:\n- ' + parsed.knowledge.slice(0, 8).join('\n- '));
          }
        } catch {}
      }
    }

    const recentHistory = await db.all(
      'SELECT role, content FROM tutor_messages WHERE user_id=? ORDER BY id DESC LIMIT 8',
      [user.id]
    );
    const history = recentHistory.reverse();

    const uRes = await db.run(
      'INSERT INTO tutor_messages (user_id, subject_id, lesson_id, role, content) VALUES (?,?,?,?,?)',
      [user.id, subjectId, lessonId, 'user', message.slice(0, 2000)]
    );

    const { reply, engine } = await callTutorAI(message, contextParts.join('\n\n'), history, { lessonTitle, lessonContent });

    const aRes = await db.run(
      'INSERT INTO tutor_messages (user_id, subject_id, lesson_id, role, content, engine) VALUES (?,?,?,?,?,?)',
      [user.id, subjectId, lessonId, 'assistant', reply, engine]
    );
    await db.run('INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,?,?)', [user.id, lessonId, 3, 'tutor']);

    return {
      ok: true,
      data: {
        userMsgId: Number(uRes.lastInsertRowid),
        aiMsgId: Number(aRes.lastInsertRowid),
        reply,
        engine,
        totalPoints: await totalPoints(user.id),
      },
    };
  },

  async clearTutorMessages(req, user) {
    await db.run('DELETE FROM tutor_messages WHERE user_id=?', [user.id]);
    return { ok: true, data: { cleared: true } };
  },

  // ---------------- PRO MAX: Tự luận & AI Chấm bài (Làm trực tiếp / Nộp file / Ảnh viết tay) ----------------
  async listEssays(req, user) {
    const rows = await db.all(
      `SELECT e.id, e.subject_id, e.lesson_id, e.prompt, e.rubric, e.answer_text, e.file_name,
              e.submission_mode, e.score, e.max_score, e.grade_json, e.engine, e.created_at,
              s.name AS subject_name, l.title AS lesson_title
       FROM essay_submissions e
       LEFT JOIN subjects s ON s.id = e.subject_id
       LEFT JOIN lessons l ON l.id = e.lesson_id
       WHERE e.user_id=?
       ORDER BY e.id DESC LIMIT 40`,
      [user.id]
    );
    const items = rows.map((r) => {
      let grade = {};
      try { grade = JSON.parse(r.grade_json || '{}'); } catch {}
      return { ...r, score: Number(r.score) || 0, max_score: Number(r.max_score) || 10, grade };
    });
    const count = items.length;
    const avgScore = count ? Number((items.reduce((a, b) => a + b.score, 0) / count).toFixed(2)) : 0;
    const bestScore = count ? Math.max(...items.map((x) => x.score)) : 0;
    return { ok: true, data: { items, stats: { count, avgScore, bestScore } } };
  },

  async deleteEssay(req, user, id) {
    await db.run('DELETE FROM essay_submissions WHERE id=? AND user_id=?', [id, user.id]);
    return { ok: true, data: { deleted: true } };
  },

  async generateEssayPrompt(req, user, body) {
    const subjectId = body.subject_id ? Number(body.subject_id) : null;
    const lessonId = body.lesson_id ? Number(body.lesson_id) : null;
    const difficulty = ['easy', 'medium', 'hard', 'exam'].includes(body.difficulty) ? body.difficulty : 'medium';
    const customTopic = String(body.topic || '').trim().slice(0, 300);

    let sub = null;
    let lesson = null;
    let anaData = null;
    if (lessonId) {
      lesson = await db.get('SELECT * FROM lessons WHERE id=? AND user_id=?', [lessonId, user.id]);
      if (lesson && !subjectId) sub = await db.get('SELECT * FROM subjects WHERE id=? AND user_id=?', [lesson.subject_id, user.id]);
      const ana = await db.get('SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1', [user.id, lessonId]);
      if (ana) { try { anaData = JSON.parse(ana.data); } catch {} }
    }
    if (subjectId && !sub) {
      sub = await db.get('SELECT * FROM subjects WHERE id=? AND user_id=?', [subjectId, user.id]);
    }

    const result = await callEssayPromptAI({ subject: sub, lesson, anaData, difficulty, customTopic });
    return { ok: true, data: result };
  },

  async gradeEssay(req, user, body) {
    const prompt = String(body.prompt || '').trim();
    const rubric = String(body.rubric || '').trim().slice(0, 2000);
    const answerText = String(body.answer_text || '').trim();
    const fileName = body.file_name ? String(body.file_name).trim().slice(0, 180) : null;
    const submissionMode = ['editor', 'file', 'image', 'hybrid'].includes(body.submission_mode) ? body.submission_mode : 'editor';
    const imageDataUrl = typeof body.image_data_url === 'string' && body.image_data_url.startsWith('data:image/')
      ? body.image_data_url
      : null;

    if (!prompt) {
      return { ok: false, status: 400, error: 'Hãy nhập hoặc chọn đề bài tự luận trước khi chấm.' };
    }
    if (!answerText && !imageDataUrl) {
      return { ok: false, status: 400, error: 'Hãy viết bài làm trực tiếp hoặc tải lên file / ảnh bài làm để AI chấm.' };
    }
    if (imageDataUrl && imageDataUrl.length > 6_000_000) {
      return { ok: false, status: 400, error: 'Ảnh bài làm quá lớn (>4MB). Hãy chọn ảnh nhẹ hơn hoặc nén lại.' };
    }

    const subjectId = body.subject_id ? Number(body.subject_id) : null;
    const lessonId = body.lesson_id ? Number(body.lesson_id) : null;

    let sub = null;
    let lesson = null;
    let anaData = null;
    if (lessonId) {
      lesson = await db.get('SELECT * FROM lessons WHERE id=? AND user_id=?', [lessonId, user.id]);
      if (lesson && !subjectId) sub = await db.get('SELECT * FROM subjects WHERE id=? AND user_id=?', [lesson.subject_id, user.id]);
      const ana = await db.get('SELECT data FROM analyses WHERE user_id=? AND lesson_id=? ORDER BY id DESC LIMIT 1', [user.id, lessonId]);
      if (ana) { try { anaData = JSON.parse(ana.data); } catch {} }
    }
    if (subjectId && !sub) {
      sub = await db.get('SELECT * FROM subjects WHERE id=? AND user_id=?', [subjectId, user.id]);
    }

    const { grade, engine } = await callEssayGraderAI({
      prompt,
      rubric,
      answerText: answerText.slice(0, 35000),
      imageDataUrl,
      subject: sub,
      lesson,
      anaData,
    });

    const finalScore = Number(grade.score) || 0;
    const maxScore = Number(grade.maxScore) || 10;
    const storedAnswer = answerText
      ? answerText.slice(0, 20000)
      : (grade.extractedText ? `[Trích từ ảnh bài làm]\n${grade.extractedText}` : '[Bài làm nộp bằng ảnh]');

    const ins = await db.run(
      `INSERT INTO essay_submissions
       (user_id, subject_id, lesson_id, prompt, rubric, answer_text, file_name, submission_mode, score, max_score, grade_json, engine)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        user.id,
        sub?.id || subjectId || null,
        lesson?.id || lessonId || null,
        prompt.slice(0, 4000),
        rubric || null,
        storedAnswer,
        fileName,
        submissionMode,
        finalScore,
        maxScore,
        JSON.stringify(grade),
        engine,
      ]
    );

    const xpEarned = Math.max(15, Math.min(40, Math.round(finalScore * 3.5 + 5)));
    await db.run(
      'INSERT INTO points (user_id, lesson_id, amount, reason) VALUES (?,?,?,?)',
      [user.id, lesson?.id || lessonId || null, xpEarned, 'essay']
    );

    if (lesson?.id || lessonId) {
      const lid = lesson?.id || lessonId;
      const hasPrac = Number((await db.get(
        'SELECT COUNT(*) n FROM points WHERE user_id=? AND lesson_id=? AND reason=?',
        [user.id, lid, 'practice']
      )).n) > 0;
      if (!hasPrac) await grantPoints(user.id, lid, 'practice');
    }

    return {
      ok: true,
      data: {
        id: Number(ins.lastInsertRowid),
        score: finalScore,
        maxScore,
        grade,
        engine,
        xpEarned,
        totalPoints: await totalPoints(user.id),
      },
    };
  },
};

// ---------------- Helpers cho Analytics & AI Tutor ----------------
function parseTsMs(val) {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) && !s.includes('T')) {
    return Date.parse(s.replace(' ', 'T') + 'Z') || 0;
  }
  return Date.parse(s) || 0;
}

function vnDateKey(val) {
  const ms = parseTsMs(val);
  if (!ms) return '';
  return new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
}

async function callTutorAI(userMessage, contextText, history, fallbackMeta) {
  const systemPrompt =
    'Bạn là Gia sư AI thông minh của StudyAgent (phong cách ngắn gọn, sắc nét, giải thích trực quan bằng tiếng Việt, dùng gạch đầu dòng rõ ràng). ' +
    'Hãy hướng dẫn học sinh hiểu bản chất vấn đề, đưa ví dụ cụ thể và gợi ý 1 câu hỏi kiểm tra nhanh ở cuối khi phù hợp.' +
    (contextText ? '\n\n--- NGỮ CẢNH BÀI HỌC ---\n' + contextText : '');

  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: String(h.content || '').slice(0, 1200) })),
    { role: 'user', content: userMessage },
  ];

  // Try providers in same priority order: DeepSeek -> Groq -> OpenAI -> OpenRouter -> Claude -> Gemini -> Local
  const tryOpenAICompat = async (url, key, model, extraHeaders = {}) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify({ model, messages, temperature: 0.45, max_tokens: 1100 }),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || '';
  };

  if (deepseekKey()) {
    try {
      const m = envKey('DEEPSEEK_MODEL') || 'deepseek-chat';
      const reply = await tryOpenAICompat('https://api.deepseek.com/chat/completions', deepseekKey(), m);
      if (reply) return { reply, engine: 'deepseek:' + m };
    } catch {}
  }
  if (envKey('GROQ_API_KEY')) {
    try {
      const m = envKey('GROQ_MODEL') || 'llama-3.3-70b-versatile';
      const reply = await tryOpenAICompat('https://api.groq.com/openai/v1/chat/completions', envKey('GROQ_API_KEY'), m);
      if (reply) return { reply, engine: 'groq:' + m };
    } catch {}
  }
  if (envKey('OPENAI_API_KEY')) {
    try {
      const m = envKey('OPENAI_MODEL') || 'gpt-4o-mini';
      const reply = await tryOpenAICompat('https://api.openai.com/v1/chat/completions', envKey('OPENAI_API_KEY'), m);
      if (reply) return { reply, engine: 'openai:' + m };
    } catch {}
  }
  if (envKey('OPENROUTER_API_KEY')) {
    try {
      const m = envKey('OPENROUTER_MODEL') || 'meta-llama/llama-3.3-70b-instruct:free';
      const reply = await tryOpenAICompat('https://openrouter.ai/api/v1/chat/completions', envKey('OPENROUTER_API_KEY'), m, { 'X-Title': 'Study-Agent' });
      if (reply) return { reply, engine: 'openrouter' };
    } catch {}
  }
  if (envKey('ANTHROPIC_API_KEY')) {
    try {
      const m = envKey('ANTHROPIC_MODEL') || 'claude-3-5-haiku-latest';
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': envKey('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: m, max_tokens: 1100, system: systemPrompt, messages: messages.slice(1) }),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        const data = await res.json();
        const reply = (data.content || []).map((c) => c.text || '').join('').trim();
        if (reply) return { reply, engine: 'claude' };
      }
    } catch {}
  }

  // Smart contextual local fallback
  const terms = userMessage.toLowerCase().split(/[\s,.;:!?()]+/).filter((w) => w.length >= 3);
  const src = String(fallbackMeta?.lessonContent || '');
  const sentences = src.split(/(?<=[.!?\n])\s+/).map((s) => s.trim()).filter((s) => s.length > 20);
  const matched = sentences
    .map((s) => ({ s, score: terms.reduce((acc, t) => acc + (s.toLowerCase().includes(t) ? 1 : 0), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.s);

  if (matched.length) {
    return {
      engine: 'local',
      reply:
        `**Gợi ý nhanh từ bài "${fallbackMeta.lessonTitle}" (Chế độ cục bộ):**\n\n` +
        matched.map((m, i) => `- **Ý ${i + 1}:** ${m}`).join('\n') +
        '\n\n💡 *Mẹo:* Hãy thử tự diễn giải lại các ý trên bằng ngôn từ của riêng bạn, hoặc thêm `GROQ_API_KEY` / `DEEPSEEK_API_KEY` để Gia sư AI phân tích sâu hơn.',
    };
  }
  return {
    engine: 'local',
    reply:
      `Mình đã nhận câu hỏi: **"${userMessage}"**.\n\n` +
      '- **Bước 1:** Xác định khái niệm cốt lõi và điều kiện áp dụng trong bài học.\n' +
      '- **Bước 2:** Tách bài toán thành 2–3 ý nhỏ rồi kiểm tra lại với bộ **Thẻ nhớ (Flashcards)** hoặc **Màn chơi**.\n' +
      '- **Bước 3:** Chọn cụ thể một **Bài học** ở thanh chọn phía trên để mình trích dẫn đúng nội dung tài liệu của bạn.\n\n' +
      '*(Hiện đang chạy chế độ cục bộ — cấu hình `GROQ_API_KEY` hoặc `DEEPSEEK_API_KEY` để mở khóa hội thoại AI đầy đủ.)*',
  };
}

// ---------------- Helpers cho Tự luận & AI Chấm bài ----------------
function parseImageDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], base64: m[2] };
}

function gradeLabelFromScore(score, maxScore = 10) {
  const pct = maxScore > 0 ? (score / maxScore) * 10 : 0;
  if (pct >= 9.0) return 'Xuất sắc';
  if (pct >= 8.0) return 'Giỏi';
  if (pct >= 6.5) return 'Khá';
  if (pct >= 5.0) return 'Trung bình';
  return 'Cần cố gắng';
}

function normalizeEssayGrade(raw) {
  const maxScore = Math.max(1, Number(raw?.maxScore) || 10);
  const criteria = (Array.isArray(raw?.criteria) ? raw.criteria : [])
    .map((c) => {
      const mx = Math.max(0.5, Number(c?.max) || 2.5);
      const sc = Math.max(0, Math.min(mx, Number(c?.score) || 0));
      return {
        name: String(c?.name || 'Tiêu chí'),
        score: Number(sc.toFixed(2)),
        max: Number(mx.toFixed(2)),
        comment: String(c?.comment || ''),
      };
    })
    .filter((c) => c.name);

  let score = Number(raw?.score);
  if (!Number.isFinite(score)) {
    score = criteria.length ? criteria.reduce((a, c) => a + c.score, 0) : 0;
  }
  score = Number(Math.max(0, Math.min(maxScore, score)).toFixed(2));

  return {
    score,
    maxScore,
    gradeLabel: String(raw?.gradeLabel || gradeLabelFromScore(score, maxScore)),
    summary: String(raw?.summary || 'AI đã hoàn tất chấm bài tự luận của bạn.'),
    extractedText: raw?.extractedText ? String(raw.extractedText).slice(0, 4000) : '',
    criteria: criteria.length ? criteria : [
      { name: 'Độ chính xác kiến thức', score: Number((score * 0.4).toFixed(2)), max: 4, comment: 'Đánh giá dựa trên độ đúng kiến thức.' },
      { name: 'Đầy đủ ý trọng tâm', score: Number((score * 0.3).toFixed(2)), max: 3, comment: 'Mức độ bao phủ yêu cầu đề bài.' },
      { name: 'Lập luận & dẫn chứng', score: Number((score * 0.2).toFixed(2)), max: 2, comment: 'Cách triển khai và minh họa.' },
      { name: 'Trình bày & vận dụng', score: Number((score * 0.1).toFixed(2)), max: 1, comment: 'Bố cục rõ ràng, mạch lạc.' },
    ],
    strengths: Array.isArray(raw?.strengths) ? raw.strengths.map(String).filter(Boolean).slice(0, 6) : [],
    weaknesses: Array.isArray(raw?.weaknesses) ? raw.weaknesses.map(String).filter(Boolean).slice(0, 6) : [],
    suggestions: Array.isArray(raw?.suggestions) ? raw.suggestions.map(String).filter(Boolean).slice(0, 6) : [],
    modelAnswer: String(raw?.modelAnswer || ''),
  };
}

async function callJsonAI(systemPrompt, userPrompt, { imageDataUrl = null, maxTokens = 2400 } = {}) {
  const img = imageDataUrl ? parseImageDataUrl(imageDataUrl) : null;

  const tryOpenAICompat = async (url, key, model, extraHeaders = {}, supportImage = false) => {
    const userContent = (img && supportImage)
      ? [
          { type: 'text', text: userPrompt },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ]
      : userPrompt;
    const bodyObj = {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
      temperature: 0.3,
      max_tokens: maxTokens,
    };
    if (!img || !supportImage) bodyObj.response_format = { type: 'json_object' };
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify(bodyObj),
      signal: AbortSignal.timeout(40000),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + (await res.text()).slice(0, 160));
    const data = await res.json();
    const raw = data.choices?.[0]?.message?.content || '';
    return parseAiJson(raw, model);
  };

  const tryGemini = async () => {
    const keys = geminiKeys();
    if (!keys.length) throw new Error('No GEMINI_API_KEY');
    const preferred = envKey('GEMINI_MODEL');
    const models = [...new Set([
      ...(preferred ? preferred.split(/[\s,;]+/).filter(Boolean) : []),
      'gemini-2.5-flash',
      'gemini-flash-latest',
      'gemini-flash-lite-latest',
    ])];
    const parts = [{ text: userPrompt }];
    if (img) parts.push({ inline_data: { mime_type: img.mimeType, data: img.base64 } });
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
    });
    let lastErr = null;
    for (const key of keys) {
      for (const model of models) {
        try {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
            body,
            signal: AbortSignal.timeout(35000),
          });
          if (!res.ok) {
            lastErr = new Error(`Gemini (${model}) HTTP ${res.status}`);
            continue;
          }
          const data = await res.json();
          const raw = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
          return { parsed: parseAiJson(raw, 'Gemini'), engine: 'gemini:' + model };
        } catch (e) {
          lastErr = e;
        }
      }
    }
    throw lastErr || new Error('Gemini failed');
  };

  const tryClaude = async () => {
    const key = envKey('ANTHROPIC_API_KEY');
    if (!key) throw new Error('No ANTHROPIC_API_KEY');
    const model = envKey('ANTHROPIC_MODEL') || 'claude-3-5-sonnet-latest';
    const content = img
      ? [
          { type: 'image', source: { type: 'base64', media_type: img.mimeType, data: img.base64 } },
          { type: 'text', text: userPrompt },
        ]
      : userPrompt;
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: maxTokens, system: systemPrompt, messages: [{ role: 'user', content }] }),
      signal: AbortSignal.timeout(40000),
    });
    if (!res.ok) throw new Error('Claude HTTP ' + res.status);
    const data = await res.json();
    const raw = (data.content || []).map((c) => c.text || '').join('');
    return { parsed: parseAiJson(raw, 'Claude'), engine: 'claude' };
  };

  const providers = [];
  if (img) {
    // Vision-capable providers first when grading handwritten/image submissions
    if (geminiKey()) providers.push({ name: 'Gemini', fn: tryGemini });
    if (envKey('OPENAI_API_KEY')) {
      const m = envKey('OPENAI_MODEL') || 'gpt-4o-mini';
      providers.push({ name: 'OpenAI', fn: async () => ({ parsed: await tryOpenAICompat('https://api.openai.com/v1/chat/completions', envKey('OPENAI_API_KEY'), m, {}, true), engine: 'openai:' + m }) });
    }
    if (envKey('ANTHROPIC_API_KEY')) providers.push({ name: 'Claude', fn: tryClaude });
    if (envKey('GROQ_API_KEY')) {
      const m = 'meta-llama/llama-4-scout-17b-16e-instruct';
      providers.push({ name: 'GroqVision', fn: async () => ({ parsed: await tryOpenAICompat('https://api.groq.com/openai/v1/chat/completions', envKey('GROQ_API_KEY'), m, {}, true), engine: 'groq:' + m }) });
    }
    if (envKey('OPENROUTER_API_KEY')) {
      const m = envKey('OPENROUTER_MODEL') || 'google/gemini-2.0-flash-exp:free';
      providers.push({ name: 'OpenRouter', fn: async () => ({ parsed: await tryOpenAICompat('https://openrouter.ai/api/v1/chat/completions', envKey('OPENROUTER_API_KEY'), m, { 'X-Title': 'Study-Agent' }, true), engine: 'openrouter' }) });
    }
  } else {
    if (deepseekKey()) {
      const m = envKey('DEEPSEEK_MODEL') || 'deepseek-chat';
      providers.push({ name: 'DeepSeek', fn: async () => ({ parsed: await tryOpenAICompat('https://api.deepseek.com/chat/completions', deepseekKey(), m), engine: 'deepseek:' + m }) });
    }
    if (envKey('GROQ_API_KEY')) {
      const m = envKey('GROQ_MODEL') || 'llama-3.3-70b-versatile';
      providers.push({ name: 'Groq', fn: async () => ({ parsed: await tryOpenAICompat('https://api.groq.com/openai/v1/chat/completions', envKey('GROQ_API_KEY'), m), engine: 'groq:' + m }) });
    }
    if (envKey('OPENAI_API_KEY')) {
      const m = envKey('OPENAI_MODEL') || 'gpt-4o-mini';
      providers.push({ name: 'OpenAI', fn: async () => ({ parsed: await tryOpenAICompat('https://api.openai.com/v1/chat/completions', envKey('OPENAI_API_KEY'), m), engine: 'openai:' + m }) });
    }
    if (envKey('OLLAMA_BASE')) {
      const m = envKey('OLLAMA_MODEL') || 'qwen2.5:7b';
      providers.push({
        name: 'Ollama',
        fn: async () => {
          const res = await fetch(`${envKey('OLLAMA_BASE').replace(/\/$/, '')}/api/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: m, prompt: systemPrompt + '\n\n' + userPrompt, format: 'json', stream: false }),
          });
          if (!res.ok) throw new Error('Ollama HTTP ' + res.status);
          const data = await res.json();
          return { parsed: parseAiJson(data.response || '', 'Ollama'), engine: 'ollama' };
        },
      });
    }
    if (envKey('OPENROUTER_API_KEY')) {
      const m = envKey('OPENROUTER_MODEL') || 'meta-llama/llama-3.3-70b-instruct:free';
      providers.push({ name: 'OpenRouter', fn: async () => ({ parsed: await tryOpenAICompat('https://openrouter.ai/api/v1/chat/completions', envKey('OPENROUTER_API_KEY'), m, { 'X-Title': 'Study-Agent' }), engine: 'openrouter' }) });
    }
    if (envKey('ANTHROPIC_API_KEY')) providers.push({ name: 'Claude', fn: tryClaude });
    if (geminiKey()) providers.push({ name: 'Gemini', fn: tryGemini });
  }

  for (const p of providers) {
    try {
      return await p.fn();
    } catch (e) {
      console.log(`[ESSAY-FALLBACK][${p.name}]`, e.message);
    }
  }
  return null;
}

async function callEssayPromptAI({ subject, lesson, anaData, difficulty, customTopic }) {
  const diffLabel = {
    easy: 'Cơ bản (nắm chắc khái niệm, trình bày mạch lạc)',
    medium: 'Trung bình – Khá (phân tích, so sánh và lấy ví dụ)',
    hard: 'Nâng cao – Vận dụng cao (liên hệ thực tiễn, phản biện sâu)',
    exam: 'Đề thi học kỳ chuẩn (cấu trúc nhiều ý rõ ràng như đề thi thật)',
  }[difficulty] || 'Trung bình – Khá';

  const ctx = [];
  if (subject) ctx.push(`Môn học: ${subject.name} (Mục tiêu: ${subject.aim_score || 8}/10)`);
  if (lesson) {
    ctx.push(`Bài học: ${lesson.title}`);
    if (lesson.content) ctx.push(`Nội dung giáo trình:\n${String(lesson.content).slice(0, 7000)}`);
  }
  if (anaData?.knowledge?.length) {
    ctx.push('Kiến thức trọng tâm:\n- ' + anaData.knowledge.slice(0, 8).join('\n- '));
  }
  if (customTopic) ctx.push(`Chủ đề học sinh yêu cầu thêm: ${customTopic}`);

  const sys = 'Bạn là giảng viên ra đề tự luận ôn thi. Luôn trả về CHÍNH XÁC một JSON hợp lệ bằng tiếng Việt, không kèm văn bản ngoài JSON.';
  const usr =
    `Hãy tạo 1 đề bài tự luận mức độ "${diffLabel}" bám sát ngữ cảnh bên dưới.\n` +
    `Trả về JSON có các trường:\n` +
    `- title: tên đề ngắn gọn\n` +
    `- prompt: nội dung đề bài tự luận chi tiết, rõ yêu cầu (có thể chia ý a, b, c)\n` +
    `- suggestedMinutes: số phút gợi ý (15, 20, 30 hoặc 45)\n` +
    `- rubric: mảng 4 tiêu chí chấm điểm tổng 10 điểm, mỗi tiêu chí {name, max, desc}\n` +
    `- keyPoints: mảng 3-5 ý cốt lõi bắt buộc phải có trong bài làm.\n\n` +
    (ctx.length ? ctx.join('\n\n') : 'Tạo đề tự luận mẫu về phương pháp học tập chủ động và tư duy phản biện.');

  const res = await callJsonAI(sys, usr, { maxTokens: 1600 });
  if (res?.parsed?.prompt) {
    const p = res.parsed;
    const rubricArr = Array.isArray(p.rubric) && p.rubric.length ? p.rubric : [
      { name: 'Độ chính xác kiến thức', max: 4, desc: 'Nêu đúng khái niệm, định lý, bản chất.' },
      { name: 'Đầy đủ ý trọng tâm', max: 3, desc: 'Bao phủ đủ các ý đề bài yêu cầu.' },
      { name: 'Lập luận & dẫn chứng', max: 2, desc: 'Phân tích logic, có ví dụ minh họa.' },
      { name: 'Trình bày & vận dụng', max: 1, desc: 'Bố cục rõ ràng, mở rộng hợp lý.' },
    ];
    return {
      title: String(p.title || 'Đề tự luận luyện tập'),
      prompt: String(p.prompt),
      suggestedMinutes: Math.max(10, Math.min(90, Number(p.suggestedMinutes) || 25)),
      rubric: rubricArr,
      keyPoints: Array.isArray(p.keyPoints) ? p.keyPoints.map(String) : [],
      engine: res.engine,
    };
  }

  // Local fallback prompt generator
  const baseTitle = lesson?.title || customTopic || subject?.name || 'Bài học trọng tâm';
  const kList = Array.isArray(anaData?.knowledge) && anaData.knowledge.length
    ? anaData.knowledge.slice(0, 4)
    : ['Khái niệm cốt lõi và bản chất vấn đề', 'Phân tích cơ chế / công thức / quy trình', 'Ví dụ thực tế minh họa và liên hệ vận dụng'];
  return {
    title: `Đề tự luận: ${baseTitle}`,
    prompt:
      `Dựa trên nội dung "${baseTitle}", hãy trình bày bài tự luận hoàn chỉnh trả lời các yêu cầu sau:\n` +
      `1. Trình bày và giải thích các khái niệm, nguyên lý cốt lõi của bài.\n` +
      `2. Phân tích mối liên hệ giữa các ý trọng tâm và cho ít nhất 1 ví dụ cụ thể minh họa.\n` +
      `3. Nêu những lỗi thường gặp hoặc ứng dụng thực tế liên quan.`,
    suggestedMinutes: 25,
    rubric: [
      { name: 'Độ chính xác kiến thức', max: 4, desc: 'Đúng định nghĩa, nguyên lý, không sai bản chất.' },
      { name: 'Đầy đủ ý trọng tâm', max: 3, desc: 'Trả lời đủ cả 3 yêu cầu của đề.' },
      { name: 'Lập luận & dẫn chứng', max: 2, desc: 'Lập luận chặt chẽ, có ví dụ rõ ràng.' },
      { name: 'Trình bày & vận dụng', max: 1, desc: 'Mạch lạc, rõ bố cục mở - thân - kết.' },
    ],
    keyPoints: kList,
    engine: 'local',
  };
}

function localGradeEssay({ prompt, answerText, imageDataUrl, anaData, lesson }) {
  if (!answerText && imageDataUrl) {
    return {
      engine: 'local',
      grade: normalizeEssayGrade({
        score: 0,
        maxScore: 10,
        gradeLabel: 'Cần AI Vision',
        summary: 'Bạn đã nộp bài bằng ảnh chụp, nhưng server hiện chưa cấu hình API key AI có thị giác (Gemini / OpenAI / Claude / Groq Vision) nên chế độ cục bộ chưa thể đọc chữ trên ảnh.',
        criteria: [
          { name: 'Độ chính xác kiến thức', score: 0, max: 4, comment: 'Chưa đọc được nội dung ảnh ở chế độ local.' },
          { name: 'Đầy đủ ý trọng tâm', score: 0, max: 3, comment: 'Hãy cấu hình GEMINI_API_KEY hoặc OPENAI_API_KEY, hoặc tải file .docx/.pdf/.txt.' },
          { name: 'Lập luận & dẫn chứng', score: 0, max: 2, comment: 'Chưa có văn bản để phân tích.' },
          { name: 'Trình bày & vận dụng', score: 0, max: 1, comment: 'Chưa có văn bản để phân tích.' },
        ],
        strengths: ['Đã nộp ảnh bài làm thành công.'],
        weaknesses: ['Chế độ cục bộ (local) chỉ chấm được văn bản (.txt, .md, .docx, .pdf có text hoặc viết trực tiếp).'],
        suggestions: ['Thêm GEMINI_API_KEY (miễn phí) để AI đọc chữ viết tay và chấm ảnh tự động, hoặc gõ / tải file văn bản vào ô bài làm.'],
        modelAnswer: '',
      }),
    };
  }

  const words = String(answerText || '').trim().split(/\s+/).filter(Boolean);
  const wc = words.length;
  const paragraphs = String(answerText || '').split(/\n\s*\n/).filter((p) => p.trim().length > 10).length;

  // Keyword overlap against prompt + lesson/analysis knowledge
  const refText = [
    prompt,
    ...(anaData?.knowledge || []),
    String(lesson?.content || '').slice(0, 4000),
  ].join(' ').toLowerCase();
  const stop = new Set(['của', 'và', 'các', 'những', 'được', 'trong', 'một', 'cho', 'với', 'khi', 'như', 'này', 'theo', 'trên', 'dưới', 'hãy', 'trình', 'bày', 'phân', 'tích', 'bài', 'học']);
  const refTerms = [...new Set(refText.split(/[^a-z0-9à-ỹđ]+/).filter((w) => w.length >= 4 && !stop.has(w)))].slice(0, 60);
  const ansLower = String(answerText || '').toLowerCase();
  const matchedTerms = refTerms.filter((t) => ansLower.includes(t));
  const overlapRatio = refTerms.length ? Math.min(1, matchedTerms.length / Math.min(16, refTerms.length)) : 0.5;

  const lengthScore = wc >= 250 ? 1 : wc >= 140 ? 0.85 : wc >= 70 ? 0.65 : wc >= 30 ? 0.45 : 0.25;
  const structScore = paragraphs >= 3 ? 1 : paragraphs >= 2 ? 0.75 : 0.5;

  const c1 = Number((4 * (0.35 + 0.65 * overlapRatio)).toFixed(2));
  const c2 = Number((3 * (0.3 + 0.7 * ((overlapRatio + lengthScore) / 2))).toFixed(2));
  const c3 = Number((2 * lengthScore).toFixed(2));
  const c4 = Number((1 * structScore).toFixed(2));
  const total = Number(Math.min(9.5, c1 + c2 + c3 + c4).toFixed(2));

  return {
    engine: 'local',
    grade: normalizeEssayGrade({
      score: total,
      maxScore: 10,
      summary: `Bài làm dài ${wc} từ (${paragraphs} đoạn), khớp ${matchedTerms.length} thuật ngữ trọng tâm với đề/bài học. (Đang chấm ở chế độ ước lượng cục bộ — thêm API key AI để nhận xét chuyên sâu theo từng câu.)`,
      criteria: [
        { name: 'Độ chính xác kiến thức', score: c1, max: 4, comment: `Bám sát ${Math.round(overlapRatio * 100)}% từ khóa cốt lõi của đề và giáo trình.` },
        { name: 'Đầy đủ ý trọng tâm', score: c2, max: 3, comment: wc >= 140 ? 'Độ sâu nội dung tương đối đầy đủ.' : 'Bài còn khá ngắn, nên triển khai thêm chi tiết.' },
        { name: 'Lập luận & dẫn chứng', score: c3, max: 2, comment: 'Nên bổ sung thêm ví dụ thực tế hoặc công thức minh họa để ghi điểm tối đa.' },
        { name: 'Trình bày & vận dụng', score: c4, max: 1, comment: paragraphs >= 3 ? 'Chia đoạn rõ ràng, dễ theo dõi.' : 'Nên tách thành các ý/đoạn rõ ràng hơn.' },
      ],
      strengths: [
        wc >= 100 ? `Dung lượng bài viết tốt (${wc} từ).` : 'Đã đi thẳng vào trọng tâm câu hỏi.',
        matchedTerms.length ? `Có sử dụng các thuật ngữ chính xác: ${matchedTerms.slice(0, 5).join(', ')}.` : 'Trình bày câu chữ rõ ràng.',
      ],
      weaknesses: [
        wc < 120 ? 'Bài làm còn ngắn so với yêu cầu một bài tự luận hoàn chỉnh.' : 'Cần kiểm tra lại chiều sâu dẫn chứng ở từng luận điểm.',
        'Chế độ cục bộ chỉ ước lượng dựa trên cấu trúc & từ khóa (chưa kiểm chứng logic sâu như AI thật).',
      ],
      suggestions: [
        'Chia bài làm rõ theo từng ý của đề (Mở ý -> Giải thích -> Ví dụ -> Kết luận).',
        'Cấu hình DEEPSEEK_API_KEY, GROQ_API_KEY hoặc GEMINI_API_KEY để AI chấm chính xác từng luận điểm và viết bài mẫu.',
      ],
      modelAnswer: (anaData?.knowledge || []).length
        ? 'Các ý chính cần có trong bài mẫu:\n' + anaData.knowledge.slice(0, 5).map((k, i) => `${i + 1}. ${k}`).join('\n')
        : 'Hãy đảm bảo bài làm có đủ 3 phần: (1) Định nghĩa/bản chất, (2) Phân tích các ý chính kèm ví dụ, (3) Kết luận/vận dụng.',
    }),
  };
}

async function callEssayGraderAI({ prompt, rubric, answerText, imageDataUrl, subject, lesson, anaData }) {
  const ctx = [];
  if (subject) ctx.push(`Môn học: ${subject.name} (Mục tiêu điểm của học sinh: ${subject.aim_score || 8}/10)`);
  if (lesson) {
    ctx.push(`Bài học tham chiếu: ${lesson.title}`);
    if (lesson.content) ctx.push(`Trích đoạn giáo trình gốc để đối chiếu độ chính xác:\n${String(lesson.content).slice(0, 6500)}`);
  }
  if (anaData?.knowledge?.length) {
    ctx.push('Kiến thức trọng tâm của bài:\n- ' + anaData.knowledge.slice(0, 8).join('\n- '));
  }

  const sys =
    'Bạn là giám khảo chấm thi tự luận công tâm, chi tiết và giàu tính sư phạm. ' +
    'Hãy chấm bài tự luận của học sinh trên thang điểm 10 (có thể lẻ 0.25 hoặc 0.5) dựa trên đề bài, tiêu chí chấm và kiến thức chuẩn. ' +
    'Luôn trả về CHÍNH XÁC một JSON hợp lệ bằng tiếng Việt, không kèm văn bản nào ngoài JSON.';

  const usr =
    `--- ĐỀ BÀI TỰ LUẬN ---\n${prompt}\n\n` +
    (rubric ? `--- TIÊU CHÍ / BIỂU ĐIỂM THAM KHẢO ---\n${rubric}\n\n` : '') +
    (ctx.length ? `--- NGỮ CẢNH BÀI HỌC ---\n${ctx.join('\n\n')}\n\n` : '') +
    `--- BÀI LÀM CỦA HỌC SINH ---\n` +
    (answerText ? answerText : '(Học sinh nộp ảnh chụp bài làm đính kèm — hãy đọc kỹ nội dung trong ảnh trước khi chấm.)') +
    (answerText && imageDataUrl ? '\n\n(Ngoài văn bản trên, học sinh còn đính kèm ảnh bài làm — hãy chấm tổng hợp cả hai.)' : '') +
    `\n\nTrả về JSON gồm các trường:\n` +
    `- score: số điểm đạt được (0 đến 10, khớp tổng điểm các tiêu chí)\n` +
    `- maxScore: 10\n` +
    `- gradeLabel: xếp loại ngắn ("Xuất sắc" | "Giỏi" | "Khá" | "Trung bình" | "Cần cố gắng")\n` +
    `- summary: 2-3 câu nhận xét tổng quan công tâm\n` +
    `- extractedText: ${imageDataUrl ? 'tóm tắt nội dung chính đọc được từ ảnh bài làm' : 'chuỗi rỗng ""'}\n` +
    `- criteria: mảng 4 tiêu chí {name, score, max, comment} có tổng max = 10 (ví dụ: Độ chính xác kiến thức /4, Đầy đủ ý trọng tâm /3, Lập luận & dẫn chứng /2, Trình bày & vận dụng /1)\n` +
    `- strengths: mảng 2-4 điểm mạnh cụ thể trong bài làm\n` +
    `- weaknesses: mảng 2-4 lỗi sai hoặc ý còn thiếu cần khắc phục\n` +
    `- suggestions: mảng 2-4 gợi ý hành động cụ thể để đạt điểm mục tiêu\n` +
    `- modelAnswer: bài làm mẫu chuẩn, súc tích, dễ học theo để đạt 9.5–10 điểm.`;

  const res = await callJsonAI(sys, usr, { imageDataUrl, maxTokens: 2800 });
  if (res?.parsed) {
    return { grade: normalizeEssayGrade(res.parsed), engine: res.engine };
  }
  return localGradeEssay({ prompt, answerText, imageDataUrl, anaData, lesson });
}

// ---------------- HTTP (chay ca local Node.js lan Vercel Serverless) ----------------
async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    try { return JSON.parse(String(req.body || '{}')); } catch { return {}; }
  }
  let raw = '';
  for await (const ch of req) raw += ch;
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const url = new URL(req.url, 'http://localhost');

  // Ho tro rewrite tu vercel.json: /api/(.*) -> /api/index.js?__path=$1
  let pathname = url.pathname;
  if ((pathname === '/api' || pathname === '/api/index.js') && url.searchParams.has('__path')) {
    pathname = '/api/' + url.searchParams.get('__path').replace(/^\/+/, '');
  }

  // --- API ---
  if (pathname.startsWith('/api/')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    try {
      await db.ensureReady();
    } catch (e) {
      res.writeHead(500);
      return res.end(JSON.stringify({ ok: false, status: 500, error: 'Lỗi kết nối CSDL: ' + e.message }));
    }

    let body = {};
    if (req.method === 'POST' || req.method === 'PUT') {
      body = await readJsonBody(req);
    }
    // Map duong dan -> hanh dong:
    //   /api/signup, /api/login, /api/me, /api/logout
    //   /api/subjects (GET danh sach, POST them)  /api/subjects/:id (DELETE/PUT)
    //   /api/lessons (POST them)  /api/lessons/:id/analyze (POST)  /api/lessons/:id/analysis (GET)
    //   /api/quiz (POST)  /api/practice/:id (POST)  /api/progress (GET)
    //   /api/schedule (GET)  /api/schedule/reminder (POST)
    const p = pathname.replace('/api/', '').split('/').filter(Boolean);
    const noAuth = new Set(['signup', 'login', 'health']);
    let user = null;
    if (!noAuth.has(p[0])) {
      try {
        user = await requireAuth(req);
      } catch (e) {
        res.writeHead(500);
        return res.end(JSON.stringify({ ok: false, status: 500, error: 'Lỗi xác thực: ' + e.message }));
      }
      if (!user) {
        res.writeHead(401);
        return res.end(JSON.stringify({ ok: false, status: 401, error: 'Chưa đăng nhập hoặc phiên đăng nhập đã hết hạn.' }));
      }
    }
    const handlers = {
      'health': () => {
        const configured = [];
        if (deepseekKey()) configured.push('DeepSeek');
        if (envKey('GROQ_API_KEY')) configured.push('Groq');
        if (envKey('OPENAI_API_KEY')) configured.push('OpenAI');
        if (envKey('OLLAMA_BASE')) configured.push('Ollama');
        if (envKey('OPENROUTER_API_KEY')) configured.push('OpenRouter');
        if (envKey('ANTHROPIC_API_KEY')) configured.push('Claude');
        if (geminiKey()) configured.push('Gemini');
        return { ok: true, data: { active: configured[0] || 'Local', configured } };
      },
      'signup': (req, user, body) => api.signup(req, body),
      'login': (req, user, body) => api.login(req, body),
      'me': (req, user) => api.me(req, user),
      'logout': (req, user) => api.logout(req, user),
      'subjects': (req, user, body, id) => p.length === 1
        ? (req.method === 'POST' ? api.addSubject(req, user, body) : api.listSubjects(req, user))
        : (req.method === 'PUT' ? api.updateSubject(req, user, id, body) : api.deleteSubject(req, user, id)),
      'lessons': (req, user, body, id) => p.length === 1
        ? (req.method === 'POST' ? api.addLesson(req, user, body) : api.listLessons(req, user))
        : p[2] === 'analyze' ? api.analyze(req, user, id)
        : p[2] === 'analysis' ? api.lastAnalysis(req, user, id) : null,
      'quiz': (req, user, body) => api.answerQuiz(req, user, body),
      'practice': (req, user, body, id) => api.logPractice(req, user, id),
      'progress': (req, user) => api.progress(req, user),
      'stages': (req, user, body) => p.length === 1 ? api.listStages(req, user)
        : p[1] === 'complete-unit' ? api.completeStageUnit(req, user, body)
        : p[1] === 'quiz-check' ? api.stageQuizCheck(req, user, body) : null,
      'schedule': (req, user, body, id) => p.length === 1 ? api.listReminders(req, user)
        : req.method === 'DELETE' ? api.deleteReminder(req, user, id)
        : api.addReminder(req, user, body),
      'study-sessions': (req, user, body, id) => p.length === 1
        ? (req.method === 'POST' ? api.addStudySession(req, user, body) : api.listStudySessions(req, user))
        : (req.method === 'DELETE' ? api.deleteStudySession(req, user, id) : null),
      'analytics': (req, user, body) => p.length === 1 ? api.analytics(req, user)
        : (p[1] === 'goal' && req.method === 'PUT' ? api.updateDailyGoal(req, user, body) : null),
      'flashcards': (req, user, body, id) => p.length === 1
        ? (req.method === 'POST' ? api.addFlashcard(req, user, body) : api.listFlashcards(req, user))
        : p[1] === 'generate' ? api.generateFlashcards(req, user, body)
        : p[2] === 'review' ? api.reviewFlashcard(req, user, id, body)
        : (req.method === 'DELETE' ? api.deleteFlashcard(req, user, id) : null),
      'tutor': (req, user, body) => req.method === 'POST' ? api.askTutor(req, user, body)
        : req.method === 'DELETE' ? api.clearTutorMessages(req, user)
        : api.listTutorMessages(req, user),
      'essays': (req, user, body, id) => p.length === 1 ? api.listEssays(req, user)
        : p[1] === 'generate' ? api.generateEssayPrompt(req, user, body)
        : p[1] === 'grade' ? api.gradeEssay(req, user, body)
        : (req.method === 'DELETE' ? api.deleteEssay(req, user, id) : null),
    };
    let fn = handlers[p[0]];
    if (!fn) { res.writeHead(404); return res.end(JSON.stringify({ ok: false, status: 404, error: 'API không tồn tại: ' + pathname })); }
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

  // --- File tung (cho local dev va Vercel Serverless Node File Trace) ---
  const STATIC_ASSETS = {
    '/': path.join(PUB, 'index.html'),
    '/index.html': path.join(PUB, 'index.html'),
    '/styles.css': path.join(PUB, 'styles.css'),
    '/scene3d.js': path.join(PUB, 'scene3d.js'),
    '/focus-room.js': path.join(PUB, 'focus-room.js'),
    '/app.js': path.join(PUB, 'app.js'),
  };
  let file = pathname === '/' ? '/index.html' : pathname;
  if (!file.match(/\.(html|js|css|png|svg)$/)) { res.writeHead(404); return res.end('Không tìm thấy'); }
  const full = STATIC_ASSETS[file] || path.join(PUB, path.normalize(file).replace(/^([.][.][\/\\])+/, ''));
  if (!full.startsWith(PUB) || !fs.existsSync(full)) { res.writeHead(404); return res.end('404'); }
  res.setHeader('Content-Type', PUBLIC_TYPES[path.extname(full)] || 'application/octet-stream');
  res.end(fs.readFileSync(full));
}

module.exports = handler;

if (require.main === module) {
  const server = http.createServer(handler);
  db.ensureReady().then(() => server.listen(PORT, () => {
    const active = envKey('DEEPSEEK_API_KEY') ? 'DeepSeek'
      : envKey('GROQ_API_KEY') ? 'Groq'
      : envKey('OPENAI_API_KEY') ? 'OpenAI'
      : envKey('OLLAMA_BASE') ? 'Ollama'
      : envKey('OPENROUTER_API_KEY') ? 'OpenRouter'
      : envKey('ANTHROPIC_API_KEY') ? 'Claude'
      : geminiKey() ? 'Gemini'
      : 'Local';
    console.log('Study-Agent chạy tại http://localhost:' + PORT + ' — nền AI: ' + active +
      (db.isPg ? ' — DB: Postgres (Neon/Cloud)' : ' — DB: SQLite local'));
  })).catch((e) => {
    console.error('Khong khoi dong duoc server:', e.message);
    process.exit(1);
  });
}
