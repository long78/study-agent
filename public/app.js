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
      const items = active.querySelectorAll('.page-hero, .kpi-card, .card-3d:not(.hide), .exam-spotlight:not(.hide)');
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

    const goStageBtn = $('btnGoStageMap');
    if (goStageBtn) {
      goStageBtn.onclick = () => {
        activeStageLessonId = lessonId;
        showTab('stages');
      };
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
          <label class="unit-drill-check">
            <input type="checkbox" id="smDrillCheck" ${stageModalState.drillChecked ? 'checked' : ''}>
            <span>Tôi đã nắm kiến thức và hoàn thành phần vận dụng của bài này</span>
          </label>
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
