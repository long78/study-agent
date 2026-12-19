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

  /* ---------------- Sonner-Style Stacked Toast System (Emil Kowalski Craft) ---------------- */
  function toast(text, opts = {}) {
    const stack = $('sonnerStack');
    if (!stack) return;
    const str = String(text || '');
    const tone = opts.tone || (
      /\+\d+\s*XP|thành công|hoàn tất|đã lưu|đã tạo|chúc mừng|đã xóa|đã sao chép/i.test(str)
        ? (/\+\d+\s*XP/i.test(str) ? 'xp' : 'ok')
        : (/lỗi|không thể|chưa |thiếu /i.test(str) ? 'err' : 'info')
    );
    const icons = { ok: '✓', xp: '★', err: '!', info: '✦' };

    const item = document.createElement('div');
    item.className = 'sonner-toast';
    item.dataset.tone = tone;
    item.innerHTML = `
      <span class="sonner-icon" aria-hidden="true">${icons[tone] || '✦'}</span>
      <div class="sonner-body">
        <span>${esc(str)}</span>
        ${opts.sub ? `<span class="sonner-sub">${esc(opts.sub)}</span>` : ''}
      </div>`;

    const dismiss = () => {
      if (item.classList.contains('leaving')) return;
      item.classList.add('leaving');
      setTimeout(() => item.remove(), 220);
    };
    item.onclick = dismiss;
    stack.appendChild(item);

    // Keep max 4 visible toasts (Sonner discipline)
    while (stack.children.length > 4) {
      stack.firstElementChild?.remove();
    }
    setTimeout(dismiss, opts.duration || 3200);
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

  /* ---------------- Navigation & Kowalski Shared-Layout Sliding Indicator ---------------- */
  let currentTab = 'dash';
  let cachedSubjects = [];
  let cachedLessons = [];
  let cachedAnalytics = null;
  let lastAnalysisState = null;

  function updateNavIndicator() {
    const rail = $('navRail');
    const ind = $('navIndicator');
    if (!rail || !ind) return;
    const activeBtn = rail.querySelector('.nav-item.on');
    if (!activeBtn || activeBtn.offsetWidth === 0) {
      ind.style.opacity = '0';
      return;
    }
    ind.style.opacity = '1';
    ind.style.width = activeBtn.offsetWidth + 'px';
    ind.style.transform = `translateX(${activeBtn.offsetLeft - 4}px)`;
  }

  window.addEventListener('resize', () => requestAnimationFrame(updateNavIndicator));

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

    requestAnimationFrame(updateNavIndicator);
    window.Scene3D?.setMode(tab);

    // Emil Kowalski frequency-based motion: fast, crisp, zero tilt sickness
    if (!skipAnim && window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const items = active.querySelectorAll('.page-hero, .kpi-card, .quick-actions-bar, .card-3d:not(.hide), .exam-spotlight:not(.hide)');
      gsap.fromTo(
        items,
        { autoAlpha: 0, y: 10 },
        { autoAlpha: 1, y: 0, duration: 0.24, stagger: 0.025, ease: 'power3.out', clearProps: 'transform' }
      );
    }

    if (tab === 'focus') {
      $('timer')?.classList.add('hide');
      window.FocusRoom?.enter();
      if (cachedSubjects.length) window.FocusRoom?.syncSubjects(cachedSubjects);
      if (cachedAnalytics) window.FocusRoom?.syncStats(cachedAnalytics);
    } else {
      window.FocusRoom?.leave();
      if ($('scrMain')?.classList.contains('on')) $('timer')?.classList.remove('hide');
    }

    if (tab === 'essay') loadEssays();
    if (tab === 'cards') loadFlashcards();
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
      const [subs, prog, an, lessons] = await Promise.all([
        api('subjects'),
        api('progress').catch(() => ({ total: 0, lessons: [] })),
        api('analytics').catch(() => null),
        api('lessons').catch(() => []),
      ]);

      cachedSubjects = subs || [];
      cachedLessons = lessons || [];
      cachedAnalytics = an;

      renderSubjects(cachedSubjects);
      updateDashboardKPIs(cachedSubjects, prog, an);
      syncDynamicSelects();
      window.FocusRoom?.syncSubjects(cachedSubjects);
      if (an) window.FocusRoom?.syncStats(an);

      const noAim = cachedSubjects.filter((s) => !s.aim_score);
      $('aimAsk').classList.toggle('hide', !noAim.length);
      requestAnimationFrame(updateNavIndicator);
    } catch (err) {
      toast('Không tải được dữ liệu: ' + err.message);
    }
  }

  function syncDynamicSelects() {
    const subs = cachedSubjects;
    const lessons = cachedLessons;

    $('agSub').innerHTML = subs.length
      ? subs.map((s) => `<option value="${s.id}">${esc(s.name)} (${fmtFormat(s.format)})</option>`).join('')
      : '<option value="">Chưa có môn — sẽ tự tạo từ tên bài</option>';

    $('aimSub').innerHTML = subs.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');

    const subOptsWithBlank = '<option value="">Tự học chung</option>' +
      subs.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');

    if ($('tSubject')) {
      const cur = $('tSubject').value;
      $('tSubject').innerHTML = '<option value="">Tự học chung (tự lưu Neon)</option>' +
        subs.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
      if (cur) $('tSubject').value = cur;
    }
    if ($('logSubSel')) $('logSubSel').innerHTML = subOptsWithBlank;
    if ($('fcSubSel')) $('fcSubSel').innerHTML = subOptsWithBlank;

    const analyzedLessons = lessons.filter((l) => l.has_analysis);
    if ($('fcLessonSel')) {
      $('fcLessonSel').innerHTML = analyzedLessons.length
        ? analyzedLessons.map((l) => `<option value="${l.id}">${esc(l.title)} (${esc(l.sname)})</option>`).join('')
        : '<option value="">Chưa có bài phân tích AI</option>';
    }
    if ($('tutorLessonSel')) {
      const cur = $('tutorLessonSel').value;
      $('tutorLessonSel').innerHTML = '<option value="">Ngữ cảnh chung (không gắn bài cụ thể)</option>' +
        lessons.map((l) => `<option value="${l.id}" data-sub="${l.subject_id}">${esc(l.title)} — ${esc(l.sname)}</option>`).join('');
      if (cur) $('tutorLessonSel').value = cur;
    }
    if ($('esSubSel')) {
      const curS = $('esSubSel').value;
      $('esSubSel').innerHTML = '<option value="">Không gắn môn cụ thể</option>' +
        subs.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
      if (curS) $('esSubSel').value = curS;
    }
    if ($('esLessonSel')) {
      const curL = $('esLessonSel').value;
      $('esLessonSel').innerHTML = '<option value="">Không gắn bài học cụ thể</option>' +
        lessons.map((l) => `<option value="${l.id}" data-sub="${l.subject_id}">${esc(l.title)} — ${esc(l.sname)}</option>`).join('');
      if (curL) $('esLessonSel').value = curL;
    }
  }

  function fmtMinShort(mins) {
    const m = Math.round(Number(mins) || 0);
    if (m >= 60) {
      const h = Math.floor(m / 60);
      const r = m % 60;
      return r ? `${h}h ${r}p` : `${h}h`;
    }
    return `${m}p`;
  }

  function updateDashboardKPIs(subs, prog, an) {
    const pts = prog?.total || 0;
    const lessons = prog?.lessons || [];
    const cleared = lessons.filter((l) => l.flags?.stage_complete).length;

    animateNumber($('hudPts'), pts);
    animateNumber($('kpiPts'), pts);
    animateNumber($('kpiSubs'), subs.length);
    const streak = an?.currentStreak || 0;
    if ($('hudStreak')) $('hudStreak').textContent = String(streak);
    $('kpiRank').textContent = `Hạng: ${rankFromPoints(pts)} · Chuỗi ${streak} ngày`;
    $('kpiCleared').textContent = `${cleared}/${lessons.length}`;
    $('subCountBadge').textContent = `${subs.length} môn`;

    if (an) {
      const todayMin = an.todayMin || 0;
      const goalMin = an.dailyGoalMin || 120;
      const goalPct = Math.min(100, Math.round((todayMin / Math.max(1, goalMin)) * 100));
      if ($('kpiStudyToday')) $('kpiStudyToday').textContent = fmtMinShort(todayMin);
      if ($('kpiStudyGoalSub')) $('kpiStudyGoalSub').textContent = `${goalPct}% mục tiêu ${goalMin}p/ngày`;
      if ($('kpiGoalBar')) $('kpiGoalBar').style.width = goalPct + '%';

      const due = an.flashcardStats?.due || 0;
      if ($('navCardsDue')) {
        $('navCardsDue').textContent = String(due);
        $('navCardsDue').classList.toggle('hide', due <= 0);
      }
      if ($('qaCardsLabel')) {
        $('qaCardsLabel').textContent = due > 0 ? `Ôn ${due} thẻ nhớ đến hạn` : 'Ôn Thẻ nhớ (SM-2)';
      }
    }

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

      activeStageLessonId = lesson.id;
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

    lastAnalysisState = { data: d, lessonId, title: v('agTitle') || 'Bai-hoc-StudyAgent' };

    const goStageBtn = $('btnGoStageMap');
    if (goStageBtn) {
      goStageBtn.onclick = () => {
        activeStageLessonId = lessonId;
        showTab('stages');
      };
    }

    const genCardsBtn = $('btnGenCardsFromAna');
    if (genCardsBtn) {
      genCardsBtn.onclick = async () => {
        setLoading(genCardsBtn, true, 'Đang tạo…');
        try {
          const r = await api('flashcards/generate', { body: { lesson_id: lessonId } });
          toast(r.created > 0 ? `Đã tạo ${r.created} thẻ nhớ SM-2 mới!` : 'Tất cả thẻ của bài này đã tồn tại.');
          refreshAll();
          showTab('cards');
        } catch (err) {
          toast('Lỗi tạo thẻ: ' + err.message);
        } finally {
          setLoading(genCardsBtn, false);
        }
      };
    }

    const expBtn = $('btnExportMd');
    if (expBtn) {
      expBtn.onclick = () => exportAnalysisMarkdown(lastAnalysisState);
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

    const pracEssayBtn = $('btnPracToEssay');
    if (pracEssayBtn) {
      pracEssayBtn.onclick = () => {
        const defaultPrompt = (d.practice || []).length
          ? (d.practice || []).map((p, idx) => `${idx + 1}. ${p}`).join('\n')
          : `Trình bày và phân tích các kiến thức trọng tâm của bài "${v('agTitle') || 'hiện tại'}".`;
        openEssayWithContext({ lessonId, prompt: defaultPrompt });
      };
    }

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
          id: r.id,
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
            <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
              <span class="badge ${hot ? 'badge-hot' : 'badge-neutral'} mono">
                ${days > 0 ? `Còn ${days} ngày` : days === 0 ? 'Hôm nay' : 'Đã qua'}
              </span>
              ${x.type === 'rem' && x.id ? `<button type="button" class="btn btn-ghost btn-xs" data-delrem="${x.id}" title="Xóa nhắc nhở">✕</button>` : ''}
            </div>
          </div>`;
      }).join('');

      el.querySelectorAll('[data-delrem]').forEach((btn) => {
        btn.onclick = async () => {
          try {
            await api('schedule/' + btn.dataset.delrem, { method: 'DELETE' });
            toast('Đã xóa nhắc nhở.');
            loadSchedule();
          } catch (err) {
            toast('Lỗi xóa nhắc nhở: ' + err.message);
          }
        };
      });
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

  /* ---------------- Stages (Bản đồ màn chơi: Chương -> Bài -> Mũi tên mở khóa) ---------------- */
  let stageCourses = [];
  let activeStageLessonId = null;
  let stageResizeObserver = null;
  let stageUnlockAnimating = false;
  let stageModalState = null;

  const SVG_LOCK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
  const SVG_CHECK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  const SVG_MINI_ARROW = '<svg width="22" height="14" viewBox="0 0 24 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="7" x2="19" y2="7"/><polyline points="14 2 20 7 14 12"/></svg>';

  function getSelectedCourse() {
    if (!stageCourses.length) return null;
    return stageCourses.find((c) => c.lessonId === activeStageLessonId) || stageCourses[0];
  }

  async function loadStages(opts = {}) {
    try {
      const d = await api('stages');
      stageCourses = d.courses || [];
      if (d.totalPoints != null) animateNumber($('hudPts'), d.totalPoints);

      const courseBar = $('stageCourseBar');
      const hud = $('stageHud');
      const el = $('stageList');
      const openAnaBtn = $('btnOpenStageAnalysis');

      if (!stageCourses.length) {
        courseBar.classList.add('hide');
        hud.classList.add('hide');
        openAnaBtn?.classList.add('hide');
        el.innerHTML = `
          <div class="card-3d">
            <div class="empty-state">
              <strong>Chưa có bản đồ màn chơi nào</strong>
              <span>Vào tab AI Agent để phân tích bài học hoặc giáo trình — hệ thống sẽ tự chia thành từng màn theo chương để bạn chinh phục và mở khóa dần.</span>
              <div style="margin-top:14px">
                <button type="button" class="btn btn-primary btn-sm" id="btnEmptyGoAgent">Đi tới AI Agent →</button>
              </div>
            </div>
          </div>`;
        const goBtn = $('btnEmptyGoAgent');
        if (goBtn) goBtn.onclick = () => showTab('agent');
        return;
      }

      if (opts.lessonId) activeStageLessonId = opts.lessonId;
      if (!stageCourses.some((c) => c.lessonId === activeStageLessonId)) {
        activeStageLessonId = stageCourses[0].lessonId;
      }

      renderStageCourseBar();
      const course = getSelectedCourse();
      renderStageHud(course);
      renderStageMap(course, opts);

      if (openAnaBtn) {
        openAnaBtn.classList.remove('hide');
        openAnaBtn.onclick = () => openSavedLesson(course.lessonId, course.title);
      }
    } catch (err) {
      toast('Không tải được bản đồ màn chơi: ' + err.message);
    }
  }

  function renderStageCourseBar() {
    const bar = $('stageCourseBar');
    if (stageCourses.length <= 1) {
      bar.classList.add('hide');
      return;
    }
    bar.classList.remove('hide');
    bar.innerHTML = stageCourses.map((c) => {
      const isOn = c.lessonId === activeStageLessonId;
      return `
        <button type="button" class="stage-course-pill ${isOn ? 'on' : ''}" data-course-id="${c.lessonId}">
          <div class="sc-meta">
            <span class="sc-sub">${esc(c.subjectName)}</span>
            <span class="sc-title" title="${esc(c.title)}">${esc(c.title)}</span>
          </div>
          <span class="sc-prog">${c.clearedChapters}/${c.totalChapters}</span>
        </button>`;
    }).join('');

    bar.querySelectorAll('[data-course-id]').forEach((btn) => {
      btn.onclick = () => {
        if (stageUnlockAnimating) return;
        activeStageLessonId = Number(btn.dataset.courseId);
        renderStageCourseBar();
        const course = getSelectedCourse();
        renderStageHud(course);
        renderStageMap(course);
        const openAnaBtn = $('btnOpenStageAnalysis');
        if (openAnaBtn) openAnaBtn.onclick = () => openSavedLesson(course.lessonId, course.title);
      };
    });
  }

  function renderStageHud(course) {
    const hud = $('stageHud');
    if (!course) {
      hud.classList.add('hide');
      return;
    }
    hud.classList.remove('hide');
    const pct = course.totalUnits ? Math.round((course.completedUnits / course.totalUnits) * 100) : 0;
    const allDone = course.totalChapters > 0 && course.clearedChapters >= course.totalChapters;

    hud.innerHTML = `
      <div class="stage-hud-top">
        <div class="stage-hud-title">
          <span class="badge ${fmtBadgeClass(course.format)}">${esc(course.subjectName)}</span>
          <h2>${esc(course.title)}</h2>
          ${allDone ? '<span class="badge badge-gold">★ Toàn thắng giáo trình!</span>' : ''}
        </div>
        <div class="stage-hud-stats">
          <span class="stage-stat-chip">Màn (Chương): <strong>${course.clearedChapters}/${course.totalChapters}</strong></span>
          <span class="stage-stat-chip">Bài học: <strong>${course.completedUnits}/${course.totalUnits}</strong></span>
          <span class="badge badge-mcq mono">${pct}%</span>
        </div>
      </div>
      <div class="stage-bar"><i style="width:${pct}%"></i></div>
    `;
  }

  function renderStageMap(course, opts = {}) {
    const el = $('stageList');
    if (!course) return;
    const pending = opts.pendingUnlock || null;

    const nodesHtml = course.chapters.map((ch, idx) => {
      // Nếu đang chờ animation mũi tên mở khóa màn này -> tạm giữ visual ở trạng thái locked cho tới khi mũi tên chạm tới!
      const maskAsLocked = pending && pending.toChapter === idx;
      const effStatus = maskAsLocked ? 'locked' : ch.status;
      const effUnlocked = maskAsLocked ? false : ch.unlocked;
      const alignClass = idx % 2 === 0 ? 'align-left' : 'align-right';
      const unitPct = ch.totalUnits ? Math.round((ch.completedUnits / ch.totalUnits) * 100) : 0;
      const stageNumStr = String(idx + 1).padStart(2, '0');

      const statusBadge = effStatus === 'cleared'
        ? '<span class="badge badge-gold">★ Đã thanh chương</span>'
        : effStatus === 'active'
          ? '<span class="badge badge-mcq">● Đang mở khóa</span>'
          : '<span class="badge badge-neutral">🔒 Chưa mở</span>';

      const unitsHtml = ch.units.map((u, ui) => {
        const uLocked = maskAsLocked || !u.unlocked;
        const uCls = u.completed ? 'done' : (!uLocked ? 'current' : 'locked');
        const uIcon = u.completed ? '✓' : (!uLocked ? '●' : '🔒');
        return `
          <button type="button" class="stage-unit-chip ${uCls}"
            data-stage-ch="${idx}" data-stage-unit="${ui}"
            title="${esc(u.title)}">
            <span>${uIcon}</span>
            <span class="chip-text">${esc(u.title)}</span>
          </button>`;
      }).join('');

      const ctaHtml = effStatus === 'cleared'
        ? `<button type="button" class="btn btn-ghost btn-sm" data-enter-ch="${idx}">Ôn lại màn ↻</button>`
        : effStatus === 'active'
          ? `<button type="button" class="btn btn-primary btn-sm" data-enter-ch="${idx}">Vào màn chơi →</button>`
          : `<span class="badge badge-neutral" style="opacity:.8">Hoàn thành Màn ${idx} để mở</span>`;

      const orbInner = effUnlocked
        ? `<span class="stage-orb-num">${stageNumStr}</span><span class="stage-orb-tag">MÀN</span>`
        : `<span class="stage-orb-lock">${SVG_LOCK}</span>`;

      return `
        <div class="stage-node-row ${alignClass} is-${effStatus}" data-chapter-idx="${idx}">
          <article class="card-3d stage-chapter-card" data-card-ch="${idx}">
            <div class="stage-card-top">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="badge badge-neutral mono">MÀN ${stageNumStr}</span>
                <span class="badge badge-essay">${ch.totalUnits} bài</span>
              </div>
              ${statusBadge}
            </div>

            <h3 class="stage-card-title">${esc(ch.title)}</h3>

            <div class="stage-unit-pills">${unitsHtml}</div>

            <div class="stage-card-foot">
              <div class="stage-mini-prog">
                <div class="stage-bar"><i style="width:${maskAsLocked ? 0 : unitPct}%"></i></div>
                <span>${maskAsLocked ? 0 : ch.completedUnits}/${ch.totalUnits}</span>
              </div>
              ${ctaHtml}
            </div>
          </article>

          <div class="stage-orb-wrap">
            <span class="stage-orb-pulse" aria-hidden="true"></span>
            <span class="stage-unlock-ring" aria-hidden="true"></span>
            <button type="button" class="stage-orb" data-orb-ch="${idx}" aria-label="Màn ${idx + 1}: ${esc(ch.title)}">
              ${orbInner}
              ${effStatus === 'cleared' ? `<span class="stage-orb-check">${SVG_CHECK}</span>` : ''}
            </button>
          </div>
        </div>`;
    }).join('');

    el.innerHTML = `
      <div class="stage-map-board" id="stageMapBoard">
        <svg class="stage-map-svg" id="stageMapSvg" aria-hidden="true">
          <defs>
            <linearGradient id="stageBeamGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#14e2c6"/>
              <stop offset="50%" stop-color="#38bdf8"/>
              <stop offset="100%" stop-color="#fbbf24"/>
            </linearGradient>
            <filter id="stageBeamGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.5" result="blur"/>
              <feMerge>
                <feMergeNode in="blur"/>
                <feMergeNode in="SourceGraphic"/>
              </feMerge>
            </filter>
          </defs>
          <g id="stagePathsLayer"></g>
          <g id="stageFlyingArrow" class="stage-flying-arrow">
            <circle cx="0" cy="0" r="14" fill="rgba(251,191,36,0.22)"/>
            <circle cx="0" cy="0" r="7" fill="#14e2c6" opacity="0.85"/>
            <polygon points="15,0 -9,-9 -4,0 -9,9" fill="#fbbf24" stroke="#fff7ed" stroke-width="1.2" stroke-linejoin="round"/>
          </g>
        </svg>
        <div class="stage-track" id="stageTrack">${nodesHtml}</div>
      </div>`;

    bindStageMapEvents(course);

    // Draw SVG bezier arrow paths after layout settles
    requestAnimationFrame(() => {
      drawStageConnectors(course, pending);
      setupStageResizeObserver(course);
      if (pending) {
        playArrowUnlockSequence(course, pending.fromChapter, pending.toChapter, pending.xpEarned);
      }
    });
  }

  function bindStageMapEvents(course) {
    const board = $('stageMapBoard');
    if (!board) return;

    const triggerLockedFeedback = (row, chIdx) => {
      row.classList.remove('lock-shake');
      void row.offsetWidth;
      row.classList.add('lock-shake');
      toast(`🔒 Hoàn thành Màn ${String(chIdx).padStart(2, '0')} để mở khóa Màn ${String(chIdx + 1).padStart(2, '0')}!`);
    };

    const handleEnterChapter = (chIdx, unitIdx = null) => {
      if (stageUnlockAnimating) return;
      const ch = course.chapters[chIdx];
      const row = board.querySelector(`.stage-node-row[data-chapter-idx="${chIdx}"]`);
      if (!ch || !ch.unlocked || row?.classList.contains('is-locked')) {
        if (row) triggerLockedFeedback(row, chIdx);
        return;
      }
      // Pick first incomplete unlocked unit if unitIdx not specified
      let targetUnit = unitIdx;
      if (targetUnit == null) {
        const firstTodo = ch.units.find((u) => !u.completed && u.unlocked);
        targetUnit = firstTodo ? firstTodo.unitIndex : 0;
      } else if (!ch.units[targetUnit]?.unlocked) {
        toast(`🔒 Hãy hoàn thành Bài ${targetUnit} trước khi mở Bài ${targetUnit + 1}!`);
        return;
      }
      openStageModal(course, chIdx, targetUnit);
    };

    board.querySelectorAll('[data-orb-ch]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        handleEnterChapter(Number(btn.dataset.orbCh));
      };
    });

    board.querySelectorAll('[data-enter-ch]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        handleEnterChapter(Number(btn.dataset.enterCh));
      };
    });

    board.querySelectorAll('[data-stage-unit]').forEach((chip) => {
      chip.onclick = (e) => {
        e.stopPropagation();
        handleEnterChapter(Number(chip.dataset.stageCh), Number(chip.dataset.stageUnit));
      };
    });

    board.querySelectorAll('[data-card-ch]').forEach((card) => {
      card.onclick = () => handleEnterChapter(Number(card.dataset.cardCh));
    });
  }

  function setupStageResizeObserver(course) {
    if (stageResizeObserver) {
      stageResizeObserver.disconnect();
      stageResizeObserver = null;
    }
    const board = $('stageMapBoard');
    if (!board || typeof ResizeObserver === 'undefined') return;
    stageResizeObserver = new ResizeObserver(() => {
      if (!stageUnlockAnimating) drawStageConnectors(course, null);
    });
    stageResizeObserver.observe(board);
  }

  function computeOrbAnchorPoints(board, orbA, orbB) {
    const bRect = board.getBoundingClientRect();
    const rA = orbA.getBoundingClientRect();
    const rB = orbB.getBoundingClientRect();
    const cx1 = rA.left - bRect.left + rA.width / 2;
    const cy1 = rA.top - bRect.top + rA.height / 2;
    const cx2 = rB.left - bRect.left + rB.width / 2;
    const cy2 = rB.top - bRect.top + rB.height / 2;

    const radA = rA.width / 2 + 6;
    const radB = rB.width / 2 + 9;
    const dx = cx2 - cx1;
    const dy = cy2 - cy1;

    // Start from bottom of orbA and enter top of orbB along smooth S-curve
    const x1 = cx1;
    const y1 = cy1 + radA;
    const x2 = cx2;
    const y2 = cy2 - radB;
    const midY = (y1 + y2) / 2;

    if (Math.abs(dx) > 18) {
      // Sweeping S-curve between staggered left & right orbs
      return {
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        x1, y1, x2, y2,
      };
    }
    // Gentle vertical curve on narrow/mobile screens
    const bend = 22;
    return {
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + bend).toFixed(1)} ${midY.toFixed(1)}, ${(x2 - bend).toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      x1, y1, x2, y2,
    };
  }

  function drawStageConnectors(course, pendingUnlock) {
    const board = $('stageMapBoard');
    const svg = $('stageMapSvg');
    const layer = $('stagePathsLayer');
    if (!board || !svg || !layer) return;

    const w = board.offsetWidth;
    const h = board.offsetHeight;
    svg.setAttribute('viewBox', `0 0 ${Math.max(1, w)} ${Math.max(1, h)}`);
    layer.innerHTML = '';

    const orbs = Array.from(board.querySelectorAll('.stage-orb'));
    const ns = 'http://www.w3.org/2000/svg';

    for (let i = 0; i < orbs.length - 1; i++) {
      const geom = computeOrbAnchorPoints(board, orbs[i], orbs[i + 1]);
      const isPendingEdge = pendingUnlock && pendingUnlock.fromChapter === i && pendingUnlock.toChapter === i + 1;
      const isLit = course.chapters[i]?.completed && !isPendingEdge;

      // 1. Dashed background track
      const bgPath = document.createElementNS(ns, 'path');
      bgPath.setAttribute('d', geom.d);
      bgPath.setAttribute('class', 'stage-path-bg');
      layer.appendChild(bgPath);

      // 2. Energy beam path (solid glow)
      const energyPath = document.createElementNS(ns, 'path');
      energyPath.setAttribute('d', geom.d);
      energyPath.setAttribute('class', 'stage-path-energy');
      energyPath.dataset.edgeFrom = String(i);
      energyPath.dataset.edgeTo = String(i + 1);
      layer.appendChild(energyPath);

      const totalLen = energyPath.getTotalLength();
      energyPath.style.strokeDasharray = String(totalLen);
      energyPath.style.strokeDashoffset = isLit ? '0' : String(totalLen);

      // 3. Flowing light pulse overlay (visible once unlocked)
      const flowPath = document.createElementNS(ns, 'path');
      flowPath.setAttribute('d', geom.d);
      flowPath.setAttribute('class', 'stage-path-flow');
      flowPath.dataset.flowEdge = String(i);
      flowPath.style.opacity = isLit ? '0.85' : '0';
      layer.appendChild(flowPath);

      // 4. Static glowing arrowhead at destination end
      const pEnd = energyPath.getPointAtLength(Math.max(0, totalLen - 1));
      const pPrev = energyPath.getPointAtLength(Math.max(0, totalLen - 12));
      const ang = (Math.atan2(pEnd.y - pPrev.y, pEnd.x - pPrev.x) * 180) / Math.PI;
      const head = document.createElementNS(ns, 'polygon');
      head.setAttribute('points', '10,0 -6,-6 -2,0 -6,6');
      head.setAttribute('class', 'stage-arrow-static');
      head.setAttribute('transform', `translate(${pEnd.x.toFixed(1)}, ${pEnd.y.toFixed(1)}) rotate(${ang.toFixed(1)})`);
      head.dataset.headEdge = String(i);
      head.style.opacity = isLit ? '1' : '0';
      layer.appendChild(head);
    }
  }

  function spawnFloatLabel(orbWrap, text) {
    if (!orbWrap) return;
    const tag = document.createElement('div');
    tag.className = 'stage-xp-float';
    tag.textContent = text;
    orbWrap.appendChild(tag);
    if (window.gsap) {
      gsap.fromTo(tag,
        { y: 8, opacity: 0, scale: 0.7 },
        {
          y: -44, opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.8)',
          onComplete: () => {
            gsap.to(tag, { y: -68, opacity: 0, duration: 0.55, delay: 0.75, ease: 'power2.in', onComplete: () => tag.remove() });
          },
        }
      );
    } else {
      setTimeout(() => tag.remove(), 1600);
    }
  }

  function playArrowUnlockSequence(course, fromIdx, toIdx, xpEarned = 50) {
    const board = $('stageMapBoard');
    const layer = $('stagePathsLayer');
    const flyingArrow = $('stageFlyingArrow');
    if (!board || !layer || !flyingArrow) return;

    const fromRow = board.querySelector(`.stage-node-row[data-chapter-idx="${fromIdx}"]`);
    const toRow = board.querySelector(`.stage-node-row[data-chapter-idx="${toIdx}"]`);
    const energyPath = layer.querySelector(`path[data-edge-from="${fromIdx}"][data-edge-to="${toIdx}"]`);
    const flowPath = layer.querySelector(`path[data-flow-edge="${fromIdx}"]`);
    const headPoly = layer.querySelector(`polygon[data-head-edge="${fromIdx}"]`);
    if (!fromRow || !toRow || !energyPath) return;

    stageUnlockAnimating = true;

    // 1. Scroll smoothly so both stages & arrow path are visible
    fromRow.scrollIntoView({ behavior: 'smooth', block: 'center' });

    const fromOrbWrap = fromRow.querySelector('.stage-orb-wrap');
    const toOrbWrap = toRow.querySelector('.stage-orb-wrap');
    spawnFloatLabel(fromOrbWrap, xpEarned > 0 ? `+${xpEarned} XP · THANH CHƯƠNG!` : '★ HOÀN THÀNH!');
    window.Scene3D?.pulse(0x14e2c6);

    const totalLen = energyPath.getTotalLength();
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const finishUnlockTarget = () => {
      flyingArrow.style.opacity = '0';
      energyPath.style.strokeDashoffset = '0';
      if (flowPath) flowPath.style.opacity = '0.85';
      if (headPoly) headPoly.style.opacity = '1';

      // Transform target chapter from locked -> active unlocked!
      const ch = course.chapters[toIdx];
      const stageNumStr = String(toIdx + 1).padStart(2, '0');
      toRow.classList.remove('is-locked');
      toRow.classList.add('is-active', 'just-unlocked');

      const orbBtn = toRow.querySelector('.stage-orb');
      if (orbBtn) {
        orbBtn.innerHTML = `<span class="stage-orb-num">${stageNumStr}</span><span class="stage-orb-tag">MÀN</span>`;
      }

      // Update badges, first unit chip & CTA button on target card
      const card = toRow.querySelector('.stage-chapter-card');
      if (card && ch) {
        const badges = card.querySelectorAll('.stage-card-top > .badge');
        if (badges.length) {
          badges[badges.length - 1].className = 'badge badge-mcq';
          badges[badges.length - 1].textContent = '● Đang mở khóa';
        }
        const firstChip = card.querySelector('.stage-unit-chip[data-stage-unit="0"]');
        if (firstChip) {
          firstChip.classList.remove('locked');
          firstChip.classList.add('current');
          const iconSpan = firstChip.querySelector('span:first-child');
          if (iconSpan) iconSpan.textContent = '●';
        }
        const foot = card.querySelector('.stage-card-foot');
        const lockNote = foot?.querySelector('.badge-neutral');
        if (lockNote) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-primary btn-sm';
          btn.dataset.enterCh = String(toIdx);
          btn.textContent = 'Vào màn chơi →';
          btn.onclick = (e) => {
            e.stopPropagation();
            if (!stageUnlockAnimating) openStageModal(course, toIdx, 0);
          };
          lockNote.replaceWith(btn);
        }
      }

      if (window.gsap && !reduced) {
        gsap.fromTo(toRow.querySelector('.stage-orb'),
          { scale: 0.65, rotate: -18 },
          { scale: 1, rotate: 0, duration: 0.72, ease: 'elastic.out(1.15, 0.5)' }
        );
        gsap.fromTo(toRow.querySelector('.stage-chapter-card'),
          { scale: 0.94, y: 8 },
          { scale: 1, y: 0, duration: 0.55, ease: 'back.out(1.6)', clearProps: 'transform' }
        );
      }

      spawnFloatLabel(toOrbWrap, '🔓 ĐÃ MỞ KHÓA!');
      window.Scene3D?.celebrate(34);
      toast(`🔓 Đã mở khóa Màn ${stageNumStr}: ${ch?.title || ''}`);

      setTimeout(() => {
        toRow.classList.remove('just-unlocked');
        stageUnlockAnimating = false;
      }, 950);
    };

    if (reduced) {
      setTimeout(finishUnlockTarget, 200);
      return;
    }

    // 2. Animate glowing beam + flying stylized arrow riding the exact bezier curve
    const durationMs = 1150;
    setTimeout(() => {
      toRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const startTime = performance.now();
      flyingArrow.style.opacity = '1';

      const step = (now) => {
        const rawT = Math.min(1, (now - startTime) / durationMs);
        // Smooth ease-in-out cubic
        const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        const dist = t * totalLen;

        energyPath.style.strokeDashoffset = String(Math.max(0, totalLen - dist));

        const pt = energyPath.getPointAtLength(dist);
        const ptAhead = energyPath.getPointAtLength(Math.min(totalLen, dist + 4));
        const ptBehind = energyPath.getPointAtLength(Math.max(0, dist - 4));
        const angle = (Math.atan2(ptAhead.y - ptBehind.y, ptAhead.x - ptBehind.x) * 180) / Math.PI;
        const pulseScale = 1 + Math.sin(rawT * Math.PI) * 0.28;
        flyingArrow.setAttribute('transform', `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${angle.toFixed(1)}) scale(${pulseScale.toFixed(2)})`);

        if (rawT < 1) {
          requestAnimationFrame(step);
        } else {
          finishUnlockTarget();
        }
      };

      requestAnimationFrame(step);
    }, 340);
  }

  /* ---------------- Stage Play Modal (Chinh phục từng Bài trong Chương) ---------------- */
  function openStageModal(course, chapterIndex, unitIndex = 0) {
    const ch = course.chapters[chapterIndex];
    if (!ch) return;
    const safeUnit = Math.max(0, Math.min(unitIndex, ch.units.length - 1));

    stageModalState = {
      lessonId: course.lessonId,
      chapterIndex,
      unitIndex: safeUnit,
      answered: {},    // { qIndex: { correct, answer, choice } }
      drillChecked: !!ch.units[safeUnit]?.completed,
    };

    const backdrop = $('stageModal');
    backdrop.classList.remove('hide');
    document.body.style.overflow = 'hidden';

    renderStageModal();

    if (window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.fromTo('.stage-modal-dialog',
        { autoAlpha: 0, y: 24, scale: 0.96 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.34, ease: 'power3.out', clearProps: 'transform' }
      );
    }
  }

  function closeStageModal() {
    $('stageModal').classList.add('hide');
    document.body.style.overflow = '';
    stageModalState = null;
  }

  $('smClose').onclick = closeStageModal;
  $('stageModal').addEventListener('click', (e) => {
    if (e.target === $('stageModal')) closeStageModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && stageModalState) closeStageModal();
  });

  function renderStageModal(animateStepperArrowIdx = -1) {
    if (!stageModalState) return;
    const course = getSelectedCourse();
    const ch = course?.chapters?.[stageModalState.chapterIndex];
    const unit = ch?.units?.[stageModalState.unitIndex];
    if (!ch || !unit) return closeStageModal();

    const ci = stageModalState.chapterIndex;
    const ui = stageModalState.unitIndex;

    $('smStageBadge').textContent = `MÀN ${String(ci + 1).padStart(2, '0')}`;
    $('smUnitCountBadge').textContent = `${ch.totalUnits} bài`;
    $('smChapterTitle').textContent = ch.title;
    $('smChapterMeta').textContent = `Hoàn thành ${ch.completedUnits}/${ch.totalUnits} bài trong chương · Đang học Bài ${ui + 1}`;

    // Render inner lessons stepper with arrows between Bài 1 -> Bài 2 -> Bài 3
    const stepper = $('smStepper');
    stepper.innerHTML = ch.units.map((u, idx) => {
      const isOn = idx === ui;
      const cls = isOn ? 'on' : (u.completed ? 'done' : (u.unlocked ? '' : 'locked'));
      const dotText = u.completed ? '✓' : (u.unlocked ? String(idx + 1) : '🔒');
      const arrowHtml = idx < ch.units.length - 1
        ? `<span class="unit-step-arrow ${u.completed ? 'lit' : ''} ${animateStepperArrowIdx === idx ? 'shoot' : ''}">${SVG_MINI_ARROW}</span>`
        : '';
      return `
        <button type="button" class="unit-step-btn ${cls}" data-modal-unit="${idx}">
          <span class="us-dot">${dotText}</span>
          <span>Bài ${idx + 1}</span>
        </button>${arrowHtml}`;
    }).join('');

    stepper.querySelectorAll('[data-modal-unit]').forEach((btn) => {
      btn.onclick = () => {
        const targetIdx = Number(btn.dataset.modalUnit);
        if (!ch.units[targetIdx]?.unlocked) {
          return toast(`🔒 Hoàn thành Bài ${targetIdx} để mở khóa Bài ${targetIdx + 1}!`);
        }
        stageModalState.unitIndex = targetIdx;
        stageModalState.answered = {};
        stageModalState.drillChecked = !!ch.units[targetIdx].completed;
        renderStageModal();
      };
    });

    // Render Active Unit Body
    const body = $('smBody');
    const summaryHtml = (unit.summary || []).map((s, idx) =>
      `<li><span class="list-bullet">${idx + 1}</span><span>${esc(s)}</span></li>`
    ).join('');

    const quizHtml = (unit.quiz || []).length
      ? `
        <div>
          <div class="unit-section-label"><span>⚡</span><span>Thử thách Quiz của bài (${unit.quiz.length} câu · +10 XP/câu đúng)</span></div>
          <div id="smQuizWrap">
            ${unit.quiz.map((q, qi) => {
              const ans = stageModalState.answered[qi];
              return `
                <div class="q-card" data-sm-qcard="${qi}">
                  <div class="q-text">Câu ${qi + 1}/${unit.quiz.length}: ${esc(q.q)}</div>
                  <div class="opt-list">
                    ${(q.options || []).map((opt, oi) => {
                      let extra = '';
                      if (ans) {
                        if (oi === ans.answer) extra = 'ok';
                        else if (oi === ans.choice && !ans.correct) extra = 'bad';
                        if (oi === ans.choice) extra += ' sel';
                      }
                      return `
                        <label class="opt-tile ${extra}" data-sm-oi="${oi}">
                          <input type="radio" name="smq_${qi}" value="${oi}" ${ans && ans.choice === oi ? 'checked' : ''}>
                          <span>${esc(opt)}</span>
                        </label>`;
                    }).join('')}
                  </div>
                  <div class="q-foot">
                    <button type="button" class="btn btn-primary btn-sm" data-sm-check="${qi}">Kiểm tra đáp án</button>
                    <span class="msg ${ans ? (ans.correct ? 'ok' : 'err') : ''}" id="smQMsg_${qi}" style="margin:0">
                      ${ans ? (ans.correct ? 'Chính xác!' : 'Chưa đúng — đáp án đúng đã tô xanh.') : ''}
                    </span>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`
      : '';

    body.innerHTML = `
      <div class="unit-hero-title">
        <span class="chapter-num">${String(ui + 1).padStart(2, '0')}</span>
        <span>${esc(unit.title)}</span>
        ${unit.completed ? '<span class="badge badge-ok">✓ Đã hoàn thành</span>' : ''}
      </div>

      <div>
        <div class="unit-section-label"><span>✦</span><span>Kiến thức trọng tâm</span></div>
        <ul class="styled-list">${summaryHtml || '<li><span class="list-bullet">•</span><span>Ôn tập trọng tâm của bài.</span></li>'}</ul>
      </div>

      <div>
        <div class="unit-section-label" style="color:var(--amber)"><span>◈</span><span>Nhiệm vụ vận dụng</span></div>
        <div class="unit-drill-card">
          <p>${esc(unit.drill || 'Tổng kết các ý chính và áp dụng vào ví dụ thực tế.')}</p>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:8px">
            <label class="unit-drill-check" style="margin:0">
              <input type="checkbox" id="smDrillCheck" ${stageModalState.drillChecked ? 'checked' : ''}>
              <span>Tôi đã nắm kiến thức và hoàn thành phần vận dụng của bài này</span>
            </label>
            <button type="button" class="btn btn-ghost btn-xs" id="smOpenEssayBtn">✎ Viết tự luận &amp; AI chấm →</button>
          </div>
        </div>
      </div>

      ${quizHtml}
    `;

    // Bind quiz radio & check handlers
    body.querySelectorAll('.q-card[data-sm-qcard]').forEach((card) => {
      const qi = Number(card.dataset.smQcard);
      card.querySelectorAll('input[type=radio]').forEach((r) => {
        r.onchange = () => {
          card.querySelectorAll('.opt-tile').forEach((t) =>
            t.classList.toggle('sel', t.querySelector('input').checked)
          );
        };
      });
      card.querySelector('[data-sm-check]').onclick = async () => {
        const sel = card.querySelector(`input[name="smq_${qi}"]:checked`);
        if (!sel) return toast('Hãy chọn một đáp án trước nhé.');
        const choice = Number(sel.value);
        try {
          const res = await api('stages/quiz-check', {
            body: {
              lessonId: course.lessonId,
              chapterIndex: ci,
              unitIndex: ui,
              qIndex: qi,
              choice,
            },
          });
          stageModalState.answered[qi] = { correct: res.correct, answer: res.answer, choice };
          card.querySelectorAll('.opt-tile').forEach((tile) => {
            const oi = Number(tile.dataset.smOi);
            tile.classList.remove('ok', 'bad');
            if (oi === res.answer) tile.classList.add('ok');
            else if (oi === choice && !res.correct) tile.classList.add('bad');
          });
          msg(`smQMsg_${qi}`, res.correct ? (res.xpEarned ? `Chính xác! +${res.xpEarned} XP` : 'Chính xác!') : 'Chưa đúng — đáp án đúng đã được tô xanh.', res.correct);
          if (res.correct) window.Scene3D?.pulse(0x22c55e);
          if (res.totalPoints != null) animateNumber($('hudPts'), res.totalPoints);
          updateStageModalFooter(course, ch, unit);
        } catch (err) {
          msg(`smQMsg_${qi}`, err.message);
        }
      };
    });

    const drillCb = $('smDrillCheck');
    if (drillCb) {
      drillCb.onchange = () => {
        stageModalState.drillChecked = drillCb.checked;
        updateStageModalFooter(course, ch, unit);
      };
    }
    const smEssayBtn = $('smOpenEssayBtn');
    if (smEssayBtn) {
      smEssayBtn.onclick = () => {
        const promptText = `[${ch.title} — ${unit.title}]\n${unit.drill || 'Trình bày các ý chính và ví dụ minh họa của bài học này.'}`;
        closeStageModal();
        openEssayWithContext({ lessonId: course.lessonId, subjectId: course.subjectId, prompt: promptText });
      };
    }

    body.scrollTop = 0;
    updateStageModalFooter(course, ch, unit);
  }

  function updateStageModalFooter(course, ch, unit) {
    const foot = $('smFoot');
    if (!foot || !stageModalState) return;
    const ci = stageModalState.chapterIndex;
    const ui = stageModalState.unitIndex;
    const quizCount = (unit.quiz || []).length;
    const answeredCount = Object.keys(stageModalState.answered).length;
    const ready = unit.completed || (quizCount > 0 ? answeredCount >= quizCount : stageModalState.drillChecked);

    const isLastUnitInChapter = ui >= ch.units.length - 1;
    const hasNextChapter = ci + 1 < course.chapters.length;

    let ctaLabel = `Hoàn thành Bài ${ui + 1} & Sang Bài ${ui + 2} →`;
    if (isLastUnitInChapter) {
      ctaLabel = hasNextChapter
        ? `Hoàn thành Chương & Mở khóa Màn ${String(ci + 2).padStart(2, '0')} ★`
        : 'Hoàn thành Chương cuối cùng ★';
    }

    const hintText = unit.completed
      ? 'Bài này đã hoàn thành — bạn có thể ôn lại hoặc chuyển tiếp.'
      : quizCount > 0
        ? (answeredCount >= quizCount
            ? `Đã hoàn tất ${answeredCount}/${quizCount} câu Quiz — sẵn sàng qua bài!`
            : `Kiểm tra đủ ${answeredCount}/${quizCount} câu Quiz để hoàn thành bài`)
        : (stageModalState.drillChecked
            ? 'Sẵn sàng ghi nhận hoàn thành bài (+15 XP)!'
            : 'Đánh dấu đã nắm phần vận dụng để hoàn thành bài');

    foot.innerHTML = `
      <span class="stage-foot-hint">${esc(hintText)}</span>
      <button type="button" class="btn ${isLastUnitInChapter ? 'btn-amber' : 'btn-primary'}" id="smCompleteBtn">
        <span>${esc(ctaLabel)}</span>
      </button>
    `;

    $('smCompleteBtn').onclick = async () => {
      if (!ready) {
        if (quizCount > 0) {
          toast(`Hãy kiểm tra đủ ${quizCount} câu Quiz trong bài trước khi qua bài nhé!`);
          const firstUnanswered = unit.quiz.findIndex((_, qi) => !stageModalState.answered[qi]);
          const qEl = $('smBody')?.querySelector(`[data-sm-qcard="${Math.max(0, firstUnanswered)}"]`);
          qEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          toast('Hãy tích xác nhận đã nắm phần vận dụng ở trên trước nhé!');
          $('smDrillCheck')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }

      const btn = $('smCompleteBtn');
      setLoading(btn, true, 'Đang lưu tiến độ…');
      try {
        const correctCnt = Object.values(stageModalState.answered).filter((a) => a.correct).length;
        const score = quizCount ? Math.round((correctCnt / quizCount) * 100) : 100;
        const res = await api('stages/complete-unit', {
          body: {
            lessonId: course.lessonId,
            chapterIndex: ci,
            unitIndex: ui,
            score,
          },
        });

        if (res.totalPoints != null) animateNumber($('hudPts'), res.totalPoints);

        // Case 1: Still have next Bài inside this same Chương -> animate mini arrow inside modal!
        if (!isLastUnitInChapter) {
          const fresh = await api('stages');
          stageCourses = fresh.courses || [];
          const updatedCourse = getSelectedCourse();
          renderStageCourseBar();
          renderStageHud(updatedCourse);
          renderStageMap(updatedCourse);

          stageModalState.unitIndex = ui + 1;
          stageModalState.answered = {};
          stageModalState.drillChecked = !!updatedCourse?.chapters?.[ci]?.units?.[ui + 1]?.completed;
          renderStageModal(ui);
          window.Scene3D?.pulse(0x14e2c6);
          toast(res.xpEarned ? `+${res.xpEarned} XP · Đã mở khóa Bài ${ui + 2}!` : `Chuyển sang Bài ${ui + 2}!`);
          refreshAll();
          return;
        }

        // Case 2: Last Bài of Chapter -> close modal and play the full Arrow Traveling -> Unlock Next Stage animation!
        closeStageModal();
        refreshAll();

        if (res.chapterJustCompleted && res.unlockedNextChapter != null) {
          await loadStages({
            lessonId: course.lessonId,
            pendingUnlock: {
              fromChapter: ci,
              toChapter: res.unlockedNextChapter,
              xpEarned: res.xpEarned || 50,
            },
          });
        } else {
          await loadStages({ lessonId: course.lessonId });
          if (res.allChaptersCompleted) {
            window.Scene3D?.celebrate(42);
            toast('🏆 Xuất sắc! Bạn đã chinh phục toàn bộ các chương của giáo trình này!');
          } else if (res.xpEarned) {
            window.Scene3D?.celebrate(26);
            toast(`★ Hoàn thành Chương! +${res.xpEarned} XP`);
          } else {
            toast('Đã hoàn thành ôn tập chương!');
          }
        }
      } catch (err) {
        toast(err.message);
        setLoading(btn, false);
      }
    };
  }

  /* ---------------- Progress & Neon Analytics Pro (Tiến độ) ---------------- */
  async function loadProgress() {
    try {
      const [d, an] = await Promise.all([
        api('progress'),
        api('analytics').catch(() => null),
      ]);
      cachedAnalytics = an;
      animateNumber($('hudPts'), d.total);
      animateNumber($('totPts'), d.total);

      if (an) renderAnalyticsDashboard(an);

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

  function renderAnalyticsDashboard(an) {
    window.FocusRoom?.syncStats(an);
    if ($('progDbBadge')) $('progDbBadge').textContent = 'DB: ' + (an.dbEngine || 'Synced');
    if ($('anTodayMin')) $('anTodayMin').textContent = fmtMinShort(an.todayMin);
    if ($('anGoalLabel')) {
      const pct = Math.min(100, Math.round(((an.todayMin || 0) / Math.max(1, an.dailyGoalMin || 120)) * 100));
      $('anGoalLabel').textContent = `${pct}% mục tiêu ${an.dailyGoalMin}p/ngày`;
    }
    if ($('anWeekHours')) $('anWeekHours').textContent = (Number(an.weekMin || 0) / 60).toFixed(1) + 'h';
    if ($('anWeekMinSub')) $('anWeekMinSub').textContent = `${an.weekMin || 0} phút tập trung`;
    if ($('anTotalHours')) $('anTotalHours').textContent = Number(an.totalHours || 0).toFixed(1) + 'h';
    if ($('anTotalSessions')) $('anTotalSessions').textContent = `${an.totalSessions || 0} phiên đã lưu`;
    if ($('anStreak')) $('anStreak').textContent = `${an.currentStreak || 0} ngày`;
    if ($('anBestStreak')) $('anBestStreak').textContent = `Kỷ lục: ${an.bestStreak || 0} ngày`;
    if ($('dailyGoalIn')) $('dailyGoalIn').value = String(an.dailyGoalMin || 120);
    if ($('hudStreak')) $('hudStreak').textContent = String(an.currentStreak || 0);

    // 12-week heatmap
    const hmEl = $('studyHeatmap');
    if (hmEl && Array.isArray(an.heatmap)) {
      hmEl.innerHTML = an.heatmap.map((cell) => `
        <span class="hm-cell hm-lv-${cell.level}"
          data-date="${esc(cell.date)}"
          data-min="${cell.minutes}"
          data-xp="${cell.xp}"
          data-sess="${cell.sessions}"
          title="${esc(cell.date)}: ${cell.minutes} phút · ${cell.xp} XP"></span>
      `).join('');
      hmEl.querySelectorAll('.hm-cell').forEach((c) => {
        c.onmouseenter = () => {
          if ($('heatmapInfo')) {
            $('heatmapInfo').textContent = `${c.dataset.date} · ${c.dataset.min} phút tập trung · ${c.dataset.sess} phiên · +${c.dataset.xp} XP`;
          }
        };
      });
    }

    // 7-day focus bars
    const wkEl = $('weeklyChart');
    if (wkEl && Array.isArray(an.weeklyBars)) {
      const maxMin = Math.max(30, ...an.weeklyBars.map((b) => b.minutes || 0));
      wkEl.innerHTML = an.weeklyBars.map((b) => {
        const hPct = b.minutes > 0 ? Math.max(8, Math.round((b.minutes / maxMin) * 100)) : 4;
        return `
          <div class="wk-col ${b.isToday ? 'today' : ''}" title="${esc(b.date)}: ${b.minutes} phút">
            <span class="wk-val">${b.minutes ? fmtMinShort(b.minutes) : '—'}</span>
            <div class="wk-bar-track"><div class="wk-bar-fill" style="height:${hPct}%"></div></div>
            <span class="wk-day">${esc(b.label)}</span>
          </div>`;
      }).join('');
    }

    // Subject breakdown
    const subEl = $('subjectHoursList');
    if (subEl) {
      const list = an.subjectBreakdown || [];
      if (!list.length) {
        subEl.innerHTML = '<div style="font-size:12.5px;color:var(--ink-muted)">Chưa có phân bổ giờ học theo môn — hãy bấm Bắt đầu Pomodoro hoặc Ghi giờ học thủ công.</div>';
      } else {
        const maxSub = Math.max(1, list[0].minutes);
        subEl.innerHTML = list.slice(0, 6).map((item) => `
          <div class="sub-hour-row">
            <div class="sub-hour-head">
              <strong>${esc(item.name)}</strong>
              <span class="mono" style="color:var(--accent)">${fmtMinShort(item.minutes)} (${item.sessions} phiên)</span>
            </div>
            <div class="sub-hour-track"><i style="width:${Math.max(6, Math.round((item.minutes / maxSub) * 100))}%"></i></div>
          </div>`).join('');
      }
    }

    // Recent sessions ledger
    const ledEl = $('sessionLedger');
    const recent = an.recentSessions || [];
    if ($('ledgerCountBadge')) $('ledgerCountBadge').textContent = `${an.totalSessions || 0} phiên`;
    if (ledEl) {
      if (!recent.length) {
        ledEl.innerHTML = `
          <div class="empty-state">
            <strong>Chưa có phiên học nào được lưu</strong>
            <span>Chạy đồng hồ Pomodoro hoặc dùng khung "Ghi nhận giờ học thủ công" ở trên để bắt đầu tích lũy giờ học lên Neon.</span>
          </div>`;
      } else {
        const modeMap = { pomodoro: 'Pomodoro', deep_focus: 'Deep Focus', exam_sim: 'Luyện đề', manual: 'Thủ công' };
        ledEl.innerHTML = recent.map((s) => {
          const mins = Math.max(1, Math.round((Number(s.duration_sec) || 0) / 60));
          const whenStr = String(s.ended_at || s.started_at || '').replace('T', ' ').slice(0, 16);
          return `
            <div class="ledger-row">
              <div class="ledger-main">
                <span class="badge badge-mcq mono">${fmtMinShort(mins)}</span>
                <strong>${esc(s.subject_name || 'Tự học chung')}</strong>
                <span class="badge badge-neutral">${modeMap[s.mode] || s.mode}</span>
                ${s.note ? `<span class="ledger-note">· ${esc(s.note)}</span>` : ''}
              </div>
              <div class="ledger-right">
                <span class="mono" style="font-size:11.5px;color:var(--ink-muted)">${esc(whenStr)}</span>
                <button type="button" class="btn btn-ghost btn-xs" data-delsess="${s.id}" title="Xóa phiên học">✕</button>
              </div>
            </div>`;
        }).join('');

        ledEl.querySelectorAll('[data-delsess]').forEach((btn) => {
          btn.onclick = async () => {
            try {
              await api('study-sessions/' + btn.dataset.delsess, { method: 'DELETE' });
              toast('Đã xóa phiên học.');
              loadProgress();
              refreshAll();
            } catch (err) {
              toast('Lỗi xóa phiên học: ' + err.message);
            }
          };
        });
      }
    }
  }

  $('btnSaveGoal')?.addEventListener('click', async () => {
    const mins = Math.max(15, Math.min(720, Number($('dailyGoalIn')?.value) || 120));
    try {
      await api('analytics/goal', { method: 'PUT', body: { daily_goal_min: mins } });
      toast(`Đã cập nhật mục tiêu ${mins} phút/ngày!`);
      loadProgress();
      refreshAll();
    } catch (err) {
      toast('Lỗi lưu mục tiêu: ' + err.message);
    }
  });

  $('btnLogManualHours')?.addEventListener('click', async () => {
    const mins = Number($('logMins')?.value) || 0;
    if (mins < 1) return toast('Nhập tối thiểu 1 phút học.');
    const btn = $('btnLogManualHours');
    setLoading(btn, true, 'Đang lưu…');
    try {
      const r = await api('study-sessions', {
        body: {
          subject_id: $('logSubSel')?.value ? Number($('logSubSel').value) : null,
          duration_sec: Math.round(mins * 60),
          mode: $('logMode')?.value || 'manual',
          note: v('logNote'),
        },
      });
      if ($('logNote')) $('logNote').value = '';
      window.Scene3D?.celebrate(18);
      toast(`Đã lưu ${fmtMinShort(mins)} học vào cơ sở dữ liệu (+${r.xpEarned} XP)!`);
      animateNumber($('hudPts'), r.totalPoints);
      loadProgress();
      refreshAll();
    } catch (err) {
      toast('Lỗi lưu giờ học: ' + err.message);
    } finally {
      setLoading(btn, false);
    }
  });

  $('btnCopyNeonSql')?.addEventListener('click', async () => {
    const sql =
`-- Tra tổng số giờ học thực tế trên Neon (bảng study_sessions)
SELECT
  u.name,
  u.email,
  COUNT(ss.id) AS so_phien,
  ROUND(SUM(ss.duration_sec) / 3600.0, 2) AS tong_gio_hoc
FROM users u
LEFT JOIN study_sessions ss ON ss.user_id = u.id
GROUP BY u.name, u.email
ORDER BY tong_gio_hoc DESC;`;
    try {
      await navigator.clipboard.writeText(sql);
      toast('Đã sao chép câu SQL tra giờ học Neon!', { sub: 'Dán trực tiếp vào Neon Console → SQL Editor' });
    } catch {
      toast('Không thể tự copy — hãy mở Neon SQL Editor truy vấn bảng study_sessions.');
    }
  });

  function exportAnalysisMarkdown(state) {
    if (!state?.data) return toast('Chưa có bài phân tích để xuất.');
    const d = state.data;
    const lines = [`# ${state.title || 'StudyAgent Analysis'}`, ''];
    if (Array.isArray(d.knowledge) && d.knowledge.length) {
      lines.push('## Kiến thức cốt lõi', ...d.knowledge.map((k) => `- ${k}`), '');
    }
    (d.chapters || []).forEach((ch, idx) => {
      lines.push(`## Chương ${idx + 1}: ${ch.title}`, '');
      if (ch.knowledge?.length) {
        lines.push('### Trọng tâm', ...ch.knowledge.map((k) => `- ${k}`), '');
      }
      if (ch.drills?.length) {
        lines.push('### Bài tập', ...ch.drills.map((k, i) => `${i + 1}. ${k}`), '');
      }
      if (ch.quiz?.length) {
        lines.push('### Trắc nghiệm nhanh');
        ch.quiz.forEach((q, qi) => {
          lines.push(`**Câu ${qi + 1}:** ${q.q}`);
          (q.options || []).forEach((op, oi) => {
            lines.push(`- ${oi === Number(q.answer) ? '**[Đúng]** ' : ''}${op}`);
          });
          lines.push('');
        });
      }
    });
    if (Array.isArray(d.tips) && d.tips.length) {
      lines.push('## Mẹo ôn thi', ...d.tips.map((t) => `- ${t}`), '');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (state.title || 'study-notes').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) + '.md';
    a.click();
    URL.revokeObjectURL(url);
    toast('Đã xuất ghi chú Markdown (.md)!');
  }

  /* ---------------- Pro Focus Studio (Pomodoro + Web Audio Ambient + Neon Auto-Save) ---------------- */
  let tTotal = 25 * 60;
  let tSec = tTotal;
  let tMode = 'pomodoro';
  let tElapsedSec = 0;
  let tStartedAt = null;
  let tOn = false;
  let tId = null;
  const ringCirc = 169.65; // 2 * pi * 27

  // Pure Web Audio Ambient Soundscapes (zero external assets!)
  const AmbientAudio = (() => {
    let ctx = null;
    let gainNode = null;
    let activeNodes = [];
    let current = 'off';

    function stop() {
      activeNodes.forEach((n) => {
        try { n.stop?.(); } catch {}
        try { n.disconnect?.(); } catch {}
      });
      activeNodes = [];
      current = 'off';
    }

    function play(kind) {
      stop();
      if (kind === 'off') return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return toast('Trình duyệt không hỗ trợ Web Audio.');
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') ctx.resume();

      gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.001, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.6);
      gainNode.connect(ctx.destination);
      activeNodes.push(gainNode);

      if (kind === 'brown' || kind === 'rain') {
        const bufferSize = ctx.sampleRate * 3;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          if (kind === 'brown') {
            data[i] = (lastOut + 0.02 * white) / 1.02;
            lastOut = data[i];
            data[i] *= 3.2;
          } else {
            data[i] = (lastOut * 0.65) + white * 0.35;
            lastOut = data[i];
          }
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        noise.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = kind === 'brown' ? 'lowpass' : 'bandpass';
        filter.frequency.value = kind === 'brown' ? 320 : 1200;
        if (kind === 'rain') filter.Q.value = 0.7;

        noise.connect(filter);
        filter.connect(gainNode);
        noise.start();
        activeNodes.push(noise, filter);
      } else if (kind === 'gamma') {
        // Soft 40Hz Binaural Focus Hum (200Hz L / 240Hz R)
        const merger = ctx.createChannelMerger(2);
        const oscL = ctx.createOscillator();
        const oscR = ctx.createOscillator();
        oscL.type = 'sine';
        oscR.type = 'sine';
        oscL.frequency.value = 200;
        oscR.frequency.value = 240;
        gainNode.gain.setValueAtTime(0.045, ctx.currentTime);
        oscL.connect(merger, 0, 0);
        oscR.connect(merger, 0, 1);
        merger.connect(gainNode);
        oscL.start();
        oscR.start();
        activeNodes.push(oscL, oscR, merger);
      }
      current = kind;
    }

    return { play, stop, get current() { return current; } };
  })();

  document.querySelectorAll('#soundPills button').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('#soundPills button').forEach((b) => b.classList.remove('on'));
      btn.classList.add('on');
      AmbientAudio.play(btn.dataset.sound);
      if (btn.dataset.sound !== 'off') {
        toast('Đã bật âm thanh tập trung: ' + btn.textContent);
      }
    };
  });

  async function persistFocusSession(sec, mode, autoMsg) {
    if (sec < 30 || mode === 'break') return;
    try {
      const r = await api('study-sessions', {
        body: {
          subject_id: $('tSubject')?.value ? Number($('tSubject').value) : null,
          duration_sec: sec,
          mode,
          note: autoMsg || 'Phiên tập trung Pomodoro',
          started_at: tStartedAt || undefined,
        },
      });
      animateNumber($('hudPts'), r.totalPoints);
      toast(`Đã lưu ${fmtMinShort(Math.max(1, Math.round(sec / 60)))} vào Neon (+${r.xpEarned} XP)!`, {
        tone: 'xp',
        sub: 'Tự động cộng vào biểu đồ & chuỗi ngày học',
      });
      refreshAll();
      if (currentTab === 'prog') loadProgress();
    } catch (err) {
      toast('Không lưu được phiên học: ' + err.message);
    }
  }

  function paintTimer() {
    const mm = String(Math.floor(tSec / 60)).padStart(2, '0');
    const ss = String(tSec % 60).padStart(2, '0');
    const str = `${mm}:${ss}`;
    $('tTime').textContent = str;
    $('tMiniTime').textContent = str;
    $('tLabel').textContent = tOn ? (tMode === 'break' ? 'Đang nghỉ' : 'Đang tập trung') : 'Sẵn sàng';

    const ratio = tTotal > 0 ? tSec / tTotal : 0;
    $('tRing').style.strokeDashoffset = String(ringCirc * (1 - ratio));
    $('timer').classList.toggle('running', tOn);
    $('tPulse').style.animation = tOn ? 'pulseGlow 1.6s ease-in-out infinite' : 'none';
    $('tPulse').style.opacity = tOn ? '1' : '0.45';
    $('tSaveNow')?.classList.toggle('hide', !(tElapsedSec >= 60 && tMode !== 'break'));
  }

  function tick() {
    if (tSec <= 0) {
      tOn = false;
      clearInterval(tId);
      const finishedSec = Math.max(tElapsedSec, tTotal);
      const finishedMode = tMode;
      const wasWork = finishedMode !== 'break';
      tElapsedSec = 0;
      tStartedAt = null;

      if (wasWork) {
        persistFocusSession(finishedSec, finishedMode, `Hoàn thành trọn phiên ${Math.round(finishedSec / 60)}p`);
      }

      tMode = wasWork ? 'break' : 'pomodoro';
      tTotal = wasWork ? 5 * 60 : 25 * 60;
      tSec = tTotal;
      $('tToggle').textContent = 'Bắt đầu';
      window.Scene3D?.celebrate(24);
      if (!wasWork) toast('Hết giờ nghỉ — sẵn sàng quay lại học!');
      paintTimer();
      return;
    }
    tSec--;
    if (tMode !== 'break') tElapsedSec++;
    paintTimer();
  }

  $('tToggle').onclick = () => {
    tOn = !tOn;
    if (tOn && !tStartedAt) tStartedAt = new Date().toISOString();
    $('tToggle').textContent = tOn ? 'Tạm dừng' : (tSec === tTotal ? 'Bắt đầu' : 'Tiếp tục');
    if (tOn) tId = setInterval(tick, 1000);
    else clearInterval(tId);
    paintTimer();
  };

  $('tSaveNow')?.addEventListener('click', async () => {
    if (tElapsedSec < 60) return;
    const saved = tElapsedSec;
    tOn = false;
    clearInterval(tId);
    tElapsedSec = 0;
    tSec = tTotal;
    $('tToggle').textContent = 'Bắt đầu';
    await persistFocusSession(saved, tMode, 'Lưu phiên tập trung chủ động');
    tStartedAt = null;
    paintTimer();
  });

  $('tReset').onclick = () => {
    tOn = false;
    clearInterval(tId);
    tElapsedSec = 0;
    tStartedAt = null;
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
      tElapsedSec = 0;
      tStartedAt = null;
      tTotal = Number(btn.dataset.pomo);
      tMode = btn.dataset.mode || (tTotal === 300 ? 'break' : 'pomodoro');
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

  /* ---------------- PRO MAX VIP: Flashcards SM-2 Studio ---------------- */
  let fcAllCards = [];
  let fcFilter = 'due';
  let fcQueue = [];
  let fcIndex = 0;
  let fcFlipped = false;

  async function loadFlashcards() {
    try {
      const d = await api('flashcards');
      fcAllCards = d.cards || [];
      const st = d.stats || { total: 0, due: 0, mastered: 0 };
      animateNumber($('fcDueCount'), st.due);
      animateNumber($('fcTotalCount'), st.total);
      animateNumber($('fcMasteredCount'), st.mastered);
      if ($('navCardsDue')) {
        $('navCardsDue').textContent = String(st.due);
        $('navCardsDue').classList.toggle('hide', st.due <= 0);
      }
      rebuildFcQueue();
      renderFcDeckList();
    } catch (err) {
      toast('Không tải được thẻ nhớ: ' + err.message);
    }
  }

  function rebuildFcQueue() {
    fcQueue = fcFilter === 'due' ? fcAllCards.filter((c) => c.is_due) : [...fcAllCards];
    fcIndex = 0;
    fcFlipped = false;
    renderFcStage();
  }

  function renderFcStage() {
    const stage = $('fcStage');
    if (!stage) return;
    if (!fcQueue.length) {
      stage.innerHTML = `
        <div class="empty-state">
          <strong>${fcFilter === 'due' ? 'Tuyệt vời! Bạn đã ôn sạch thẻ đến hạn hôm nay' : 'Chưa có thẻ nhớ nào'}</strong>
          <span>${fcFilter === 'due' ? 'Chuyển sang tab "Tất cả" để ôn thêm hoặc bấm "Tạo thẻ từ bài AI" phía trên.' : 'Chọn một bài đã phân tích ở góc trên rồi bấm "Tạo thẻ từ bài AI", hoặc tự thêm thẻ ở cột bên cạnh.'}</span>
        </div>`;
      return;
    }

    const card = fcQueue[fcIndex % fcQueue.length];
    stage.innerHTML = `
      <div class="fc-meta-row">
        <span>Thẻ <strong class="mono">${fcIndex + 1}/${fcQueue.length}</strong>${card.subject_name ? ` · ${esc(card.subject_name)}` : ''}</span>
        <span class="badge ${card.is_mastered ? 'badge-ok' : 'badge-neutral'} mono">
          ${card.repetitions ? `Chu kỳ ${card.repetitions} · ${card.interval_days} ngày` : 'Thẻ mới'}
        </span>
      </div>
      <div class="fc-card-scene">
        <div class="fc-card ${fcFlipped ? 'flipped' : ''}" id="fcActiveCard" role="button" tabindex="0" aria-label="Nhấn để lật thẻ">
          <div class="fc-face fc-front">
            <div class="fc-face-top">
              <span>Câu hỏi</span>
              ${card.hint ? `<span style="color:var(--sky)">${esc(card.hint)}</span>` : '<span>Mặt trước</span>'}
            </div>
            <div class="fc-face-body">${esc(card.front)}</div>
            <div class="fc-face-foot">
              <span>Bấm vào thẻ hoặc nhấn <kbd>Space</kbd> để lật</span>
              <span>SM-2</span>
            </div>
          </div>
          <div class="fc-face fc-back">
            <div class="fc-face-top">
              <span style="color:var(--accent)">Đáp án chuẩn</span>
              <span>Đánh giá mức độ nhớ</span>
            </div>
            <div class="fc-face-body">${esc(card.back)}</div>
            <div class="fc-face-foot">
              <span>Chọn phím <kbd>1</kbd>–<kbd>4</kbd> bên dưới</span>
              <span>+5 XP</span>
            </div>
          </div>
        </div>
      </div>
      <div class="fc-rate-grid ${fcFlipped ? 'ready' : ''}" id="fcRateGrid">
        <button type="button" class="fc-rate-btn" data-q="1"><span>1 · Quên</span><small>Ôn sau 10p</small></button>
        <button type="button" class="fc-rate-btn" data-q="2"><span>2 · Khó</span><small>Chu kỳ ngắn</small></button>
        <button type="button" class="fc-rate-btn" data-q="3"><span>3 · Tốt</span><small>Đúng nhịp SM-2</small></button>
        <button type="button" class="fc-rate-btn" data-q="4"><span>4 · Rất dễ</span><small>Nhảy xa hơn</small></button>
      </div>`;

    const cardEl = $('fcActiveCard');
    cardEl.onclick = () => toggleFcFlip();
    cardEl.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFcFlip(); } };
    stage.querySelectorAll('[data-q]').forEach((btn) => {
      btn.onclick = () => rateActiveCard(card.id, Number(btn.dataset.q));
    });
  }

  function toggleFcFlip() {
    fcFlipped = !fcFlipped;
    $('fcActiveCard')?.classList.toggle('flipped', fcFlipped);
    $('fcRateGrid')?.classList.toggle('ready', fcFlipped);
  }

  async function rateActiveCard(cardId, quality) {
    if (!fcFlipped) return;
    try {
      const r = await api(`flashcards/${cardId}/review`, { body: { quality } });
      animateNumber($('hudPts'), r.totalPoints);
      const nextMsg = quality === 1 ? 'Sẽ nhắc lại sau 10 phút' : `Lịch ôn tiếp: sau ${r.interval_days} ngày`;
      toast(`Đã ghi nhận (+${r.xpEarned} XP)`, { tone: 'xp', sub: nextMsg, duration: 2000 });
      fcQueue.splice(fcIndex, 1);
      if (fcIndex >= fcQueue.length) fcIndex = 0;
      fcFlipped = false;
      if (!fcQueue.length) {
        window.Scene3D?.celebrate(22);
        await loadFlashcards();
      } else {
        renderFcStage();
        loadFlashcardsQuietStats();
      }
    } catch (err) {
      toast('Lỗi lưu đánh giá thẻ: ' + err.message);
    }
  }

  async function loadFlashcardsQuietStats() {
    try {
      const d = await api('flashcards');
      fcAllCards = d.cards || [];
      const st = d.stats || { total: 0, due: 0, mastered: 0 };
      animateNumber($('fcDueCount'), st.due);
      animateNumber($('fcTotalCount'), st.total);
      animateNumber($('fcMasteredCount'), st.mastered);
      renderFcDeckList();
    } catch {}
  }

  function renderFcDeckList() {
    const el = $('fcDeckList');
    if (!el) return;
    const q = ($('fcSearch')?.value || '').trim().toLowerCase();
    const list = q
      ? fcAllCards.filter((c) => c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q) || (c.subject_name || '').toLowerCase().includes(q))
      : fcAllCards;
    if (!list.length) {
      el.innerHTML = '<div style="font-size:13px;color:var(--ink-muted)">Không có thẻ nào khớp bộ lọc.</div>';
      return;
    }
    el.innerHTML = list.slice(0, 40).map((c) => `
      <div class="fc-deck-item">
        <div style="min-width:0">
          <strong>${esc(c.front)}</strong>
          <p>${esc(c.back)}</p>
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
            ${c.subject_name ? `<span class="badge badge-neutral">${esc(c.subject_name)}</span>` : ''}
            <span class="badge ${c.is_due ? 'badge-hot' : 'badge-ok'} mono">${c.is_due ? 'Đến hạn' : `${c.interval_days}d`}</span>
          </div>
        </div>
        <button type="button" class="btn btn-ghost btn-xs" data-delfc="${c.id}" title="Xóa thẻ">✕</button>
      </div>`).join('');

    el.querySelectorAll('[data-delfc]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await api('flashcards/' + btn.dataset.delfc, { method: 'DELETE' });
          toast('Đã xóa thẻ nhớ.');
          loadFlashcards();
        } catch (err) {
          toast('Lỗi xóa thẻ: ' + err.message);
        }
      };
    });
  }

  document.querySelectorAll('[data-fcfilter]').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('[data-fcfilter]').forEach((b) => b.classList.remove('on'));
      btn.classList.add('on');
      fcFilter = btn.dataset.fcfilter;
      rebuildFcQueue();
    };
  });

  $('fcSearch')?.addEventListener('input', renderFcDeckList);

  $('btnAddCard')?.addEventListener('click', async () => {
    const front = v('fcFrontIn');
    const back = v('fcBackIn');
    if (!front || !back) return toast('Nhập cả mặt trước và mặt sau cho thẻ.');
    const btn = $('btnAddCard');
    setLoading(btn, true, 'Đang lưu…');
    try {
      await api('flashcards', {
        body: {
          subject_id: $('fcSubSel')?.value ? Number($('fcSubSel').value) : null,
          front,
          back,
          hint: v('fcHintIn'),
        },
      });
      $('fcFrontIn').value = '';
      $('fcBackIn').value = '';
      $('fcHintIn').value = '';
      toast('Đã thêm thẻ nhớ mới!');
      loadFlashcards();
    } catch (err) {
      toast('Lỗi thêm thẻ: ' + err.message);
    } finally {
      setLoading(btn, false);
    }
  });

  $('btnAutoGenCards')?.addEventListener('click', async () => {
    const lid = Number($('fcLessonSel')?.value);
    if (!lid) return toast('Chưa có bài học nào đã phân tích AI.');
    const btn = $('btnAutoGenCards');
    setLoading(btn, true, 'Đang trích xuất…');
    try {
      const r = await api('flashcards/generate', { body: { lesson_id: lid } });
      toast(r.created > 0 ? `Đã tự động tạo ${r.created} thẻ nhớ SM-2!` : 'Bài học này đã được tạo đủ thẻ rồi.');
      loadFlashcards();
      refreshAll();
    } catch (err) {
      toast('Lỗi tạo thẻ: ' + err.message);
    } finally {
      setLoading(btn, false);
    }
  });

  /* ---------------- PRO MAX VIP: Vaul-Style AI Tutor Slide-Over Drawer ---------------- */
  let tutorLoaded = false;

  function renderSimpleMarkdown(raw) {
    let html = esc(raw || '');
    html = html.replace(/`([^`]+)`/g, '<code class="mono" style="background:rgba(255,255,255,0.08);padding:1px 5px;border-radius:5px;font-size:12.5px">$1</code>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    html = html.replace(/\n/g, '<br>');
    return html;
  }

  function appendTutorBubble(role, content, engine) {
    const box = $('tutorMessages');
    if (!box) return;
    const empty = box.querySelector('.empty-state');
    if (empty) empty.remove();
    const div = document.createElement('div');
    div.className = 'tutor-msg ' + (role === 'user' ? 'user' : 'assistant');
    div.innerHTML = `<div>${renderSimpleMarkdown(content)}</div>` +
      (engine ? `<div class="tutor-msg-meta">${esc(engine)}</div>` : '');
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  async function openTutorDrawer() {
    $('tutorDrawer')?.classList.remove('hide');
    document.body.classList.add('drawer-open');
    if (!tutorLoaded) {
      tutorLoaded = true;
      try {
        const d = await api('tutor');
        const box = $('tutorMessages');
        box.innerHTML = '';
        if (!d.messages?.length) {
          box.innerHTML = `
            <div class="empty-state" style="margin:auto 0">
              <strong>Xin chào! Mình là Gia sư AI Socratic</strong>
              <span>Chọn một bài học ở thanh trên hoặc hỏi trực tiếp bất kỳ khái niệm nào bạn đang ôn.</span>
            </div>`;
        } else {
          d.messages.forEach((m) => appendTutorBubble(m.role, m.content, m.engine));
        }
      } catch {}
    }
    setTimeout(() => $('tutorInput')?.focus(), 140);
  }

  function closeTutorDrawer() {
    $('tutorDrawer')?.classList.add('hide');
    if ($('cmdkModal')?.classList.contains('hide')) {
      document.body.classList.remove('drawer-open');
    }
  }

  $('btnOpenTutor')?.addEventListener('click', openTutorDrawer);
  $('btnTutorClose')?.addEventListener('click', closeTutorDrawer);
  $('tutorDrawer')?.addEventListener('click', (e) => {
    if (e.target === $('tutorDrawer')) closeTutorDrawer();
  });

  $('btnTutorClear')?.addEventListener('click', async () => {
    try {
      await api('tutor', { method: 'DELETE' });
      tutorLoaded = false;
      openTutorDrawer();
      toast('Đã làm mới cuộc trò chuyện với Gia sư AI.');
    } catch (err) {
      toast('Lỗi: ' + err.message);
    }
  });

  document.querySelectorAll('#tutorQuickPrompts button').forEach((btn) => {
    btn.onclick = () => {
      if ($('tutorInput')) $('tutorInput').value = btn.dataset.prompt;
      $('tutorForm')?.dispatchEvent(new Event('submit', { cancelable: true }));
    };
  });

  $('tutorForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = v('tutorInput');
    if (!message) return;
    $('tutorInput').value = '';
    appendTutorBubble('user', message);

    const sel = $('tutorLessonSel');
    const lessonId = sel?.value ? Number(sel.value) : null;
    const subjectId = sel?.selectedOptions?.[0]?.dataset?.sub ? Number(sel.selectedOptions[0].dataset.sub) : null;

    const btn = $('btnTutorSend');
    setLoading(btn, true, '…');
    try {
      const r = await api('tutor', { body: { message, lesson_id: lessonId, subject_id: subjectId } });
      appendTutorBubble('assistant', r.reply, r.engine);
      if (r.totalPoints != null) animateNumber($('hudPts'), r.totalPoints);
    } catch (err) {
      appendTutorBubble('assistant', 'Xin lỗi, đã có lỗi xảy ra: ' + err.message);
    } finally {
      setLoading(btn, false);
    }
  });

  /* ---------------- PRO MAX VIP: Command Palette (⌘K / Ctrl+K) + Zen Mode + Quick Actions ---------------- */
  let cmdkActiveIdx = 0;
  let cmdkFiltered = [];

  function buildCmdkItems() {
    const base = [
      { group: 'Điều hướng', title: 'Môn học & Tổng quan', sub: 'Xem danh sách môn học, KPI & mục tiêu', run: () => showTab('dash') },
      { group: 'Điều hướng', title: 'AI Agent Studio', sub: 'Phân tích PDF, Word hoặc ghi chú bằng AI', run: () => showTab('agent') },
      { group: 'Điều hướng', title: 'Phòng luyện Tự luận & AI Chấm bài', sub: 'Làm bài trực tiếp, nộp file hoặc ảnh chụp cho AI chấm điểm', run: () => showTab('essay') },
      { group: 'Điều hướng', title: 'Thẻ nhớ (Flashcards SM-2)', sub: 'Ôn lặp lại ngắt quãng & tạo thẻ từ AI', run: () => showTab('cards') },
      { group: 'Điều hướng', title: 'Bản đồ màn chơi', sub: 'Chinh phục từng chương nhận +50 XP', run: () => showTab('stages') },
      { group: 'Điều hướng', title: 'Lịch thi & Nhắc nhở', sub: 'Đếm ngược kỳ thi & deadline ôn tập', run: () => showTab('sched') },
      { group: 'Điều hướng', title: 'Focus Room (Pixel Sanctuary & Lofi)', sub: '6 khung cảnh pixel, đĩa than vinyl, Lofi, mưa & YouTube', run: () => showTab('focus') },
      { group: 'Điều hướng', title: 'Tiến độ & Giờ học Neon', sub: 'Heatmap 12 tuần, biểu đồ 7 ngày & nhật ký phiên học', run: () => showTab('prog') },
      { group: 'Hành động nhanh', title: 'Focus Room Toàn màn hình (Immersive)', sub: 'Ẩn thanh điều hướng để đắm chìm trong phòng học pixel', run: () => { showTab('focus'); setTimeout(() => window.FocusRoom?.toggleImmersive(), 80); } },
      { group: 'Hành động nhanh', title: 'Bắt đầu Pomodoro 25 phút', sub: 'Mở Focus Room và bấm giờ ngay', run: () => { showTab('focus'); setTimeout(() => window.FocusRoom?.startQuick(), 80); } },
      { group: 'Hành động nhanh', title: 'Mở Gia sư AI 24/7', sub: 'Hỏi đáp trực tiếp theo nội dung bài học', run: () => openTutorDrawer() },
      { group: 'Hành động nhanh', title: 'Bật / Tắt Zen Focus Mode', sub: 'Làm dịu giao diện để tập trung sâu (Ctrl+Shift+Z)', run: () => toggleZenMode() },
      { group: 'Hành động nhanh', title: 'Bật âm thanh Brown Noise', sub: 'Âm thanh nền Web Audio giúp tăng độ tập trung', run: () => { AmbientAudio.play('brown'); toast('Đã bật Brown Noise!'); } },
      { group: 'Hành động nhanh', title: 'Copy câu SQL tra giờ học trên Neon', sub: 'Dán thẳng vào Neon SQL Editor', run: () => $('btnCopyNeonSql')?.click() },
    ];
    cachedSubjects.forEach((s) => {
      base.push({
        group: 'Môn học của bạn',
        title: s.name,
        sub: `${fmtFormat(s.format)}${s.aim_score ? ` · Mục tiêu ${s.aim_score}/10` : ''}`,
        run: () => {
          showTab('agent');
          if ($('agSub')) $('agSub').value = String(s.id);
        },
      });
    });
    cachedLessons.slice(0, 12).forEach((l) => {
      base.push({
        group: 'Bài học đã lưu',
        title: l.title,
        sub: `${l.sname} · Mở Gia sư AI theo bài này`,
        run: () => {
          if ($('tutorLessonSel')) $('tutorLessonSel').value = String(l.id);
          openTutorDrawer();
        },
      });
    });
    return base;
  }

  function renderCmdkList(query) {
    const q = (query || '').trim().toLowerCase();
    const all = buildCmdkItems();
    cmdkFiltered = q
      ? all.filter((x) => (x.title + ' ' + x.sub + ' ' + x.group).toLowerCase().includes(q))
      : all;
    cmdkActiveIdx = 0;

    const listEl = $('cmdkList');
    if (!cmdkFiltered.length) {
      listEl.innerHTML = '<div style="padding:22px;text-align:center;color:var(--ink-muted);font-size:13.5px">Không tìm thấy lệnh phù hợp.</div>';
      return;
    }

    let html = '';
    let lastGroup = '';
    cmdkFiltered.forEach((item, idx) => {
      if (item.group !== lastGroup) {
        html += `<div class="cmdk-group-label">${esc(item.group)}</div>`;
        lastGroup = item.group;
      }
      html += `
        <button type="button" class="cmdk-item ${idx === 0 ? 'active' : ''}" data-cidx="${idx}">
          <span><strong>${esc(item.title)}</strong></span>
          <span class="cmdk-item-sub">${esc(item.sub)}</span>
        </button>`;
    });
    listEl.innerHTML = html;
    listEl.querySelectorAll('.cmdk-item').forEach((btn) => {
      btn.onmouseenter = () => {
        cmdkActiveIdx = Number(btn.dataset.cidx);
        syncCmdkHighlight();
      };
      btn.onclick = () => executeCmdk(Number(btn.dataset.cidx));
    });
  }

  function syncCmdkHighlight() {
    const items = $('cmdkList')?.querySelectorAll('.cmdk-item') || [];
    items.forEach((el, i) => {
      const on = i === cmdkActiveIdx;
      el.classList.toggle('active', on);
      if (on) el.scrollIntoView({ block: 'nearest' });
    });
  }

  function executeCmdk(idx) {
    const item = cmdkFiltered[idx];
    closeCmdk();
    if (item) item.run();
  }

  function openCmdk() {
    $('cmdkModal')?.classList.remove('hide');
    document.body.classList.add('drawer-open');
    if ($('cmdkInput')) $('cmdkInput').value = '';
    renderCmdkList('');
    setTimeout(() => $('cmdkInput')?.focus(), 20);
  }

  function closeCmdk() {
    $('cmdkModal')?.classList.add('hide');
    if ($('tutorDrawer')?.classList.contains('hide')) {
      document.body.classList.remove('drawer-open');
    }
  }

  function toggleZenMode() {
    const on = document.body.classList.toggle('zen-mode');
    toast(on ? 'Đã bật Zen Focus Mode — tối giản xao nhãng' : 'Đã tắt Zen Focus Mode');
  }

  $('btnCmdK')?.addEventListener('click', openCmdk);
  $('btnZenMode')?.addEventListener('click', toggleZenMode);
  $('cmdkModal')?.addEventListener('click', (e) => {
    if (e.target === $('cmdkModal')) closeCmdk();
  });
  $('cmdkInput')?.addEventListener('input', (e) => renderCmdkList(e.target.value));
  $('cmdkInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cmdkFiltered.length) cmdkActiveIdx = (cmdkActiveIdx + 1) % cmdkFiltered.length;
      syncCmdkHighlight();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdkFiltered.length) cmdkActiveIdx = (cmdkActiveIdx - 1 + cmdkFiltered.length) % cmdkFiltered.length;
      syncCmdkHighlight();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeCmdk(cmdkActiveIdx);
    }
  });

  // Bridge for Focus Room Pro Max -> StudyAgent & Neon Postgres
  window.StudyAgentBridge = {
    toast,
    async saveSession(payload) {
      try {
        const r = await api('study-sessions', { body: payload });
        if (r.totalPoints != null) animateNumber($('hudPts'), r.totalPoints);
        refreshAll();
        if (currentTab === 'prog') loadProgress();
        return r;
      } catch (err) {
        toast('Không lưu được phiên Focus Room: ' + err.message, { tone: 'err' });
        return null;
      }
    },
  };

  // Dashboard Quick Action Chips
  $('qaStartPomo')?.addEventListener('click', () => {
    showTab('focus');
  });
  $('qaOpenCards')?.addEventListener('click', () => showTab('cards'));
  $('qaOpenEssay')?.addEventListener('click', () => showTab('essay'));
  $('qaOpenTutor')?.addEventListener('click', openTutorDrawer);
  $('qaOpenAnalytics')?.addEventListener('click', () => showTab('prog'));

  // Global Power-User Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    if (!$('scrMain')?.classList.contains('on')) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if ($('cmdkModal')?.classList.contains('hide')) openCmdk();
      else closeCmdk();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      toggleZenMode();
      return;
    }
    if (e.key === 'Escape') {
      if (!$('cmdkModal')?.classList.contains('hide')) return closeCmdk();
      if (!$('tutorDrawer')?.classList.contains('hide')) return closeTutorDrawer();
      return;
    }

    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    if (currentTab === 'cards' && fcQueue.length) {
      if (e.code === 'Space') {
        e.preventDefault();
        toggleFcFlip();
      } else if (fcFlipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        const card = fcQueue[fcIndex % fcQueue.length];
        if (card) rateActiveCard(card.id, Number(e.key));
      }
    } else if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      $('timer')?.classList.remove('minimized');
      $('tToggle')?.click();
    }
  });

  /* ---------------- PRO MAX: ESSAY STUDIO & AI GRADER ---------------- */
  const ESSAY_DRAFT_KEY = 'studyagent_essay_draft_v1';
  let esActiveMode = 'editor'; // 'editor' | 'upload'
  let esAttached = null; // { name, kind: 'text'|'image', text?, imageDataUrl? }
  let esHistoryItems = [];
  let esTimerSec = 25 * 60;
  let esTimerTotal = 25 * 60;
  let esTimerId = null;

  async function extractTextFromDocFile(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (ext === 'txt' || ext === 'md') {
      return await file.text();
    }
    if (ext === 'pdf' && window.pdfjsLib) {
      const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      let text = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        text += content.items.map((it) => it.str).join(' ') + '\n';
      }
      return text.trim();
    }
    if (ext === 'docx' && window.mammoth) {
      const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return String(res.value || '').trim();
    }
    throw new Error('Định dạng chưa hỗ trợ. Hãy chọn .txt, .md, .pdf hoặc .docx');
  }

  function compressImageToDataUrl(file, maxWidth = 1600, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được ảnh.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('File ảnh không hợp lệ.'));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function setEssayMode(mode) {
    esActiveMode = mode === 'upload' ? 'upload' : 'editor';
    $('esTabEditor')?.classList.toggle('on', esActiveMode === 'editor');
    $('esTabUpload')?.classList.toggle('on', esActiveMode === 'upload');
    $('esTabEditor')?.setAttribute('aria-selected', String(esActiveMode === 'editor'));
    $('esTabUpload')?.setAttribute('aria-selected', String(esActiveMode === 'upload'));
    $('esPanelEditor')?.classList.toggle('hide', esActiveMode !== 'editor');
    $('esPanelUpload')?.classList.toggle('hide', esActiveMode !== 'upload');
  }

  $('esTabEditor')?.addEventListener('click', () => setEssayMode('editor'));
  $('esTabUpload')?.addEventListener('click', () => setEssayMode('upload'));

  function updateEssayWordCount() {
    const txt = $('esAnswer')?.value || '';
    const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
    if ($('esWordCount')) {
      $('esWordCount').textContent = `${words.toLocaleString('vi-VN')} từ · ${txt.length.toLocaleString('vi-VN')} ký tự`;
    }
  }

  function saveEssayDraft() {
    try {
      localStorage.setItem(ESSAY_DRAFT_KEY, JSON.stringify({
        prompt: $('esPrompt')?.value || '',
        rubric: $('esRubric')?.value || '',
        answer: $('esAnswer')?.value || '',
      }));
      if ($('esDraftState')) $('esDraftState').textContent = 'Đã lưu nháp cục bộ';
    } catch {}
  }

  function restoreEssayDraft() {
    try {
      const raw = localStorage.getItem(ESSAY_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if ($('esPrompt') && !$('esPrompt').value && d.prompt) $('esPrompt').value = d.prompt;
      if ($('esRubric') && !$('esRubric').value && d.rubric) $('esRubric').value = d.rubric;
      if ($('esAnswer') && !$('esAnswer').value && d.answer) $('esAnswer').value = d.answer;
      updateEssayWordCount();
    } catch {}
  }

  ['esPrompt', 'esRubric', 'esAnswer'].forEach((id) => {
    $(id)?.addEventListener('input', () => {
      if (id === 'esAnswer') updateEssayWordCount();
      saveEssayDraft();
    });
  });

  $('btnEsOutline')?.addEventListener('click', () => {
    const el = $('esAnswer');
    if (!el) return;
    const tpl =
      '1. Mở bài / Đặt vấn đề:\n- Nêu khái niệm trọng tâm và phạm vi trả lời.\n\n' +
      '2. Thân bài / Phân tích chi tiết:\n- Ý chính 1: …\n- Ý chính 2: …\n- Ví dụ / Dẫn chứng minh họa: …\n\n' +
      '3. Kết luận / Vận dụng:\n- Tóm tắt lại giá trị cốt lõi và bài học rút ra.\n';
    el.value = el.value.trim() ? el.value.trim() + '\n\n' + tpl : tpl;
    updateEssayWordCount();
    saveEssayDraft();
    el.focus();
  });

  $('btnEsClearAnswer')?.addEventListener('click', () => {
    if ($('esAnswer')) $('esAnswer').value = '';
    updateEssayWordCount();
    saveEssayDraft();
  });

  $('btnEsNewBlank')?.addEventListener('click', () => {
    if ($('esPrompt')) $('esPrompt').value = '';
    if ($('esRubric')) $('esRubric').value = '';
    if ($('esAnswer')) $('esAnswer').value = '';
    clearEssayAttachment();
    $('esResultCard')?.classList.add('hide');
    updateEssayWordCount();
    saveEssayDraft();
    msg('esMsg', '', true);
    $('esPrompt')?.focus();
  });

  // Mini Exam Timer
  function paintEssayTimer() {
    const el = $('esTimerClock');
    if (!el) return;
    const m = Math.floor(Math.max(0, esTimerSec) / 60);
    const s = Math.max(0, esTimerSec) % 60;
    el.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    el.style.color = esTimerSec <= 60 ? 'var(--coral)' : 'var(--accent)';
  }

  function stopEssayTimer() {
    if (esTimerId) {
      clearInterval(esTimerId);
      esTimerId = null;
    }
    if ($('btnEsTimerToggle')) $('btnEsTimerToggle').textContent = 'Bắt đầu giờ';
  }

  $('btnEsTimerToggle')?.addEventListener('click', () => {
    if (esTimerId) {
      stopEssayTimer();
      return;
    }
    if (esTimerSec <= 0) esTimerSec = esTimerTotal;
    $('btnEsTimerToggle').textContent = 'Tạm dừng';
    esTimerId = setInterval(() => {
      esTimerSec -= 1;
      paintEssayTimer();
      if (esTimerSec <= 0) {
        stopEssayTimer();
        toast('⏰ Hết giờ làm bài tự luận! Hãy bấm Nộp bài để AI chấm điểm.');
      }
    }, 1000);
  });

  $('btnEsTimerReset')?.addEventListener('click', () => {
    stopEssayTimer();
    const mins = Number($('esTimerPreset')?.value) || 25;
    esTimerTotal = mins * 60;
    esTimerSec = esTimerTotal;
    paintEssayTimer();
  });

  $('esTimerPreset')?.addEventListener('change', () => {
    stopEssayTimer();
    const mins = Number($('esTimerPreset').value) || 25;
    esTimerTotal = mins * 60;
    esTimerSec = esTimerTotal;
    paintEssayTimer();
  });

  // Quick drills from selected lesson
  async function loadQuickDrillsForLesson(lessonId) {
    const box = $('esQuickDrills');
    if (!box) return;
    if (!lessonId) {
      box.classList.add('hide');
      box.innerHTML = '';
      return;
    }
    try {
      const ana = await api(`lessons/${lessonId}/analysis`);
      if (!ana) {
        box.classList.add('hide');
        return;
      }
      const prompts = [];
      (ana.practice || []).forEach((p) => prompts.push(String(p)));
      (ana.chapters || []).forEach((ch) => {
        (ch.drills || []).slice(0, 2).forEach((dr) => prompts.push(`[${ch.title}] ${dr}`));
      });
      if (!prompts.length) {
        box.classList.add('hide');
        return;
      }
      box.innerHTML = '<span style="font-size:12px;color:var(--ink-muted);align-self:center;margin-right:4px">Gợi ý nhanh từ bài học:</span>' +
        prompts.slice(0, 6).map((p, idx) =>
          `<button type="button" class="es-drill-chip" data-esdrill="${idx}">${esc(p.length > 68 ? p.slice(0, 68) + '…' : p)}</button>`
        ).join('');
      box.classList.remove('hide');
      box.querySelectorAll('[data-esdrill]').forEach((btn) => {
        btn.onclick = () => {
          const picked = prompts[Number(btn.dataset.esdrill)];
          if ($('esPrompt')) $('esPrompt').value = picked;
          saveEssayDraft();
          toast('Đã nạp đề tự luận từ bài học!');
        };
      });
    } catch {
      box.classList.add('hide');
    }
  }

  $('esLessonSel')?.addEventListener('change', () => {
    const opt = $('esLessonSel').selectedOptions[0];
    const subId = opt?.dataset?.sub;
    if (subId && $('esSubSel')) $('esSubSel').value = subId;
    loadQuickDrillsForLesson(Number($('esLessonSel').value) || 0);
  });

  function openEssayWithContext({ lessonId, subjectId, prompt } = {}) {
    showTab('essay');
    if (subjectId && $('esSubSel')) $('esSubSel').value = String(subjectId);
    if (lessonId && $('esLessonSel')) {
      $('esLessonSel').value = String(lessonId);
      const opt = $('esLessonSel').selectedOptions[0];
      if (opt?.dataset?.sub && $('esSubSel')) $('esSubSel').value = opt.dataset.sub;
      loadQuickDrillsForLesson(Number(lessonId));
    }
    if (prompt && $('esPrompt')) {
      $('esPrompt').value = prompt;
      saveEssayDraft();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Upload prompt file
  $('esPromptFile')?.addEventListener('change', async (ev) => {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    try {
      const txt = await extractTextFromDocFile(f);
      if (!txt) return toast('Không trích xuất được chữ từ file đề này.');
      if ($('esPrompt')) $('esPrompt').value = txt.slice(0, 4000);
      saveEssayDraft();
      toast(`Đã nạp đề bài từ "${f.name}"`);
    } catch (err) {
      toast('Lỗi đọc file đề: ' + err.message, { tone: 'err' });
    }
  });

  // AI Generate Essay Prompt
  $('btnEsGenPrompt')?.addEventListener('click', async () => {
    const btn = $('btnEsGenPrompt');
    setLoading(btn, true, 'AI đang ra đề…');
    try {
      const res = await api('essays/generate', {
        body: {
          subject_id: Number($('esSubSel')?.value) || null,
          lesson_id: Number($('esLessonSel')?.value) || null,
          difficulty: $('esDiffSel')?.value || 'medium',
        },
      });
      if ($('esPrompt')) $('esPrompt').value = (res.title ? `${res.title}\n\n` : '') + (res.prompt || '');
      if ($('esRubric') && Array.isArray(res.rubric) && res.rubric.length) {
        $('esRubric').value = res.rubric.map((r) => `- ${r.name} (${r.max}đ): ${r.desc || ''}`).join('\n');
        if ($('esRubricDetails')) $('esRubricDetails').open = true;
      }
      if (res.suggestedMinutes && $('esTimerPreset')) {
        const opts = [15, 25, 45, 60, 90];
        const closest = opts.reduce((a, b) => (Math.abs(b - res.suggestedMinutes) < Math.abs(a - res.suggestedMinutes) ? b : a), 25);
        $('esTimerPreset').value = String(closest);
        stopEssayTimer();
        esTimerTotal = closest * 60;
        esTimerSec = esTimerTotal;
        paintEssayTimer();
      }
      saveEssayDraft();
      window.Scene3D?.pulse(0xa78bfa);
      toast(`AI đã tạo đề tự luận (${(res.engine || 'AI').toUpperCase()})!`);
    } catch (err) {
      toast('Không tạo được đề: ' + err.message, { tone: 'err' });
    } finally {
      setLoading(btn, false);
    }
  });

  // Attachment handling (File PDF/DOCX/TXT/MD or Handwritten Image)
  function clearEssayAttachment() {
    esAttached = null;
    if ($('esDropTitle')) $('esDropTitle').textContent = 'Kéo thả bài làm hoặc chọn file từ máy';
    $('btnEsRemoveFile')?.classList.add('hide');
    if ($('esFilePreview')) {
      $('esFilePreview').classList.add('hide');
      $('esFilePreview').innerHTML = '';
    }
    if ($('esAttachBadge')) {
      $('esAttachBadge').classList.add('hide');
      $('esAttachBadge').textContent = '';
    }
  }

  $('btnEsRemoveFile')?.addEventListener('click', clearEssayAttachment);

  async function handleEssayAnswerFile(file) {
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const isImage = ['png', 'jpg', 'jpeg', 'webp'].includes(ext) || (file.type || '').startsWith('image/');
    try {
      msg('esMsg', 'Đang đọc file bài làm…', true);
      if (isImage) {
        const dataUrl = await compressImageToDataUrl(file);
        esAttached = { name: file.name, kind: 'image', imageDataUrl: dataUrl };
        $('esFilePreview').innerHTML =
          `<div class="es-file-preview-head"><strong>🖼 ${esc(file.name)}</strong><span class="badge badge-mcq">Ảnh viết tay · AI Vision</span></div>` +
          `<img src="${dataUrl}" alt="Xem trước ảnh bài làm">`;
      } else {
        const text = await extractTextFromDocFile(file);
        if (!text) return msg('esMsg', 'Không trích xuất được chữ từ tệp này (nếu là PDF scan ảnh, hãy chụp ảnh PNG/JPG rồi tải lên).');
        esAttached = { name: file.name, kind: 'text', text };
        const wc = text.split(/\s+/).filter(Boolean).length;
        $('esFilePreview').innerHTML =
          `<div class="es-file-preview-head"><strong>📄 ${esc(file.name)}</strong><span class="badge badge-ok mono">${wc.toLocaleString('vi-VN')} từ</span></div>` +
          `<pre>${esc(text.slice(0, 2400))}${text.length > 2400 ? '\n… (sẽ gửi đủ 100% nội dung khi chấm)' : ''}</pre>`;
      }
      $('esDropTitle').textContent = `Đã đính kèm: ${file.name}`;
      $('btnEsRemoveFile')?.classList.remove('hide');
      $('esFilePreview')?.classList.remove('hide');
      if ($('esAttachBadge')) {
        $('esAttachBadge').textContent = `📎 ${file.name}`;
        $('esAttachBadge').classList.remove('hide');
      }
      msg('esMsg', `Đã nạp "${file.name}" — sẵn sàng nộp cho AI chấm!`, true);
      window.Scene3D?.pulse(0x38bdf8);
    } catch (err) {
      msg('esMsg', 'Lỗi đọc file: ' + err.message);
    }
  }

  $('esAnswerFile')?.addEventListener('change', async (ev) => {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (f) await handleEssayAnswerFile(f);
  });

  const esDz = $('esDropzone');
  if (esDz) {
    ['dragenter', 'dragover'].forEach((evt) => {
      esDz.addEventListener(evt, (e) => { e.preventDefault(); esDz.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      esDz.addEventListener(evt, (e) => { e.preventDefault(); esDz.classList.remove('dragover'); });
    });
    esDz.addEventListener('drop', (e) => {
      const f = e.dataTransfer?.files?.[0];
      if (f) handleEssayAnswerFile(f);
    });
  }

  // Render Grading Result
  function renderEssayGrade(grade, meta = {}) {
    const card = $('esResultCard');
    if (!card || !grade) return;
    card.classList.remove('hide');

    const score = Number(grade.score) || 0;
    const maxScore = Number(grade.maxScore) || 10;
    const pct = Math.max(0, Math.min(1, score / maxScore));
    const circ = 314.16;
    if ($('esScoreRing')) {
      $('esScoreRing').style.strokeDashoffset = String(circ * (1 - pct));
    }
    if ($('esScoreVal')) $('esScoreVal').textContent = score.toFixed(1);
    if ($('esGradeLabel')) $('esGradeLabel').textContent = grade.gradeLabel || 'Đã chấm';
    if ($('esResultEngine')) $('esResultEngine').textContent = 'AI: ' + String(meta.engine || 'AI').toUpperCase();
    if ($('esSummaryText')) $('esSummaryText').textContent = grade.summary || '';

    const xpBadge = $('esXpBadge');
    if (xpBadge) {
      if (meta.xpEarned) {
        xpBadge.textContent = `+${meta.xpEarned} XP`;
        xpBadge.classList.remove('hide');
      } else {
        xpBadge.classList.add('hide');
      }
    }

    const extBox = $('esExtractedBox');
    if (extBox) {
      if (grade.extractedText) {
        extBox.innerHTML = `<strong>Nội dung AI đọc được từ ảnh bài làm:</strong><br>${esc(grade.extractedText)}`;
        extBox.classList.remove('hide');
      } else {
        extBox.classList.add('hide');
      }
    }

    const critEl = $('esCriteriaList');
    if (critEl) {
      critEl.innerHTML = (grade.criteria || []).map((c) => {
        const cPct = c.max > 0 ? Math.min(100, Math.round((c.score / c.max) * 100)) : 0;
        return `
          <div class="es-crit-card">
            <div class="es-crit-top">
              <span>${esc(c.name)}</span>
              <span class="mono" style="color:var(--accent)">${Number(c.score).toFixed(2).replace(/\.00$/, '')} / ${Number(c.max).toFixed(2).replace(/\.00$/, '')}</span>
            </div>
            <div class="es-crit-bar"><i style="width:${cPct}%"></i></div>
            <p>${esc(c.comment || '')}</p>
          </div>`;
      }).join('');
    }

    const renderList = (id, arr, bullet, cls = '') => {
      const el = $(id);
      if (!el) return;
      el.innerHTML = (arr && arr.length)
        ? arr.map((x) => `<li><span class="list-bullet ${cls}">${bullet}</span><span>${esc(x)}</span></li>`).join('')
        : `<li><span class="list-bullet ${cls}">•</span><span>Không có mục nào.</span></li>`;
    };
    renderList('esStrengths', grade.strengths, '✓', 'emerald');
    renderList('esWeaknesses', grade.weaknesses, '!', 'coral');
    renderList('esSuggestions', grade.suggestions, '✦', 'sky');

    const modelWrap = $('esModelWrap');
    const modelBody = $('esModelAnswer');
    const toggleBtn = $('btnEsToggleModel');
    if (modelWrap && modelBody) {
      if (grade.modelAnswer) {
        modelWrap.classList.remove('hide');
        modelBody.textContent = grade.modelAnswer;
        modelBody.classList.remove('hide');
        if (toggleBtn) toggleBtn.textContent = 'Ẩn bài mẫu';
      } else {
        modelWrap.classList.add('hide');
      }
    }

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  $('btnEsToggleModel')?.addEventListener('click', () => {
    const body = $('esModelAnswer');
    const btn = $('btnEsToggleModel');
    if (!body || !btn) return;
    const hidden = body.classList.toggle('hide');
    btn.textContent = hidden ? 'Hiện bài mẫu' : 'Ẩn bài mẫu';
  });

  $('btnEsRetry')?.addEventListener('click', () => {
    setEssayMode('editor');
    $('esAnswer')?.focus();
    $('esAnswer')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast('Hãy chỉnh sửa bài làm theo gợi ý của AI rồi nộp chấm lại nhé!');
  });

  // Submit Essay for AI Grading
  $('btnEsGrade')?.addEventListener('click', async () => {
    const prompt = ($('esPrompt')?.value || '').trim();
    const rubric = ($('esRubric')?.value || '').trim();
    const typedAnswer = ($('esAnswer')?.value || '').trim();
    const fileText = esAttached?.kind === 'text' ? (esAttached.text || '').trim() : '';
    const imageDataUrl = esAttached?.kind === 'image' ? esAttached.imageDataUrl : null;

    if (!prompt) {
      msg('esMsg', 'Hãy nhập hoặc chọn đề bài tự luận ở Bước 1 trước.');
      return $('esPrompt')?.focus();
    }
    if (!typedAnswer && !fileText && !imageDataUrl) {
      msg('esMsg', 'Hãy viết bài làm trực tiếp hoặc tải file / ảnh bài làm lên trước khi chấm.');
      return;
    }

    const combinedText = [typedAnswer, fileText].filter(Boolean).join('\n\n--- NỘI DUNG TỪ FILE ĐÍNH KÈM ---\n\n');
    let submissionMode = 'editor';
    if (imageDataUrl && typedAnswer) submissionMode = 'hybrid';
    else if (imageDataUrl) submissionMode = 'image';
    else if (fileText && typedAnswer) submissionMode = 'hybrid';
    else if (fileText) submissionMode = 'file';

    stopEssayTimer();
    const btn = $('btnEsGrade');
    setLoading(btn, true, 'AI đang chấm bài…');
    $('esLoader')?.classList.remove('hide');
    msg('esMsg', '', true);

    try {
      const res = await api('essays/grade', {
        body: {
          subject_id: Number($('esSubSel')?.value) || null,
          lesson_id: Number($('esLessonSel')?.value) || null,
          prompt,
          rubric,
          answer_text: combinedText,
          file_name: esAttached?.name || null,
          submission_mode: submissionMode,
          image_data_url: imageDataUrl,
        },
      });
      renderEssayGrade(res.grade, { engine: res.engine, xpEarned: res.xpEarned });
      if (res.totalPoints != null) animateNumber($('hudPts'), res.totalPoints);
      if ((res.score || 0) >= 8) window.Scene3D?.celebrate(28);
      else window.Scene3D?.pulse(0x14e2c6);
      toast(`AI đã chấm xong: ${Number(res.score).toFixed(1)}/10 (+${res.xpEarned} XP)!`);
      loadEssays();
      refreshAll();
    } catch (err) {
      msg('esMsg', 'Lỗi chấm bài: ' + err.message);
      toast('Lỗi chấm bài: ' + err.message, { tone: 'err' });
    } finally {
      $('esLoader')?.classList.add('hide');
      setLoading(btn, false);
    }
  });

  // Load Essay History
  async function loadEssays() {
    restoreEssayDraft();
    paintEssayTimer();
    try {
      const data = await api('essays');
      esHistoryItems = data.items || [];
      const st = data.stats || { count: 0, avgScore: 0, bestScore: 0 };
      if ($('esStatCount')) $('esStatCount').textContent = String(st.count);
      if ($('esStatAvg')) $('esStatAvg').textContent = st.count ? Number(st.avgScore).toFixed(1) : '—';
      if ($('esStatBest')) $('esStatBest').textContent = st.count ? Number(st.bestScore).toFixed(1) : '—';
      if ($('esHistBadge')) $('esHistBadge').textContent = `${st.count} bài`;

      const listEl = $('esHistoryList');
      if (!listEl) return;
      if (!esHistoryItems.length) {
        listEl.innerHTML = '<div class="empty-state"><strong>Chưa có bài tự luận nào được chấm</strong><span>Hãy tạo đề hoặc nhập câu hỏi ở trên, làm bài và bấm Chấm điểm để bắt đầu!</span></div>';
        return;
      }

      const modeMap = { editor: 'Viết trực tiếp', file: 'Nộp file', image: 'Ảnh viết tay', hybrid: 'Viết + File' };
      listEl.innerHTML = esHistoryItems.map((it) => {
        const sc = Number(it.score) || 0;
        const scCls = sc >= 8 ? '' : sc >= 5.5 ? 'mid' : 'low';
        const dt = it.created_at ? new Date(String(it.created_at).replace(' ', 'T')).toLocaleDateString('vi-VN') : '';
        return `
          <div class="es-hist-item" data-esid="${it.id}">
            <div class="es-hist-score mono ${scCls}">${sc.toFixed(1)}</div>
            <div class="es-hist-info">
              <strong>${esc(it.prompt.split('\n')[0])}</strong>
              <div class="es-hist-meta">
                ${it.subject_name ? `<span class="badge badge-essay">${esc(it.subject_name)}</span>` : ''}
                <span class="badge badge-neutral">${esc(modeMap[it.submission_mode] || 'Tự luận')}</span>
                ${it.file_name ? `<span>📎 ${esc(it.file_name)}</span>` : ''}
                <span>${esc(dt)}</span>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex:none">
              <button type="button" class="btn btn-ghost btn-xs" data-esview="${it.id}">Xem điểm</button>
              <button type="button" class="btn btn-ghost btn-xs" data-esload="${it.id}">Làm lại</button>
              <button type="button" class="btn btn-ghost btn-xs" data-esdel="${it.id}" title="Xóa">✕</button>
            </div>
          </div>`;
      }).join('');

      listEl.querySelectorAll('[data-esview]').forEach((b) => {
        b.onclick = () => {
          const item = esHistoryItems.find((x) => x.id === Number(b.dataset.esview));
          if (item) renderEssayGrade(item.grade, { engine: item.engine });
        };
      });
      listEl.querySelectorAll('[data-esload]').forEach((b) => {
        b.onclick = () => {
          const item = esHistoryItems.find((x) => x.id === Number(b.dataset.esload));
          if (!item) return;
          if ($('esPrompt')) $('esPrompt').value = item.prompt || '';
          if ($('esRubric')) $('esRubric').value = item.rubric || '';
          if ($('esAnswer')) $('esAnswer').value = item.answer_text || '';
          if (item.subject_id && $('esSubSel')) $('esSubSel').value = String(item.subject_id);
          if (item.lesson_id && $('esLessonSel')) $('esLessonSel').value = String(item.lesson_id);
          setEssayMode('editor');
          updateEssayWordCount();
          saveEssayDraft();
          $('esAnswer')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          toast('Đã nạp lại đề và bài làm cũ — bạn có thể sửa và chấm lại!');
        };
      });
      listEl.querySelectorAll('[data-esdel]').forEach((b) => {
        b.onclick = async () => {
          try {
            await api(`essays/${b.dataset.esdel}`, { method: 'DELETE' });
            toast('Đã xóa bài tự luận khỏi lịch sử.');
            loadEssays();
          } catch (err) {
            toast('Lỗi xóa: ' + err.message, { tone: 'err' });
          }
        };
      });
    } catch (err) {
      toast('Không tải được lịch sử tự luận: ' + err.message, { tone: 'err' });
    }
  }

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
