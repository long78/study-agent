/* ==========================================================================
   StudyAgent — Application Logic & Spatial UX Choreography
   ========================================================================== */
(function () {
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  /* ---------------- Helpers ---------------- */
  const $ = (id) => document.getElementById(id);
  const v = (id) => ($(id)?.value || '').trim();
  const token = () => localStorage.getItem('sa_token');

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function msg(id, text, ok) {
    const el = $(id);
    if (!el) return;
    el.textContent = text || '';
    el.className = 'msg ' + (text ? (ok ? 'ok' : 'err') : '');
  }

  function setLoading(btn, on, label) {
    if (!btn) return;
    if (on) {
      btn.dataset.origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `<span class="btn-spinner"></span><span>${esc(label || 'Đang xử lý…')}</span>`;
    } else {
      btn.disabled = false;
      if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
    }
  }

  let toastTimer = null;
  function toast(text) {
    const t = $('toast');
    if (!t) return;
    t.textContent = text;
    if (window.gsap) {
      gsap.killTweensOf(t);
      gsap.to(t, { autoAlpha: 1, y: 0, duration: 0.35, ease: 'power3.out' });
      gsap.to(t, { autoAlpha: 0, y: 20, duration: 0.3, delay: 2.5, ease: 'power2.in' });
    } else {
      t.style.opacity = '1';
      t.style.transform = 'translateX(-50%) translateY(0)';
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { t.style.opacity = '0'; }, 2600);
    }
  }

  function animateNumber(el, target) {
    if (!el) return;
    const from = Number(el.textContent.replace(/[^\d.-]/g, '')) || 0;
    const to = Number(target) || 0;
    if (from === to || !window.gsap) {
      el.textContent = String(to);
      return;
    }
    const obj = { val: from };
    gsap.to(obj, {
      val: to,
      duration: 0.65,
      ease: 'power2.out',
      onUpdate: () => { el.textContent = String(Math.round(obj.val)); },
    });
  }

  function rankFromPoints(pts) {
    if (pts >= 500) return 'Chiến thần ôn thi';
    if (pts >= 250) return 'Học giả xuất sắc';
    if (pts >= 100) return 'Người dẫn đầu';
    if (pts >= 30)  return 'Đang tăng tốc';
    return 'Khởi hành';
  }

  async function api(path, opts = {}) {
    const r = await fetch('/api/' + path, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: {
        Authorization: 'Bearer ' + (token() || ''),
        'Content-Type': 'application/json',
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(j.error || 'HTTP ' + r.status);
    return j.data;
  }

  const fmtFormat = (f) => ({ essay: 'Tự luận', mcq: 'Trắc nghiệm', practice: 'Thực hành' }[f] || f);
  const fmtBadgeClass = (f) => ({ essay: 'badge-essay', mcq: 'badge-mcq', practice: 'badge-practice' }[f] || 'badge-neutral');

  /* ---------------- Auth Flow ---------------- */
  let authMode = 'login';

  function setAuthMode(m) {
    authMode = m;
    const isLogin = m === 'login';
    $('segLogin').classList.toggle('on', isLogin);
    $('segLogin').setAttribute('aria-selected', String(isLogin));
    $('segSignup').classList.toggle('on', !isLogin);
    $('segSignup').setAttribute('aria-selected', String(!isLogin));
    $('fName').classList.toggle('hide', isLogin);
    $('authHeading').textContent = isLogin ? 'Chào mừng trở lại' : 'Tạo tài khoản mới';
    $('authSub').textContent = isLogin
      ? 'Đăng nhập để tiếp tục lộ trình ôn tập của bạn.'
      : 'Bắt đầu xây dựng lộ trình ôn thi thông minh cùng AI.';
    $('bAuth').innerHTML = `<span>${isLogin ? 'Đăng nhập vào không gian học' : 'Tạo tài khoản & bắt đầu'}</span>`;
    msg('authMsg', '');
    window.Scene3D?.pulse(isLogin ? 0x14e2c6 : 0x38bdf8);
  }

  $('segLogin').onclick = () => setAuthMode('login');
  $('segSignup').onclick = () => setAuthMode('signup');

  $('togglePass').onclick = () => {
    const ip = $('ap');
    ip.type = ip.type === 'password' ? 'text' : 'password';
  };

  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    msg('authMsg', '');
    const body = authMode === 'login'
      ? { email: v('ae'), password: v('ap') }
      : { name: v('au'), email: v('ae'), password: v('ap') };

    const btn = $('bAuth');
    setLoading(btn, true, authMode === 'login' ? 'Đang đăng nhập…' : 'Đang tạo tài khoản…');
    try {
      const d = await api(authMode, { body });
      localStorage.setItem('sa_token', d.token);
      window._user = d.user;
      window.Scene3D?.celebrate(22);
      toast(authMode === 'signup' ? 'Tạo tài khoản thành công!' : 'Chào mừng trở lại!');
      enterMain();
    } catch (err) {
      msg('authMsg', err.message);
    } finally {
      setLoading(btn, false);
    }
  });

  $('btnLogout').onclick = async () => {
    try { await api('logout', {}); } catch {}
    localStorage.removeItem('sa_token');
    location.reload();
  };

  function paintUser(user) {
    if (!user) return;
    const name = user.name || user.email || 'Học viên';
    $('userName').textContent = name;
    $('userAvatar').textContent = name.trim().charAt(0).toUpperCase() || 'S';
  }

  function enterMain() {
    $('scrAuth').classList.remove('on');
    $('scrMain').classList.add('on');
    $('hdr').classList.remove('hide');
    $('mobileDock').classList.remove('hide');
    $('timer').classList.remove('hide');
    paintUser(window._user);
    showTab('dash', true);
    refreshAll();
  }

  /* ---------------- Navigation & 3D Tab Transitions ---------------- */
  let currentTab = 'dash';

  function showTab(tab, skipAnim = false) {
    currentTab = tab;
    document.querySelectorAll('[data-nav]').forEach((el) => {
      if (el.classList.contains('brand')) return;
      el.classList.toggle('on', el.dataset.nav === tab);
    });
    document.querySelectorAll('.view-panel').forEach((sec) => sec.classList.add('hide'));
    const active = $('s-' + tab);
    if (!active) return;
    active.classList.remove('hide');

    window.Scene3D?.setMode(tab);

    if (!skipAnim && window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const items = active.querySelectorAll('.page-hero, .kpi-card, .card-3d, .exam-spotlight');
      gsap.fromTo(
        items,
        { autoAlpha: 0, y: 20, rotateX: -6, transformPerspective: 1000 },
        { autoAlpha: 1, y: 0, rotateX: 0, duration: 0.45, stagger: 0.045, ease: 'power3.out', clearProps: 'transform' }
      );
    }

    if (tab === 'sched') loadSchedule();
    if (tab === 'stages') loadStages();
    if (tab === 'prog') loadProgress();
  }

  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      showTab(el.dataset.nav);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  $('btnQuickAgent').onclick = () => showTab('agent');

  /* ---------------- Dashboard & Subjects ---------------- */
  // Format selector pills
  document.querySelectorAll('#formatPills .format-pill').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('#formatPills .format-pill').forEach((b) => b.classList.remove('on'));
      btn.classList.add('on');
      $('nf').value = btn.dataset.fmt;
    };
  });

  // Target score range slider
  $('na').addEventListener('input', () => {
    $('naVal').textContent = Number($('na').value).toFixed(1);
  });

  async function refreshAll() {
    try {
      const [subs, prog] = await Promise.all([
        api('subjects'),
        api('progress').catch(() => ({ total: 0, lessons: [] })),
      ]);

      renderSubjects(subs);
      updateDashboardKPIs(subs, prog);

      $('agSub').innerHTML = subs.length
        ? subs.map((s) => `<option value="${s.id}">${esc(s.name)} (${fmtFormat(s.format)})</option>`).join('')
        : '<option value="">Chưa có môn — sẽ tự tạo từ tên bài</option>';

      $('aimSub').innerHTML = subs.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');

      const noAim = subs.filter((s) => !s.aim_score);
      $('aimAsk').classList.toggle('hide', !noAim.length);
    } catch (err) {
      toast('Không tải được dữ liệu: ' + err.message);
    }
  }

  function updateDashboardKPIs(subs, prog) {
    const pts = prog?.total || 0;
    const lessons = prog?.lessons || [];
    const cleared = lessons.filter((l) => l.flags?.stage_complete).length;

    animateNumber($('hudPts'), pts);
    animateNumber($('kpiPts'), pts);
    animateNumber($('kpiSubs'), subs.length);
    $('kpiRank').textContent = 'Hạng: ' + rankFromPoints(pts);
    $('kpiCleared').textContent = `${cleared}/${lessons.length}`;
    $('subCountBadge').textContent = `${subs.length} môn`;

    // Nearest upcoming exam
    const upcoming = subs
      .filter((s) => s.daysToExam != null && s.daysToExam >= 0)
      .sort((a, b) => a.daysToExam - b.daysToExam);

    if (upcoming.length) {
      const nearest = upcoming[0];
      $('kpiNextExam').textContent = nearest.daysToExam === 0 ? 'Hôm nay!' : `${nearest.daysToExam} ngày`;
      $('kpiNextExam').style.color = nearest.daysToExam <= 3 ? 'var(--coral)' : 'var(--amber)';
      $('kpiNextExamName').textContent = nearest.name;
    } else {
      $('kpiNextExam').textContent = '—';
      $('kpiNextExam').style.color = 'var(--ink-sub)';
      $('kpiNextExamName').textContent = 'Chưa đặt ngày thi';
    }
  }

  function renderSubjects(subs) {
    const el = $('subList');
    if (!subs.length) {
      el.innerHTML = `
        <div class="empty-state">
          <strong>Chưa có môn học nào</strong>
          <span>Thêm môn học đầu tiên ở cột bên cạnh để AI thiết lập lộ trình ôn thi phù hợp.</span>
        </div>`;
      return;
    }

    el.innerHTML = `<div class="subjects-grid">${subs.map((s) => {
      const scorePct = s.aim_score ? Math.min(100, Math.round((Number(s.aim_score) / 10) * 100)) : 0;
      const examBadge = s.daysToExam != null
        ? `<span class="badge ${s.daysToExam <= 3 && s.daysToExam >= 0 ? 'badge-hot' : 'badge-neutral'} mono">
             ${s.daysToExam > 0 ? `Còn ${s.daysToExam} ngày` : s.daysToExam === 0 ? 'Thi hôm nay' : 'Đã qua'}
           </span>`
        : '';

      return `
        <article class="subject-item">
          <div class="subject-top">
            <div class="subject-name">${esc(s.name)}</div>
            <span class="badge ${fmtBadgeClass(s.format)}">${fmtFormat(s.format)}</span>
          </div>

          <div class="subject-meta">
            ${examBadge}
            ${!s.aim_score ? '<span class="badge badge-gold">Chưa đặt mục tiêu</span>' : ''}
          </div>

          ${s.aim_score ? `
            <div class="score-bar-wrap">
              <div class="score-track"><div class="score-fill" style="width:${scorePct}%"></div></div>
              <span class="score-num">${esc(s.aim_score)}/10</span>
            </div>` : ''}

          <div class="subject-actions">
            <button type="button" class="btn btn-ghost btn-xs" data-study="${s.id}">Phân tích bài →</button>
            <button type="button" class="btn btn-danger-ghost btn-xs" data-del="${s.id}">Xóa</button>
          </div>
        </article>`;
    }).join('')}</div>`;

    el.querySelectorAll('[data-study]').forEach((b) => {
      b.onclick = () => {
        $('agSub').value = b.dataset.study;
        showTab('agent');
        $('agTitle').focus();
      };
    });

    el.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try {
          await api('subjects/' + b.dataset.del, { method: 'DELETE' });
          toast('Đã xóa môn học.');
          refreshAll();
        } catch (err) {
          toast(err.message);
          b.disabled = false;
        }
      };
    });
  }

  $('bAddSub').onclick = async () => {
    const name = v('ns');
    if (!name) return msg('subMsg', 'Vui lòng nhập tên môn học.');
    const btn = $('bAddSub');
    setLoading(btn, true, 'Đang thêm…');
    try {
      await api('subjects', {
        body: {
          name,
          format: v('nf') || 'essay',
          aimScore: Number(v('na')) || null,
          examDate: v('nd') || null,
        },
      });
      $('ns').value = '';
      $('nd').value = '';
      msg('subMsg', 'Đã thêm môn học mới!', true);
      window.Scene3D?.pulse(0x14e2c6);
      refreshAll();
    } catch (err) {
      msg('subMsg', err.message);
    } finally {
      setLoading(btn, false);
    }
  };

  $('bAim').onclick = async () => {
    try {
      await api('subjects/' + v('aimSub'), {
        method: 'PUT',
        body: { aimScore: Number(v('aimVal')) || 8 },
      });
      toast('Đã cập nhật mục tiêu — AI sẽ căn chỉnh lộ trình theo điểm này.');
      window.Scene3D?.pulse(0x14e2c6);
      refreshAll();
    } catch (err) {
      toast(err.message);
    }
  };

  /* ---------------- AI Agent Studio (with Smart Long-Document Chunker) ---------------- */
  let agFullText = '';
  let agParts = [];       // Auto-split parts when document > 110,000 chars
  let agActivePart = -1;  // -1 = full text; >= 0 = selected part index
  let agBaseTitle = '';
  const CHUNK_TRIGGER = 110000;
  const CHUNK_TARGET = 92000;

  function cleanExtractedText(raw) {
    const orig = String(raw || '');
    const origLen = orig.length;
    if (!origLen) return { text: '', origLen: 0, savedPct: 0 };

    const lines = orig
      .replace(/\r\n?/g, '\n')
      .replace(/\.{4,}/g, ' ')
      .split('\n')
      .map((l) => l.replace(/[ \t]{2,}/g, ' ').trim());

    const freq = new Map();
    for (const l of lines) {
      if (l.length >= 4 && l.length <= 90) {
        const k = l.toLowerCase();
        freq.set(k, (freq.get(k) || 0) + 1);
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
      if (l.length <= 90 && (freq.get(lk) || 0) >= 3) continue;
      if (l.length >= 40) {
        if (seenPara.has(lk)) continue;
        seenPara.add(lk);
      }
      kept.push(l);
    }

    const text = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim() || orig.trim();
    const savedPct = origLen ? Math.max(0, Math.round(((origLen - text.length) / origLen) * 100)) : 0;
    return { text, origLen, savedPct };
  }

  function splitIntoSmartParts(text, target = CHUNK_TARGET) {
    if (text.length <= CHUNK_TRIGGER) return [];
    const parts = [];
    let pos = 0;
    const headingRe = /\n(?:chương|phần|bài|mục|chapter|unit|part)\s+[0-9ivxlcdm]+/gi;
    while (pos < text.length) {
      if (text.length - pos <= CHUNK_TRIGGER) {
        parts.push(text.slice(pos).trim());
        break;
      }
      const minCut = pos + Math.floor(target * 0.55);
      const maxCut = Math.min(text.length, pos + target);
      const windowStr = text.slice(minCut, maxCut);

      // 1. Prefer cutting right before a Chapter/Lesson heading
      let cutAt = -1;
      let match;
      headingRe.lastIndex = 0;
      while ((match = headingRe.exec(windowStr)) !== null) {
        cutAt = minCut + match.index;
      }
      // 2. Fallback to paragraph break
      if (cutAt === -1) {
        const paraIdx = windowStr.lastIndexOf('\n\n');
        if (paraIdx !== -1) cutAt = minCut + paraIdx;
      }
      // 3. Fallback to line or sentence break
      if (cutAt === -1) {
        const nlIdx = windowStr.lastIndexOf('\n');
        const dotIdx = windowStr.lastIndexOf('. ');
        const best = Math.max(nlIdx, dotIdx);
        cutAt = best !== -1 ? minCut + best + 1 : maxCut;
      }
      const chunk = text.slice(pos, cutAt).trim();
      if (chunk) parts.push(chunk);
      pos = cutAt;
    }
    return parts;
  }

  function renderChunkPanel(doneSet = new Set()) {
    const bar = $('agChunksBar');
    if (agParts.length <= 1) {
      bar.classList.add('hide');
      return;
    }
    bar.classList.remove('hide');
    $('agChunkTitle').textContent = `Giáo trình dài (${agFullText.length.toLocaleString('vi-VN')} ký tự) — đã tự chia thành ${agParts.length} phần đọc đủ 100%`;
    $('agChunkPills').innerHTML = agParts.map((p, idx) => {
      const k = Math.round(p.length / 1000);
      const isDone = doneSet.has(idx);
      const isOn = idx === agActivePart;
      return `<button type="button" class="chunk-pill ${isOn ? 'on' : ''} ${isDone ? 'done' : ''}" data-part="${idx}">
        <span>${isDone ? '✓ ' : ''}Phần ${idx + 1}/${agParts.length}</span>
        <span class="mono" style="opacity:.75">(${k}k)</span>
      </button>`;
    }).join('');

    $('agChunkPills').querySelectorAll('[data-part]').forEach((btn) => {
      btn.onclick = () => {
        selectPart(Number(btn.dataset.part), doneSet);
      };
    });
  }

  function selectPart(idx, doneSet = new Set()) {
    if (!agParts[idx]) return;
    agActivePart = idx;
    const base = agBaseTitle || v('agTitle').replace(/\s*—\s*Phần\s+\d+\/\d+$/, '');
    agBaseTitle = base;
    if (base) $('agTitle').value = `${base} — Phần ${idx + 1}/${agParts.length}`;
    // Show preview of selected part in textarea (first 20k chars to keep DOM snappy)
    const partText = agParts[idx];
    $('agContent').value = partText.length > 25000
      ? partText.slice(0, 25000) + `\n\n[... Đang hiển thị 25.000 / ${partText.length.toLocaleString('vi-VN')} ký tự của Phần ${idx + 1}. Khi bấm Phân tích sẽ gửi ĐỦ 100% phần này ...]`
      : partText;
    renderChunkPanel(doneSet);
    updateCharCounter();
  }

  function updateCharCounter() {
    const activeLen = agActivePart >= 0 && agParts[agActivePart]
      ? agParts[agActivePart].length
      : (agFullText || $('agContent').value).length;
    const totalLen = (agFullText || $('agContent').value).length;
    $('agCharCount').textContent = agParts.length > 1
      ? `Phần ${agActivePart + 1}: ${activeLen.toLocaleString('vi-VN')} / Tổng ${totalLen.toLocaleString('vi-VN')} ký tự`
      : totalLen.toLocaleString('vi-VN') + ' ký tự';
    $('btnClearContent').classList.toggle('hide', totalLen === 0);

    const badge = $('agFitBadge');
    if (!totalLen) {
      badge.classList.add('hide');
    } else if (agParts.length > 1) {
      badge.className = 'badge badge-gold';
      badge.textContent = `Đã chia ${agParts.length} phần · Đọc đủ 100%`;
    } else if (totalLen <= CHUNK_TRIGGER) {
      badge.className = 'badge badge-ok';
      badge.textContent = 'Vừa gọn 1 lượt AI (100% nội dung)';
    } else {
      badge.className = 'badge badge-gold';
      badge.textContent = 'Tài liệu rất dài';
    }
  }

  $('agContent').addEventListener('input', () => {
    const raw = $('agContent').value;
    agFullText = raw;
    agParts = splitIntoSmartParts(raw);
    if (agParts.length > 1) {
      agBaseTitle = v('agTitle').replace(/\s*—\s*Phần\s+\d+\/\d+$/, '');
      agActivePart = 0;
      renderChunkPanel();
    } else {
      agActivePart = -1;
      renderChunkPanel();
    }
    updateCharCounter();
  });

  $('btnClearContent').onclick = () => {
    agFullText = '';
    agParts = [];
    agActivePart = -1;
    agBaseTitle = '';
    $('agContent').value = '';
    $('dropTitle').textContent = 'Kéo thả tài liệu hoặc chọn file từ máy';
    msg('agMsg', '');
    renderChunkPanel();
    updateCharCounter();
  };

  async function processFile(f) {
    if (!f) return;
    msg('agMsg', 'Đang trích xuất nội dung tệp…', true);
    const ext = f.name.split('.').pop().toLowerCase();
    try {
      let text = '';
      let pageNote = '';
      if (ext === 'txt' || ext === 'md') {
        text = await f.text();
      } else if (ext === 'pdf' && window.pdfjsLib) {
        const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
        pageNote = `${pdf.numPages} trang · `;
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          text += content.items.map((it) => it.str).join(' ') + '\n';
        }
      } else if (ext === 'docx' && window.mammoth) {
        text = (await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value;
      } else {
        return msg('agMsg', 'Định dạng chưa hỗ trợ. Hãy chọn .txt, .md, .pdf hoặc .docx');
      }

      const cleaned = cleanExtractedText(text);
      text = cleaned.text;
      if (!text) return msg('agMsg', 'Không trích xuất được chữ từ tệp này (PDF dạng ảnh scan chưa hỗ trợ OCR).');
      const saveNote = cleaned.savedPct >= 3 ? ` · đã rút gọn -${cleaned.savedPct}% ký tự thừa` : '';

      agFullText = text;
      const defaultTitle = f.name.replace(/\.[^.]+$/, '');
      if (!v('agTitle')) $('agTitle').value = defaultTitle;
      agBaseTitle = v('agTitle').replace(/\s*—\s*Phần\s+\d+\/\d+$/, '') || defaultTitle;

      agParts = splitIntoSmartParts(text);
      if (agParts.length > 1) {
        selectPart(0);
        $('dropTitle').textContent = `Đã nạp: ${f.name} (${pageNote}${agParts.length} phần)`;
        msg('agMsg', `Đã đọc "${f.name}" (${pageNote}${text.length.toLocaleString('vi-VN')} ký tự${saveNote}) và tự chia ${agParts.length} phần.`, true);
      } else {
        agActivePart = -1;
        $('agContent').value = text.length > 35000
          ? text.slice(0, 35000) + `\n\n[... Đang hiển thị 35.000 / ${text.length.toLocaleString('vi-VN')} ký tự để giao diện luôn mượt. Khi bấm Phân tích sẽ gửi ĐỦ 100% nội dung ...]`
          : text;
        $('dropTitle').textContent = `Đã nạp: ${f.name}`;
        msg('agMsg', `Đã đọc "${f.name}" (${pageNote}${text.length.toLocaleString('vi-VN')} ký tự${saveNote}).`, true);
        renderChunkPanel();
        updateCharCounter();
      }
      window.Scene3D?.pulse(0x38bdf8);
    } catch (err) {
      msg('agMsg', 'Lỗi đọc file: ' + err.message);
    }
  }

  $('agFile').onchange = async (ev) => {
    const f = ev.target.files[0];
    await processFile(f);
    ev.target.value = '';
  };

  // Drag & Drop support
  const dz = $('dropzone');
  ['dragenter', 'dragover'].forEach((evt) => {
    dz.addEventListener(evt, (e) => {
      e.preventDefault();
      dz.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    dz.addEventListener(evt, (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
    });
  });
  dz.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (f) processFile(f);
  });

  async function ensureSubjectId(fallbackName) {
    let subId = Number($('agSub').value);
    if (!subId) {
      const targetName = fallbackName || 'Môn ôn tập';
      try {
        const cr = await api('subjects', { body: { name: targetName, format: 'essay' } });
        subId = cr.id;
      } catch {
        const subs = await api('subjects');
        const found = subs.find((s) => s.name.trim().toLowerCase() === targetName.trim().toLowerCase()) || subs[0];
        if (!found) throw new Error('Không thể tự tạo môn học.');
        subId = found.id;
      }
      await refreshAll();
      $('agSub').value = String(subId);
    }
    return subId;
  }

  $('bAnalyze').onclick = async () => {
    const content = (agActivePart >= 0 && agParts[agActivePart]) ? agParts[agActivePart] : (agFullText || v('agContent'));
    if (!v('agTitle') || !content) {
      return toast('Vui lòng nhập tên bài học và nội dung trước khi phân tích.');
    }

    const btn = $('bAnalyze');
    setLoading(btn, true, 'AI đang phân tích…');
    $('aiLoader').classList.remove('hide');
    $('agResult').classList.add('hide');
    msg('agMsg', '');
    window.Scene3D?.setAnalyzing(true);

    try {
      const subId = await ensureSubjectId(v('agTitle'));
      const lesson = await api('lessons', {
        body: { subjectId: subId, title: v('agTitle'), content },
      });
      const data = await api('lessons/' + lesson.id + '/analyze', {});
      if (lesson.compacted && !data.compacted) data.compacted = lesson.compacted;

      renderAnalysis(data, lesson.id);
      $('agResult').classList.remove('hide');
      if (window.gsap) {
        gsap.fromTo(
          '#agResult .card-3d',
          { autoAlpha: 0, y: 22, rotateX: -5, transformPerspective: 1000 },
          { autoAlpha: 1, y: 0, rotateX: 0, duration: 0.48, stagger: 0.07, ease: 'power3.out', clearProps: 'transform' }
        );
      }
      window.Scene3D?.pulse(data.cached ? 0x22c55e : 0x14e2c6);
      if (data.cached) {
        msg('agMsg', `Bài trùng với “${data.matchedTitle || v('agTitle')}” — dùng lại phân tích sẵn có, tiết kiệm 100% token!`, true);
        toast('Bài trùng — đã dùng kết quả sẵn có (tốn 0 token)!');
      } else if (data.compacted?.savedPct >= 3) {
        msg('agMsg', `Đã rút gọn -${data.compacted.savedPct}% ký tự thừa trước khi gửi AI để tiết kiệm token.`, true);
        toast(`+10 XP · Phân tích xong (rút gọn -${data.compacted.savedPct}% ký tự thừa)!`);
      } else {
        toast('+10 XP · AI đã phân tích xong bài học!');
      }
      refreshAll();
    } catch (err) {
      msg('agMsg', err.message);
    } finally {
      window.Scene3D?.setAnalyzing(false);
      $('aiLoader').classList.add('hide');
      setLoading(btn, false);
    }
  };

  $('bAnalyzeAllParts').onclick = async () => {
    if (agParts.length <= 1) return;
    const base = agBaseTitle || v('agTitle').replace(/\s*—\s*Phần\s+\d+\/\d+$/, '') || 'Giáo trình';
    const btn = $('bAnalyzeAllParts');
    const analyzeBtn = $('bAnalyze');
    setLoading(btn, true, `Đang phân tích 1/${agParts.length}…`);
    analyzeBtn.disabled = true;
    $('aiLoader').classList.remove('hide');
    window.Scene3D?.setAnalyzing(true);

    const doneSet = new Set();
    let lastData = null;
    let lastLessonId = null;

    try {
      const subId = await ensureSubjectId(base);
      for (let i = 0; i < agParts.length; i++) {
        selectPart(i, doneSet);
        btn.innerHTML = `<span class="btn-spinner"></span><span>Đang phân tích Phần ${i + 1}/${agParts.length}…</span>`;
        msg('agMsg', `AI đang đọc & phân tích Phần ${i + 1}/${agParts.length}…`, true);
        const lesson = await api('lessons', {
          body: { subjectId: subId, title: `${base} — Phần ${i + 1}/${agParts.length}`, content: agParts[i] },
        });
        lastData = await api('lessons/' + lesson.id + '/analyze', {});
        lastLessonId = lesson.id;
        doneSet.add(i);
        renderChunkPanel(doneSet);
      }
      if (lastData && lastLessonId) {
        renderAnalysis(lastData, lastLessonId);
        $('agResult').classList.remove('hide');
      }
      window.Scene3D?.celebrate(30);
      msg('agMsg', `Hoàn tất cả ${agParts.length} phần! Bạn có thể xem lại từng phần ở tab Màn chơi.`, true);
      toast(`Đã phân tích xong toàn bộ ${agParts.length} phần giáo trình!`);
      refreshAll();
    } catch (err) {
      msg('agMsg', `Dừng ở phần ${doneSet.size + 1}/${agParts.length}: ${err.message}`);
    } finally {
      window.Scene3D?.setAnalyzing(false);
      $('aiLoader').classList.add('hide');
      setLoading(btn, false);
      analyzeBtn.disabled = false;
    }
  };

  function renderAnalysis(d, lessonId) {
    const engineName = d.engine ? String(d.engine).toUpperCase() : 'AI';
    const badge = $('agEngineBadge');
    if (d.cached) {
      badge.className = 'badge badge-ok';
      badge.textContent = `CACHE (${engineName}) · Tiết kiệm 100% token`;
    } else if (d.compacted?.savedPct >= 3) {
      badge.className = 'badge badge-mcq';
      badge.textContent = `Engine: ${engineName} · Rút gọn -${d.compacted.savedPct}%`;
    } else {
      badge.className = 'badge badge-mcq';
      badge.textContent = 'Engine: ' + engineName;
    }

    const chs = d.chapters || [];
    $('agChap').innerHTML = chs.length
      ? chs.map((c, ci) => `
          <div class="chapter-block">
            <div class="chapter-head">
              <span class="chapter-num">${String(ci + 1).padStart(2, '0')}</span>
              <strong style="font-size:15.5px">${esc(c.title)}</strong>
            </div>
            <div class="chapter-cols">
              <div class="chapter-subbox">
                <b>Kiến thức trọng tâm</b>
                <ul>${(c.knowledge || []).length ? c.knowledge.map((k) => `<li>${esc(k)}</li>`).join('') : '<li>—</li>'}</ul>
              </div>
              <div class="chapter-subbox">
                <b>Dạng bài luyện tập</b>
                <ul>${(c.drills || []).length ? c.drills.map((k) => `<li>${esc(k)}</li>`).join('') : '<li>—</li>'}</ul>
              </div>
            </div>
            <div class="chapQuiz" data-ci="${ci}"></div>
          </div>`).join('')
      : '<div class="empty-state"><strong>Chưa tách chương chi tiết</strong><span>Xem kiến thức tổng hợp, bài tập và lộ trình bên dưới.</span></div>';

    // Global flattened quiz index matching /api/quiz (mcqs flattened across chapters)
    let base = 0;
    document.querySelectorAll('.chapQuiz').forEach((wrap, ci) => {
      const qs = chs[ci]?.quiz || [];
      if (!qs.length) {
        wrap.innerHTML = '<p style="font-size:12.5px;color:var(--ink-muted)">Chương này chưa có câu hỏi trắc nghiệm.</p>';
        return;
      }
      wrap.innerHTML = '';
      qs.forEach((q, j) => {
        const i = base + j;
        const div = document.createElement('div');
        div.className = 'q-card';
        div.innerHTML =
          `<div class="q-text">Câu ${j + 1}/${qs.length}: ${esc(q.q)}</div>` +
          `<div class="opt-list">${(q.options || []).map((o, oi) => `
            <label class="opt-tile" data-oi="${oi}">
              <input type="radio" name="q${i}" value="${oi}">
              <span>${esc(o)}</span>
            </label>`).join('')}</div>` +
          `<div class="q-foot">
            <button type="button" class="btn btn-primary btn-sm" data-q="${i}">Kiểm tra đáp án</button>
            <span class="msg" id="qMsg${i}" style="margin:0"></span>
          </div>`;

        wrap.appendChild(div);

        div.querySelectorAll('input[type=radio]').forEach((r) => {
          r.onchange = () => {
            div.querySelectorAll('.opt-tile').forEach((o) =>
              o.classList.toggle('sel', o.querySelector('input').checked)
            );
          };
        });

        div.querySelector('[data-q]').onclick = async () => {
          const sel = div.querySelector('input[name="q' + i + '"]:checked');
          if (!sel) return toast('Hãy chọn một đáp án trước.');
          try {
            const r = await api('quiz', { body: { lessonId, index: i, choice: Number(sel.value) } });
            div.querySelectorAll('.opt-tile').forEach((o) => {
              const oi = Number(o.dataset.oi);
              o.classList.remove('ok', 'bad');
              if (oi === r.answer) o.classList.add('ok');
              else if (oi === Number(sel.value) && !r.correct) o.classList.add('bad');
            });
            msg('qMsg' + i, r.correct ? 'Chính xác! +15 XP.' : 'Chưa đúng — đáp án đúng đã được tô xanh.', r.correct);
            if (r.correct) window.Scene3D?.pulse(0x22c55e);
            refreshAll();
          } catch (err) {
            msg('qMsg' + i, err.message);
          }
        };
      });
      base += qs.length;
    });

    $('agKnow').innerHTML = (d.knowledge || []).length
      ? d.knowledge.map((k, idx) => `<li><span class="list-bullet">${idx + 1}</span><span>${esc(k)}</span></li>`).join('')
      : '<li><span class="list-bullet">—</span><span>Chưa có dữ liệu.</span></li>';

    $('agPrac').innerHTML = (d.practice || []).length
      ? d.practice.map((p, idx) => `<li><span class="list-bullet amber">${idx + 1}</span><span>${esc(p)}</span></li>`).join('')
      : '<li><span class="list-bullet amber">—</span><span>Chưa có bài tập.</span></li>';

    $('agTips').innerHTML = (d.tips || []).length
      ? d.tips.map((t) => `<li><span class="list-bullet sky">✦</span><span>${esc(t)}</span></li>`).join('')
      : '<li><span class="list-bullet sky">✦</span><span>Không có ghi chú thêm.</span></li>';

    $('agRoad').innerHTML = (d.roadmap || []).length
      ? d.roadmap.map((r) => `
          <div class="roadmap-step">
            <div class="roadmap-head">
              <strong>Giai đoạn ${esc(r.phase)}: ${esc(r.title)}</strong>
              ${r.est ? `<span class="badge badge-mcq mono">${esc(r.est)}</span>` : ''}
            </div>
            <div class="roadmap-items">
              ${(r.items || []).map((it) => `<span>• ${esc(it)}</span>`).join('')}
            </div>
          </div>`).join('')
      : '<p style="color:var(--ink-sub)">Chưa có lộ trình đề xuất.</p>';

    $('bPrac').onclick = async () => {
      try {
        const r = await api('practice/' + lessonId, {});
        if (r.bonus) {
          window.Scene3D?.celebrate(36);
          toast('★ Thanh chương màn chơi thành công! +50 XP thưởng!');
        } else {
          window.Scene3D?.pulse(0xfbbf24);
          toast('+20 XP · Đã ghi nhận hoàn thành thực hành!');
        }
        refreshAll();
      } catch (err) {
        toast(err.message);
      }
    };
  }

  async function openSavedLesson(lessonId, title) {
    try {
      const data = await api('lessons/' + lessonId + '/analysis');
      if (!data) return toast('Bài học này chưa có dữ liệu phân tích.');
      $('agTitle').value = title || '';
      renderAnalysis(data, lessonId);
      $('agResult').classList.remove('hide');
      showTab('agent');
      setTimeout(() => {
        $('agResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    } catch (err) {
      toast('Không tải được bài phân tích: ' + err.message);
    }
  }

  /* ---------------- Schedule ---------------- */
  function parseLocalDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return new Date(iso);
  }

  function parseDateParts(iso) {
    const d = parseLocalDate(iso);
    if (Number.isNaN(d.getTime())) return { day: '--', mon: '---' };
    return {
      day: String(d.getDate()).padStart(2, '0'),
      mon: 'Th ' + (d.getMonth() + 1),
    };
  }

  async function loadSchedule() {
    try {
      const d = await api('schedule');
      const items = [];
      (d.exams || []).forEach((s) =>
        items.push({
          type: 'exam',
          when: s.exam_date,
          title: 'Thi ' + s.name,
          sub: s.aim_score ? `Mục tiêu ${s.aim_score}/10` : 'Kỳ thi môn học',
        })
      );
      (d.reminders || []).forEach((r) =>
        items.push({
          type: 'rem',
          when: r.rdate,
          title: r.title,
          sub: r.note || 'Nhắc nhở ôn tập',
        })
      );
      items.sort((a, b) => String(a.when).localeCompare(String(b.when)));

      $('schedCountBadge').textContent = `${items.length} sự kiện`;

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Spotlight nearest upcoming exam
      const upcomingExams = items
        .filter((x) => x.type === 'exam')
        .map((x) => ({ ...x, days: Math.round((parseLocalDate(x.when) - today) / 86400000) }))
        .filter((x) => x.days >= 0)
        .sort((a, b) => a.days - b.days);

      const spot = $('examSpotlight');
      if (upcomingExams.length) {
        const next = upcomingExams[0];
        spot.classList.remove('hide');
        spot.innerHTML = `
          <div>
            <span class="badge ${next.days <= 3 ? 'badge-hot' : 'badge-gold'}" style="margin-bottom:8px">Kỳ thi gần nhất</span>
            <h2 style="font-size:21px;font-weight:800;letter-spacing:-0.02em">${esc(next.title)}</h2>
            <p style="font-size:13.5px;color:var(--ink-sub)">Ngày thi: <span class="mono">${esc(next.when)}</span> · ${esc(next.sub)}</p>
          </div>
          <div class="countdown-big">
            <span class="days-num">${next.days}</span>
            <span style="font-size:14px;font-weight:700;color:var(--ink-sub)">ngày nữa</span>
          </div>`;
      } else {
        spot.classList.add('hide');
      }

      const el = $('schedList');
      if (!items.length) {
        el.innerHTML = `
          <div class="empty-state">
            <strong>Chưa có lịch thi hay nhắc nhở</strong>
            <span>Đặt ngày thi ở tab Môn học hoặc thêm nhắc nhở ôn tập ở khung bên cạnh.</span>
          </div>`;
        return;
      }

      el.innerHTML = items.map((x) => {
        const days = Math.round((parseLocalDate(x.when) - today) / 86400000);
        const hot = days >= 0 && days <= 3;
        const dp = parseDateParts(x.when);
        return `
          <div class="sched-item ${hot ? 'hot' : ''}">
            <div class="date-tile">
              <span class="d-day">${dp.day}</span>
              <span class="d-mon">${dp.mon}</span>
            </div>
            <div class="sched-info">
              <strong>${esc(x.title)}</strong>
              <span>${esc(x.sub)} · <span class="mono">${esc(x.when)}</span></span>
            </div>
            <span class="badge ${hot ? 'badge-hot' : days >= 0 ? 'badge-neutral' : 'badge-neutral'} mono">
              ${days > 0 ? `Còn ${days} ngày` : days === 0 ? 'Hôm nay' : 'Đã qua'}
            </span>
          </div>`;
      }).join('');
    } catch (err) {
      toast('Không tải được lịch thi: ' + err.message);
    }
  }

  $('bAddR').onclick = async () => {
    const title = v('rT');
    const rdate = v('rD');
    if (!title || !rdate) return msg('rMsg', 'Vui lòng nhập tiêu đề và chọn ngày.');
    const btn = $('bAddR');
    setLoading(btn, true, 'Đang lưu…');
    try {
      await api('schedule/reminder', { body: { title, rdate, note: v('rN') } });
      $('rT').value = '';
      $('rN').value = '';
      msg('rMsg', 'Đã lưu nhắc nhở!', true);
      window.Scene3D?.pulse(0xfbbf24);
      loadSchedule();
    } catch (err) {
      msg('rMsg', err.message);
    } finally {
      setLoading(btn, false);
    }
  };

  /* ---------------- Stages (Màn chơi) ---------------- */
  async function loadStages() {
    try {
      const d = await api('progress');
      const el = $('stageList');
      if (!d.lessons.length) {
        el.innerHTML = `
          <div class="card-3d span-all">
            <div class="empty-state">
              <strong>Chưa có màn chơi nào</strong>
              <span>Tạo và phân tích bài học đầu tiên ở tab AI Agent để mở khóa màn chơi 3 chặng.</span>
            </div>
          </div>`;
        return;
      }

      el.innerHTML = d.lessons.map((l) => {
        const f = l.flags || {};
        const done = [f.analyze, f.quiz, f.practice].filter(Boolean).length;
        const pct = Math.round((done / 3) * 100);
        return `
          <article class="card-3d stage-card ${f.stage_complete ? 'cleared' : ''}" data-tilt="true" data-tilt-max="4.5">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
              <div>
                <span class="badge badge-neutral" style="margin-bottom:8px">${esc(l.sname)}</span>
                <h3 style="font-size:17px;font-weight:800;line-height:1.3">${esc(l.title)}</h3>
              </div>
              ${f.stage_complete
                ? '<span class="badge badge-gold">★ Thanh chương +50 XP</span>'
                : `<span class="badge badge-mcq mono">${done}/3</span>`}
            </div>

            <div class="stage-bar"><i style="width:${pct}%"></i></div>

            <div class="stage-steps">
              <div class="step-node ${f.analyze ? 'done' : ''}"><span class="step-dot"></span><span>Phân tích</span></div>
              <div class="step-node ${f.quiz ? 'done' : ''}"><span class="step-dot"></span><span>Quiz</span></div>
              <div class="step-node ${f.practice ? 'done' : ''}"><span class="step-dot"></span><span>Thực hành</span></div>
            </div>

            <div style="display:flex;justify-content:flex-end;padding-top:4px">
              <button type="button" class="btn btn-ghost btn-sm" data-open-lesson="${l.id}" data-lesson-title="${esc(l.title)}">
                Mở lại bài phân tích →
              </button>
            </div>
          </article>`;
      }).join('');

      el.querySelectorAll('[data-open-lesson]').forEach((b) => {
        b.onclick = () => openSavedLesson(Number(b.dataset.openLesson), b.dataset.lessonTitle);
      });
    } catch (err) {
      toast('Không tải được màn chơi: ' + err.message);
    }
  }

  /* ---------------- Progress (Tiến độ) ---------------- */
  async function loadProgress() {
    try {
      const d = await api('progress');
      animateNumber($('hudPts'), d.total);
      animateNumber($('totPts'), d.total);

      const n = d.lessons.length;
      const done = d.lessons.filter((l) => l.flags?.stage_complete).length;
      const pct = n ? Math.round((done / n) * 100) : 0;

      $('barAll').style.width = pct + '%';
      $('progPct').textContent = pct + '%';
      $('progRankBadge').textContent = 'Hạng: ' + rankFromPoints(d.total);
      $('barNote').textContent = n
        ? `${done}/${n} màn chơi đã thanh chương`
        : 'Chưa có màn chơi nào.';

      // Circular SVG progress ring (circumference = 2 * pi * 50 = 314.16)
      const circ = 314.16;
      $('progRing').style.strokeDashoffset = String(circ * (1 - pct / 100));

      const listEl = $('progList');
      if (!n) {
        listEl.innerHTML = `
          <div class="empty-state">
            <strong>Chưa có dữ liệu tiến độ</strong>
            <span>Bắt đầu phân tích bài học để ghi nhận điểm XP và chặng hoàn thành.</span>
          </div>`;
        return;
      }

      listEl.innerHTML = d.lessons.map((l) => {
        const f = l.flags || {};
        return `
          <div class="prog-row">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <strong>${esc(l.title)}</strong>
              <span class="badge badge-neutral">${esc(l.sname)}</span>
              ${f.stage_complete ? '<span class="badge badge-gold">★ Hoàn tất</span>' : ''}
            </div>
            <div class="prog-checks">
              <span class="badge ${f.analyze ? 'badge-ok' : 'badge-neutral'}">${f.analyze ? '✓' : '○'} Phân tích</span>
              <span class="badge ${f.quiz ? 'badge-ok' : 'badge-neutral'}">${f.quiz ? '✓' : '○'} Quiz</span>
              <span class="badge ${f.practice ? 'badge-ok' : 'badge-neutral'}">${f.practice ? '✓' : '○'} Thực hành</span>
            </div>
          </div>`;
      }).join('');
    } catch (err) {
      toast('Không tải được tiến độ: ' + err.message);
    }
  }

  /* ---------------- 3D Focus Pomodoro Dock ---------------- */
  let tTotal = 25 * 60;
  let tSec = tTotal;
  let tOn = false;
  let tId = null;
  const ringCirc = 169.65; // 2 * pi * 27

  function paintTimer() {
    const mm = String(Math.floor(tSec / 60)).padStart(2, '0');
    const ss = String(tSec % 60).padStart(2, '0');
    const str = `${mm}:${ss}`;
    $('tTime').textContent = str;
    $('tMiniTime').textContent = str;
    $('tLabel').textContent = tOn ? (tTotal === 300 ? 'Đang nghỉ' : 'Đang tập trung') : 'Sẵn sàng';

    const ratio = tTotal > 0 ? tSec / tTotal : 0;
    $('tRing').style.strokeDashoffset = String(ringCirc * (1 - ratio));
    $('timer').classList.toggle('running', tOn);
    $('tPulse').style.animation = tOn ? 'pulseGlow 1.6s ease-in-out infinite' : 'none';
    $('tPulse').style.opacity = tOn ? '1' : '0.45';
  }

  function tick() {
    if (tSec <= 0) {
      tOn = false;
      clearInterval(tId);
      const wasWork = tTotal > 300;
      tTotal = wasWork ? 5 * 60 : 25 * 60;
      tSec = tTotal;
      $('tToggle').textContent = 'Bắt đầu';
      window.Scene3D?.celebrate(20);
      toast(wasWork ? 'Hết 25 phút tập trung — nghỉ 5 phút nhé!' : 'Hết giờ nghỉ — sẵn sàng quay lại học!');
      paintTimer();
      return;
    }
    tSec--;
    paintTimer();
  }

  $('tToggle').onclick = () => {
    tOn = !tOn;
    $('tToggle').textContent = tOn ? 'Tạm dừng' : (tSec === tTotal ? 'Bắt đầu' : 'Tiếp tục');
    if (tOn) tId = setInterval(tick, 1000);
    else clearInterval(tId);
    paintTimer();
  };

  $('tReset').onclick = () => {
    tOn = false;
    clearInterval(tId);
    tSec = tTotal;
    $('tToggle').textContent = 'Bắt đầu';
    paintTimer();
  };

  document.querySelectorAll('[data-pomo]').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('[data-pomo]').forEach((b) => b.classList.remove('on'));
      btn.classList.add('on');
      tOn = false;
      clearInterval(tId);
      tTotal = Number(btn.dataset.pomo);
      tSec = tTotal;
      $('tToggle').textContent = 'Bắt đầu';
      paintTimer();
    };
  });

  $('tMinBtn').onclick = (e) => {
    e.stopPropagation();
    $('timer').classList.toggle('minimized');
  };

  $('tHead').onclick = () => {
    if ($('timer').classList.contains('minimized')) {
      $('timer').classList.remove('minimized');
    }
  };

  paintTimer();

  /* ---------------- Intro & Boot ---------------- */
  if (window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    gsap.from('.auth-showcase > *, .auth-card', {
      y: 18,
      rotateX: -4,
      transformPerspective: 1100,
      duration: 0.55,
      stagger: 0.06,
      ease: 'power3.out',
      clearProps: 'transform',
    });
  }

  (async () => {
    if (!token()) return;
    try {
      const u = await api('me');
      window._user = u.user;
      enterMain();
    } catch {
      // Expired token -> stay on auth screen
    }
  })();
})();
