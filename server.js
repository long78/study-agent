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
    ` Trả về CHÍNH XÁC một JSON có các trường: ` +
    `(1) chapters: mảng chia ĐỦ nội dung toàn bài thành 3-8 chương/đoạn theo đúng tiêu đề (bài, chương, mục...) hoặc chủ đề trong bài; mỗi chương là {title (tên chương), knowledge (mảng 3-8 chuỗi, kiến thức trọng tâm của RIÊNG chương đó), drills (mảng 2-3 chuỗi, dạng bài tập nên luyện của RIÊNG chương đó, nêu cụ thể kiểu bài như “Tìm GTNN-GTLN của f(x)=…”), quiz (mảng 5-10 câu {q, options (mảng 4 chuỗi), answer (số 0-3 là chỉ số đáp án đúng)}, câu bám sát nội dung chương đó, trộn các độ khó dễ-vừa-khó và không lặp ý)}; ` +
    `(2) knowledge: mảng 5-8 chuỗi, kiến thức quan trọng nhất của cả bài (chọn từ các chương); ` +
    `(3) practice: mảng 3 chuỗi nhiệm vụ thực hành; ` +
    `(4) roadmap: mảng 3-5 bước, mỗi bước {phase (số), title, items (mảng chuỗi), est (ước lượng thời gian)}, có cân nhắc mục tiêu điểm và ngày thi; ` +
    `(5) tips: 2-3 lời khuyên ngắn. KHÔNG kèm văn bản nào ngoài JSON.` +
    `\n\n--- BÀI HỌC: “${lesson.title}” (môn ${subject.name || '?'}) ---\n${lesson.content}`;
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
        const raw = parts.map(p => p.text || '').join('').replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
        let out;
        try { out = JSON.parse(raw); }
        catch (_) {
          const m = raw.match(/\{[\s\S]*\}/);
          if (!m) throw new Error('AI trả về không phải JSON: ' + raw.slice(0, 200));
          out = JSON.parse(m[0]);
        }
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
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Claude trả về không phải JSON: ' + raw.slice(0, 200));
  const out = JSON.parse(m[0]);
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
      max_tokens: 8000,
    }),
    signal: AbortSignal.timeout(55000),
  });
  if (!res.ok) throw new Error('DeepSeek HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200));
  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content || '';
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('DeepSeek trả về không phải JSON: ' + raw.slice(0, 200));
  const out = JSON.parse(m[0]);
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
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('OpenAI trả về không phải JSON: ' + raw.slice(0, 200));
  const out = JSON.parse(m[0]);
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
      const m = raw.match(/\{[\s\S]*\}/);
      if (!m) throw new Error('Groq trả về không phải JSON: ' + raw.slice(0, 200));
      const out = JSON.parse(m[0]);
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
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Ollama trả về không phải JSON: ' + raw.slice(0, 200));
  const out = JSON.parse(m[0]);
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
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('OpenRouter trả về không phải JSON: ' + raw.slice(0, 200));
  const out = JSON.parse(m[0]);
  out.engine = 'openrouter';
  return normalizeAnalysis(out);
}

// Chuẩn hóa output từ các provider (chapters, mcqs, knowledge, practice, roadmap, tips)
function normalizeAnalysis(out) {
  out.chapters = (Array.isArray(out.chapters) ? out.chapters : []).map(c => ({
    title: String(c.title || ''),
    knowledge: Array.isArray(c.knowledge) ? c.knowledge : [],
    drills: Array.isArray(c.drills) ? c.drills : [],
    quiz: (Array.isArray(c.quiz) ? c.quiz : []).map(q => ({
      q: String(q.q || ''), options: Array.isArray(q.options) ? q.options : [],
      answer: Number(q.answer) || 0,
    })),
  }));
  out.mcqs = out.chapters.flatMap(c => c.quiz);
  out.knowledge = Array.isArray(out.knowledge) ? out.knowledge : [];
  out.practice = Array.isArray(out.practice) ? out.practice : [];
  out.roadmap = Array.isArray(out.roadmap) ? out.roadmap : [];
  out.tips = Array.isArray(out.tips) ? out.tips : [];
  return out;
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
};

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
      'lessons': (req, user, body, id) => p.length === 1 ? api.addLesson(req, user, body)
        : p[2] === 'analyze' ? api.analyze(req, user, id)
        : p[2] === 'analysis' ? api.lastAnalysis(req, user, id) : null,
      'quiz': (req, user, body) => api.answerQuiz(req, user, body),
      'practice': (req, user, body, id) => api.logPractice(req, user, id),
      'progress': (req, user) => api.progress(req, user),
      'schedule': (req, user, body) => p.length === 1 ? api.listReminders(req, user) : api.addReminder(req, user, body),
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
