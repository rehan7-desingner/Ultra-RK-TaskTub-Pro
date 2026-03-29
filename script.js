document.addEventListener('DOMContentLoaded', () => {
    // ════════════════════════════════════════
    //   RK-TASKHUB PRO — FINAL MASTER ENGINE
    // ════════════════════════════════════════
    let hubData = JSON.parse(localStorage.getItem('rk_pro_data')) || null;
    let tasks   = hubData ? (hubData.tasks || []) : [];
    let hubXP   = hubData ? (hubData.xp   || 0) : 0;
    let currentMood   = hubData ? (hubData.mood || 'growth') : 'growth';

    let isZenMode       = false;
    let currentView     = 'hub';
    let currentFilter   = 'all';
    let currentWindow   = 'day';           // Progress chart window
    let isDarkMode      = localStorage.getItem('rk_pro_theme') !== 'light';
    let pomodoroTime    = 25 * 60;
    let pomodoroInterval= null;
    let isTimerRunning  = false;
    let currentSound    = null;

    const soundUrls = {
        lofi  : 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
        rain  : 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
        cafe  : 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
        binary: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3'
    };

    const $ = id => document.getElementById(id);

    // ── HELPERS ─────────────────────────────
    const todayStr = () => new Date().toISOString().split('T')[0];
    const dateStr  = d  => d.toISOString().split('T')[0];

    function isSameDay(a, b) {
        return a.getFullYear() === b.getFullYear() &&
               a.getMonth()    === b.getMonth()    &&
               a.getDate()     === b.getDate();
    }

    // ── AUDIO ───────────────────────────────
    let audioCtx = null;
    const getAudio = () => {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        return audioCtx;
    };

    function stopAllAudio() {
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        try { if (audioCtx) { audioCtx.close(); audioCtx = null; } } catch(e){}
        if (currentSound) { currentSound.pause(); currentSound = null; }
        document.querySelectorAll('.sound-icon').forEach(si => si.classList.remove('active'));
    }

    function playSFX(type) {
        try {
            const ctx = getAudio();
            if (type === 'click') {
                const o = ctx.createOscillator(), g = ctx.createGain();
                o.connect(g); g.connect(ctx.destination);
                o.frequency.value = 600;
                g.gain.setValueAtTime(0.05, ctx.currentTime);
                g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
                o.start(); o.stop(ctx.currentTime + 0.08);
            }
            if (type === 'success') {
                [523, 659, 783, 1046].forEach((f, i) => {
                    const os = ctx.createOscillator(), gn = ctx.createGain();
                    os.connect(gn); gn.connect(ctx.destination);
                    os.frequency.value = f;
                    gn.gain.setValueAtTime(0.15, ctx.currentTime + i * 0.12);
                    gn.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.4);
                    os.start(ctx.currentTime + i * 0.12);
                    os.stop(ctx.currentTime + i * 0.12 + 0.4);
                });
            }
            if (type === 'alarm') {
                const siren = ctx.createOscillator(), gainS = ctx.createGain();
                siren.connect(gainS); gainS.connect(ctx.destination);
                siren.type = 'sawtooth';
                for (let i = 0; i < 20; i++) {
                    const t = ctx.currentTime + i * 0.5;
                    siren.frequency.setValueAtTime(880, t);
                    siren.frequency.setValueAtTime(440, t + 0.25);
                    gainS.gain.setValueAtTime(0.25, t);
                    gainS.gain.setValueAtTime(0.05, t + 0.25);
                }
                siren.start(); siren.stop(ctx.currentTime + 10);
            }
        } catch(e) {}
    }

    // ── SPEECH ──────────────────────────────
    function speak(text) {
        if (!window.speechSynthesis) return;
        window.speechSynthesis.cancel();
        const msg = new SpeechSynthesisUtterance(text);
        msg.rate = 1.0; msg.pitch = 1.0;
        window.speechSynthesis.speak(msg);
    }

    // ── DATA ────────────────────────────────
    const save = () => {
        if (!hubData) return;
        hubData = { ...hubData, tasks, xp: hubXP, mood: currentMood };
        localStorage.setItem('rk_pro_data', JSON.stringify(hubData));
    };

    // ══════════════════════════════════════════
    //   GLOBAL CLICK HANDLER — THE ONLY PLACE
    // ══════════════════════════════════════════
    document.body.addEventListener('click', e => {
        const t = e.target;

        // ── Plan button ──────────────────────
        if (t.closest('#add-task-btn')) {
            const zone = $('expandable-plan-zone');
            zone.classList.toggle('active');
            $('close-inline-plan').style.display = zone.classList.contains('active') ? 'inline-block' : 'none';
            if (zone.classList.contains('active')) $('task-title').focus();
            return;
        }
        if (t.closest('#close-inline-plan')) {
            $('expandable-plan-zone').classList.remove('active');
            $('close-inline-plan').style.display = 'none';
            $('edit-id').value = '';
            return;
        }

        // ── Filter pills — read data-filter from the button itself ──
        if (t.closest('.f-pill')) {
            const pill = t.closest('.f-pill');
            currentFilter = pill.dataset.filter;
            document.querySelectorAll('.f-pill').forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            renderTasks();
            return;
        }

        // ── Nav tabs ─────────────────────────
        if (t.closest('.nav-tab')) {
            const tab = t.closest('.nav-tab');
            currentView = tab.dataset.view;
            document.querySelectorAll('.nav-tab').forEach(n => n.classList.remove('active'));
            tab.classList.add('active');
            updateHub();
            return;
        }

        // ── Chart window tabs ─────────────────
        if (t.closest('.chart-tab')) {
            const ct = t.closest('.chart-tab');
            currentWindow = ct.dataset.window;
            document.querySelectorAll('.chart-tab').forEach(c => c.classList.remove('active'));
            ct.classList.add('active');
            renderAnalytics();
            return;
        }

        // ── Task check dot ────────────────────
        if (t.closest('.task-check-dot')) {
            const card   = t.closest('.task-card');
            const taskId = card.dataset.id;
            const task   = tasks.find(x => x.id === taskId);
            if (!task) return;
            task.completed = !task.completed;
            if (task.completed) {
                task.completedAt = new Date().toISOString();
                hubXP += 50;
                playSFX('success');
                showSplash();
                speak(`You have completed the task, ${hubData?.name || 'RK'}.`);
                createConfetti();
            } else {
                task.completedAt = null;
            }
            updateHub();
            return;
        }

        // ── Repeat button ─────────────────────
        if (t.closest('.repeat-btn')) {
            const taskId = t.closest('.task-card').dataset.id;
            const orig   = tasks.find(x => x.id === taskId);
            if (!orig) return;
            const clone = { ...orig, id: Date.now().toString(), completed: false, alarmed: false, completedAt: null };
            tasks.unshift(clone);
            currentFilter = 'all';
            document.querySelectorAll('.f-pill').forEach(p => p.classList.toggle('active', p.dataset.filter === 'all'));
            updateHub();
            return;
        }

        // ── Edit button ───────────────────────
        if (t.closest('.edit-btn')) {
            const taskId = t.closest('.task-card').dataset.id;
            const task   = tasks.find(x => x.id === taskId);
            if (task) {
                $('edit-id').value    = task.id;
                $('task-title').value = task.title;
                $('task-date').value  = task.date;
                $('task-time').value  = task.time;
                $('task-priority').value = task.priority;
                $('task-category').value = task.category;
                $('expandable-plan-zone').classList.add('active');
                $('close-inline-plan').style.display = 'inline-block';
                $('task-title').focus();
            }
            return;
        }

        // ── Delete button ─────────────────────
        if (t.closest('.del-btn')) {
            if (confirm('Remove this directive?')) {
                const taskId = t.closest('.task-card').dataset.id;
                tasks = tasks.filter(x => x.id !== taskId);
                updateHub();
            }
            return;
        }

        // ── Header controls ───────────────────
        if (t.closest('#zen-toggle')) {
            isZenMode = !isZenMode;
            $('zen-focus-meter').style.display = isZenMode ? 'block' : 'none';
            applyTheme(); updateHub(); return;
        }
        if (t.closest('#theme-toggle')) {
            isDarkMode = !isDarkMode;
            localStorage.setItem('rk_pro_theme', isDarkMode ? 'dark' : 'light');
            applyTheme(); return;
        }
        if (t.closest('#header-logout')) {
            if (confirm('Disconnect Hub? All audio will stop.')) {
                stopAllAudio(); localStorage.clear(); window.location.reload();
            }
            return;
        }

        // ── Alarm dismiss ─────────────────────
        if (t.closest('#dismiss-alarm')) {
            stopAllAudio();
            $('alarm-overlay').style.display = 'none';
            return;
        }

        // ── Pomodoro ──────────────────────────
        if (t.closest('#pomodoro-btn')) { toggleTimer(); return; }
        if (t.closest('#pomodoro-reset')) { resetTimer(); return; }

        // ── Mood ──────────────────────────────
        if (t.closest('.mood-emoji')) {
            currentMood = t.closest('.mood-emoji').dataset.mood;
            applyTheme(); save(); return;
        }

        // ── Soundscape ────────────────────────
        if (t.closest('.sound-icon')) {
            const si = t.closest('.sound-icon');
            if (currentSound) { currentSound.pause(); currentSound = null; }
            if (si.id !== 'stop-sounds') {
                currentSound = new Audio(soundUrls[si.dataset.sound]);
                currentSound.loop = true; currentSound.play();
            }
            document.querySelectorAll('.sound-icon').forEach(s => s.classList.toggle('active', s === si));
            return;
        }
    });

    // ── Search live update ─────────────────
    document.body.addEventListener('input', e => {
        if (e.target.id === 'search-input') renderTasks();
    });

    // ══════════════════════════════════════
    //   UPDATE HUB — MASTER RENDER SWITCH
    // ══════════════════════════════════════
    function updateHub() {
        document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
        const view = $(`view-${currentView}`);
        if (view) view.classList.add('active');

        if (currentView === 'hub')      renderTasks();
        if (currentView === 'calendar') renderCalendar();
        if (currentView === 'progress') renderAnalytics();
        if (currentView === 'history')  renderHistory();
        if (currentView === 'profile')  renderProfile();

        syncUI();
        save();
    }

    function syncUI() {
        const doneCount = tasks.filter(t => t.completed).length;
        const total     = tasks.length;
        const active    = total - doneCount;

        if ($('greeting-text'))    $('greeting-text').textContent = `Welcome, ${hubData?.name || 'RK'}`;
        if ($('battery-fill'))     $('battery-fill').setAttribute('width', Math.round((Math.min(doneCount, 10) / 10) * 28));
        if ($('xp-bar-fill'))      $('xp-bar-fill').style.width = ((hubXP % 500) / 5) + '%';
        if ($('hub-level-display'))$('hub-level-display').textContent = `LVL ${Math.floor(hubXP / 500) + 1}`;
        if ($('count-total'))      $('count-total').textContent  = total;
        if ($('count-active'))     $('count-active').textContent = active;
        if ($('count-resolved'))   $('count-resolved').textContent = doneCount;
    }

    // ══════════════════════════
    //   TASK LIST RENDERER
    // ══════════════════════════
    function renderTasks() {
        const list = $('task-list'); if (!list) return;
        list.innerHTML = '';
        const q = ($('search-input')?.value || '').toLowerCase();

        let pool = tasks.filter(t => t.title.toLowerCase().includes(q));
        if (currentFilter === 'active') pool = pool.filter(t => !t.completed);
        if (currentFilter === 'done')   pool = pool.filter(t => t.completed);
        if (isZenMode && pool.some(t => !t.completed)) pool = [pool.find(t => !t.completed)];

        // Separate: active tasks on top, completed at bottom
        const active    = pool.filter(t => !t.completed);
        const completed = pool.filter(t =>  t.completed);
        const ordered   = [...active, ...completed];

        const empty = $('empty-state');
        if (empty) empty.style.display = ordered.length === 0 ? 'flex' : 'none';

        ordered.forEach((t, i) => {
            const card = document.createElement('div');
            card.className = `task-card prio-${t.priority} ${t.completed ? 'completed-card' : ''}`;
            card.dataset.id = t.id;
            card.style.animationDelay = `${i * 0.06}s`;

            const repeatBtn = t.completed
                ? `<button class="repeat-btn" title="Repeat for tomorrow">🔄</button>`
                : '';

            card.innerHTML = `
                <div class="task-check-dot ${t.completed ? 'checked' : ''}"></div>
                <div class="task-info">
                    <div class="task-title ${t.completed ? 'strike' : ''}">${t.title}</div>
                    <small class="task-meta">${t.date} @ ${t.time} · ${t.category || ''}</small>
                </div>
                <div class="card-btns">
                    ${repeatBtn}
                    <button class="edit-btn" title="Edit">✏️</button>
                    <button class="del-btn" title="Delete">🗑️</button>
                </div>`;
            list.appendChild(card);
        });
    }

    // ══════════════════════════
    //   CALENDAR
    // ══════════════════════════
    function renderCalendar() {
        const grid = $('calendar-grid'); if (!grid) return; grid.innerHTML = '';
        const now   = new Date();
        const m     = now.getMonth();
        const y     = now.getFullYear();
        const today = now.getDate();
        if ($('current-month-display'))
            $('current-month-display').textContent = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(now);

        const days  = new Date(y, m + 1, 0).getDate();
        const start = new Date(y, m, 1).getDay();

        for (let i = 0; i < start; i++) grid.appendChild(document.createElement('div'));
        for (let d = 1; d <= days; d++) {
            const cell = document.createElement('div');
            const ds   = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const hasTasks = tasks.some(t => t.date === ds);
            const hasDone  = tasks.some(t => t.date === ds && t.completed);
            cell.className = `calendar-day ${d === today ? 'today' : ''}`;
            cell.innerHTML = `<span>${d}</span>${hasTasks ? `<div class="day-dot ${hasDone ? 'done-dot' : ''}"></div>` : ''}`;
            grid.appendChild(cell);
        }
    }

    // ══════════════════════════════════════════════
    //   ANALYTICS — Day / Week / Month Bar Charts
    // ══════════════════════════════════════════════
    function renderAnalytics() {
        const now   = new Date();
        const chart = $('bar-chart');
        if (!chart) return;
        chart.innerHTML = '';

        let labels = [], completed = [], planned = [];

        if (currentWindow === 'day') {
            // Show hours 0-23
            if ($('chart-label')) $('chart-label').textContent = 'Today — Hourly Breakdown';
            for (let h = 0; h < 24; h++) {
                const label = `${String(h).padStart(2,'0')}h`;
                const total = tasks.filter(t => {
                    const d = new Date(t.date + 'T00:00:00');
                    return isSameDay(d, now) && parseInt(t.time) === h;
                }).length;
                const done = tasks.filter(t => {
                    if (!t.completed || !t.completedAt) return false;
                    const d = new Date(t.completedAt);
                    return isSameDay(d, now) && d.getHours() === h;
                }).length;
                labels.push(label); planned.push(total); completed.push(done);
            }
        }

        if (currentWindow === 'week') {
            if ($('chart-label')) $('chart-label').textContent = 'This Week — Daily Breakdown';
            const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
            for (let i = 6; i >= 0; i--) {
                const d = new Date(now); d.setDate(d.getDate() - i);
                const ds = dateStr(d);
                labels.push(dayNames[d.getDay()]);
                planned.push(tasks.filter(t => t.date === ds).length);
                completed.push(tasks.filter(t => t.completed && t.completedAt && t.completedAt.startsWith(ds)).length);
            }
        }

        if (currentWindow === 'month') {
            if ($('chart-label')) $('chart-label').textContent = 'This Month — Weekly Breakdown';
            const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
            for (let w = 1; w <= 5; w++) {
                const start = (w - 1) * 7 + 1;
                const end   = Math.min(w * 7, daysInMonth);
                if (start > daysInMonth) break;
                labels.push(`Wk ${w}`);
                let p = 0, c = 0;
                for (let d = start; d <= end; d++) {
                    const ds = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
                    p += tasks.filter(t => t.date === ds).length;
                    c += tasks.filter(t => t.completed && t.completedAt && t.completedAt.startsWith(ds)).length;
                }
                planned.push(p); completed.push(c);
            }
        }

        // Totals for stat cards
        const totalDone  = completed.reduce((a, b) => a + b, 0);
        const totalPlan  = planned.reduce((a, b) => a + b, 0);
        if ($('stat-done'))  $('stat-done').textContent  = totalDone;
        if ($('stat-total')) $('stat-total').textContent = totalPlan;
        if ($('stat-rate'))  $('stat-rate').textContent  = totalPlan ? Math.round((totalDone / totalPlan) * 100) + '%' : '0%';

        // Render bars
        const maxVal = Math.max(...planned, 1);
        labels.forEach((lbl, i) => {
            const bar = document.createElement('div');
            bar.className = 'bar-group';
            const planH = Math.round((planned[i] / maxVal) * 100);
            const doneH = Math.round((completed[i] / maxVal) * 100);
            bar.innerHTML = `
                <div class="bars">
                    <div class="bar bar-plan" style="height:${planH}px" title="Planned: ${planned[i]}"></div>
                    <div class="bar bar-done" style="height:${doneH}px" title="Done: ${completed[i]}"></div>
                </div>
                <div class="bar-label">${lbl}</div>`;
            chart.appendChild(bar);
        });
    }

    // ══════════════════════════════════════════════
    //   MISSION LOG — Today / Yesterday / Earlier
    // ══════════════════════════════════════════════
    function renderHistory() {
        const now       = new Date();
        const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1);
        const weekAgo   = new Date(now); weekAgo.setDate(weekAgo.getDate() - 7);

        const done = tasks.filter(t => t.completed && t.completedAt)
                          .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));

        const todayTasks     = done.filter(t => isSameDay(new Date(t.completedAt), now));
        const yesterdayTasks = done.filter(t => isSameDay(new Date(t.completedAt), yesterday));
        const earlierTasks   = done.filter(t => !isSameDay(new Date(t.completedAt), now) && !isSameDay(new Date(t.completedAt), yesterday));

        const weekCount = done.filter(t => new Date(t.completedAt) >= weekAgo).length;

        if ($('hist-today'))     $('hist-today').textContent     = todayTasks.length;
        if ($('hist-yesterday')) $('hist-yesterday').textContent = yesterdayTasks.length;
        if ($('hist-week'))      $('hist-week').textContent      = weekCount;

        renderHistoryGroup('history-today',     todayTasks,     '✅ Today');
        renderHistoryGroup('history-yesterday', yesterdayTasks, '📅 Yesterday');
        renderHistoryGroup('history-earlier',   earlierTasks,   '📜 Earlier');
    }

    function renderHistoryGroup(containerId, list, heading) {
        const el = $(containerId); if (!el) return;
        if (list.length === 0) { el.innerHTML = ''; return; }

        el.innerHTML = `<div class="history-group-label">${heading} (${list.length})</div>`;
        list.forEach(t => {
            const c = document.createElement('div');
            c.className = 'history-card';
            c.innerHTML = `
                <div class="hc-title">✓ ${t.title}</div>
                <small class="hc-time">${new Date(t.completedAt).toLocaleString()}</small>`;
            el.appendChild(c);
        });
    }

    function renderProfile() {
        if ($('profile-name')) $('profile-name').value = hubData?.name || 'RK';
    }

    // ══════════════════════════
    //   ALARM CHECK
    // ══════════════════════════
    function checkAlarms() {
        const now = new Date();
        const dS  = todayStr();
        const tS  = now.toTimeString().slice(0, 5);
        tasks.forEach(t => {
            if (!t.completed && !t.alarmed && t.date === dS && t.time === tS) {
                t.alarmed = true;
                const overlay = $('alarm-overlay');
                if (overlay) {
                    $('alarm-task-header').textContent = `⏰ ${t.title}`;
                    $('alarm-task-msg').textContent    = `Complete this with ${hubData?.name || 'RK'}!`;
                    overlay.style.display = 'flex';
                }
                playSFX('alarm');
                speak(`Complete the ${t.title} with ${hubData?.name || 'RK'}.`);
                save();
            }
        });
    }

    // ══════════════════════════
    //   POMODORO
    // ══════════════════════════
    function toggleTimer() {
        if (isTimerRunning) {
            clearInterval(pomodoroInterval);
            $('pomodoro-btn').textContent = 'RESUME FOCUS';
        } else {
            pomodoroInterval = setInterval(() => {
                if (pomodoroTime > 0) { pomodoroTime--; updateTimerDisplay(); }
                else { clearInterval(pomodoroInterval); playSFX('success'); alert('Focus session complete!'); resetTimer(); }
            }, 1000);
            $('pomodoro-btn').textContent = 'PAUSE';
        }
        isTimerRunning = !isTimerRunning;
    }

    function resetTimer() {
        clearInterval(pomodoroInterval);
        pomodoroTime = 25 * 60;
        isTimerRunning = false;
        updateTimerDisplay();
        if ($('pomodoro-btn')) $('pomodoro-btn').textContent = 'INITIATE FOCUS';
    }

    function updateTimerDisplay() {
        const m = Math.floor(pomodoroTime / 60);
        const s = pomodoroTime % 60;
        const display = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
        if ($('focus-timer-val')) $('focus-timer-val').textContent = display;
    }

    // ══════════════════════════
    //   EFFECTS
    // ══════════════════════════
    function showSplash() {
        const s = $('success-splash'); if (!s) return;
        const msg = $('success-name-msg');
        if (msg) msg.textContent = `Well done, ${hubData?.name || 'RK'}!`;
        s.style.display = 'flex';
        setTimeout(() => s.style.display = 'none', 2500);
    }

    function createConfetti() {
        const colors = ['#00ff88', '#ff7a00', '#3b82f6', '#ff0080', '#ffdd00'];
        for (let i = 0; i < 40; i++) {
            const c = document.createElement('div');
            c.className = 'confetti';
            c.style.cssText = `left:${Math.random()*100}vw; background:${colors[Math.floor(Math.random()*colors.length)]}; animation-delay:${Math.random()*0.5}s;`;
            document.body.appendChild(c);
            setTimeout(() => c.remove(), 3500);
        }
    }

    // ══════════════════════════
    //   THEME
    // ══════════════════════════
    function applyTheme() {
        document.body.className = `${isDarkMode ? 'dark-theme' : 'light-theme'} mood-${currentMood} ${isZenMode ? 'zen-active' : ''}`.trim();
        if ($('theme-toggle')) $('theme-toggle').textContent = isDarkMode ? '🌙' : '☀️';
    }

    // ══════════════════════════
    //   INIT
    // ══════════════════════════
    function checkAuth() {
        hubData = JSON.parse(localStorage.getItem('rk_pro_data')) || null;
        applyTheme();
        if (!hubData?.name) {
            $('auth-screen').style.display = 'flex';
            $('main-app').style.display    = 'none';
        } else {
            $('auth-screen').style.display = 'none';
            $('main-app').style.display    = 'block';
            tasks  = hubData.tasks || [];
            hubXP  = hubData.xp    || 0;
            currentMood = hubData.mood || 'growth';
            initHub();
        }
    }

    function initHub() {
        updateHub();
        updateTimerDisplay();
        setInterval(checkAlarms, 1000);
        setInterval(() => {
            if ($('live-time')) $('live-time').textContent = new Date().toLocaleTimeString('en-GB');
        }, 1000);
    }

    $('task-form').onsubmit = e => {
        e.preventDefault();
        const id = $('edit-id').value || Date.now().toString();
        const t  = {
            id,
            title    : $('task-title').value.trim(),
            date     : $('task-date').value,
            time     : $('task-time').value,
            priority : $('task-priority').value,
            category : $('task-category').value,
            completed: false,
            alarmed  : false,
            completedAt: null
        };
        const idx = tasks.findIndex(x => x.id === id);
        if (idx > -1) tasks[idx] = { ...tasks[idx], ...t };
        else tasks.unshift(t);

        $('expandable-plan-zone').classList.remove('active');
        $('close-inline-plan').style.display = 'none';
        $('edit-id').value = '';
        e.target.reset();
        updateHub();
    };

    $('setup-form').onsubmit = e => {
        e.preventDefault();
        hubData = { name: $('setup-name').value.trim(), tasks: [], xp: 0, mood: 'growth' };
        localStorage.setItem('rk_pro_data', JSON.stringify(hubData));
        checkAuth();
    };

    checkAuth();
});
