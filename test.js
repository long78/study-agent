// ============================================================
//  TU TEST TOAN BO API (chay:  node test.js   — server phai dang chay)
//  Luong: signup -> login -> them mon -> them bai -> AI phan tich
//         -> quiz -> thuc hanh -> progress -> lich thi -> logout
// ============================================================
const B = 'http://localhost:3000/api/';
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  [OK]   ' + name); }
  else { fail++; console.log('  [FAIL] ' + name + (extra ? ' — ' + extra : '')); }
}
async function req(path, opts) {
  const r = await fetch(B + path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: {
      'Authorization': 'Bearer ' + (opts.token || ''),
      'Content-Type': 'application/json',
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return r.json();
}

(async () => {
  const email = 'test' + Date.now() + '@mail.com';
  console.log('\n=== 1. DANG KY / DANG NHAP ===');
  let r = await req('signup', { body: { name: 'Hoc sinh test', email, password: 'secret123' } });
  ok('signup thanh cong', r.ok, JSON.stringify(r));
  const token = r.ok ? r.data.token : '';
  ok('tra ve token + thong tin user', !!token && r.data.user && r.data.user.email === email);

  r = await req('login', { body: { email, password: 'sairoi' } });
  ok('login sai mat khau bi choi', !r.ok && r.status === 401);
  r = await req('login', { body: { email, password: 'secret123' } });
  ok('login dung', r.ok && !!r.data.token);
  const tok = r.data.token;

  r = await req('signup', { body: { name: 'X', email, password: '123456' } });
  ok('dang ky trung email bi choi', !r.ok && r.status === 409);
  r = await req('subjects', { token: '' });
  ok('API khong token bi choi (401)', !r.ok && r.status === 401);

  console.log('\n=== 2. MON HOC ===');
  const exam = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  r = await req('subjects', { token: tok, body: { name: 'Toan 12', format: 'mcq', aimScore: 9, examDate: exam } });
  ok('them mon Toan 12 (trac nghiem, diem 9/10, thi sau 10 ngay)', r.ok, JSON.stringify(r));
  const subId = r.data.id;
  r = await req('subjects', { token: tok });
  ok('list subjects co mon vua them + do dem ngay thi',
     r.ok && r.data.length === 1 && r.data[0].daysToExam === 10,
     JSON.stringify(r.data && r.data[0]));

  console.log('\n=== 3. BAI HOC + AI PHAN TICH ===');
  r = await req('lessons', {
    token: tok,
    body: {
      subjectId: subId, title: 'Dao ham',
      content: 'Dao ham la toc do bien thien cua ham so. Quy tac: da thuc x^n deri xuong n x^(n-1), cong thuc Leibniz, vi phan cua ham hoc. Bai tap: tim dao ham cua x^3 + 2x - 1, giai phuong trinh phan thich dao ham, van dung tim dai thich cua ham so.',
    },
  });
  ok('them bai hoc', r.ok, JSON.stringify(r));
  const lessonId = r.data.id;

  r = await req('lessons/' + lessonId + '/analyze', { token: tok });
  ok('AI phan tich (nen local) tra ve JSON', r.ok && r.data && r.data.engine, JSON.stringify(r).slice(0, 200));
  ok('co day du: kien thuc / thuc hanh / lo trinh / loi goi',
     r.data && r.data.knowledge && Array.isArray(r.data.practice) && r.data.roadmap && r.data.tips);

  r = await req('lessons/' + lessonId + '/analysis', { token: tok });
  ok('doc lai lan phan tich cuoi cung', r.ok && r.data && r.data.engine);

  console.log('\n=== 4. DIEM / MAN CHOI ===');
  r = await req('progress', { token: tok });
  ok('sau phan tich: tong diem >= 10, flag analyze = true',
     r.ok && r.data.total >= 10 && r.data.lessons[0].flags.analyze && !r.data.lessons[0].flags.stage_complete,
     JSON.stringify(r.data));

  r = await req('practice/' + lessonId, { token: tok });
  ok('ghi nhan thuc hanh (+20)', r.ok && r.data.amount >= 20, JSON.stringify(r.data));
  r = await req('progress', { token: tok });
  ok('flag practice = true', r.data.lessons[0].flags.practice);

  r = await req('quiz', { token: tok, body: { lessonId, index: 0, choice: 0 } });
  ok('quiz voi nen local (chua co cau) tra loi hop le', r.ok || r.status === 404, JSON.stringify(r));

  console.log('\n=== 5. LICH THI ===');
  r = await req('schedule', { token: tok });
  ok('schedule hien thi ngay thi cua mon', r.ok && r.data.exams.length === 1 && r.data.exams[0].exam_date === exam,
     JSON.stringify(r.data.exams));
  r = await req('schedule/reminder', { token: tok, body: { title: 'Mo de Van', rdate: exam, note: 'tu chuan bi 1 tuan truoc' } });
  ok('them nhac nho', r.ok, JSON.stringify(r));
  r = await req('schedule', { token: tok });
  ok('lich co 1 nhac nho', r.data.reminders.length === 1 && r.data.reminders[0].title === 'Mo de Van');

  console.log('\n=== 6. THOAT ===');
  r = await req('logout', { token: tok });
  ok('logout thanh cong', r.ok);
  r = await req('subjects', { token: tok });
  ok('token sau logout khong con dung duoc (401)', !r.ok && r.status === 401);

  console.log('\n=== KE T LUAN: ' + pass + ' pass, ' + fail + ' fail ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('TEST CRASH:', e); process.exit(1); });
