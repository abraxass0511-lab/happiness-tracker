/* ==========================================
   나의 진짜 행복 측정기 — v7 Firebase Edition
   ========================================== */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.8.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from 'https://www.gstatic.com/firebasejs/11.8.1/firebase-auth.js';
import { getFirestore, doc, setDoc, getDoc, getDocs, deleteDoc, collection, query, where, writeBatch }
  from 'https://www.gstatic.com/firebasejs/11.8.1/firebase-firestore.js';

// ── Firebase Config ──
const firebaseConfig = {
  apiKey: "AIzaSyAoFR4x915_qTg3hRP2JJWqqmi5n7tpUUo",
  authDomain: "happiness-tracker-ys.firebaseapp.com",
  projectId: "happiness-tracker-ys",
  storageBucket: "happiness-tracker-ys.firebasestorage.app",
  messagingSenderId: "523446970447",
  appId: "1:523446970447:web:ba329cb8eff2252f95623a"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();

// ── State ──
let currentUser = null;
let calendarDate = new Date();
let checks = [false, false, false];
let logsCache = {};  // Local cache for current month

const DEFAULT_VALUES = [
  { name: '건강', question: '나와 가족은 건강한가?', icon: '🏥' },
  { name: '가족', question: '웃으며 함께 시간을 보냈는가?', icon: '👨‍👩‍👧‍👦' },
  { name: '자유', question: '하고 싶은 걸 할 시간이 있었는가?', icon: '📚' },
];

const DONE_MESSAGES = {
  3: '오늘은 감사한 하루 😊',
  2: '오늘도 괜찮은 하루 🤗',
  1: '오늘도 수고했어 💙',
  0: '오늘도 수고했어 💙',
};

const $ = (id) => document.getElementById(id);
const $$ = (sel) => document.querySelectorAll(sel);

const el = {
  pageLogin: $('pageLogin'), pageCalendar: $('pageCalendar'), pageSettings: $('pageSettings'),
  bottomNav: $('bottomNav'), loadingOverlay: $('loadingOverlay'),
  googleLoginBtn: $('googleLoginBtn'),
  heroSection: $('heroSection'),
  heroBaby: $('heroBaby'), todayDate: $('todayDate'),
  checkSection: $('checkSection'), doneSection: $('doneSection'),
  calendarSection: $('calendarSection'), coreValuesBar: $('coreValuesBar'),
  doneMessage: $('doneMessage'), recheckBtn: $('recheckBtn'),
  submitBtn: $('submitBtn'), gratitudeInput: $('gratitudeInput'),
  calendarGrid: $('calendarGrid'), currentMonth: $('currentMonth'),
  prevMonth: $('prevMonth'), nextMonth: $('nextMonth'),
  dayOverlay: $('dayOverlay'), dayCloseBtn: $('dayCloseBtn'),
  dayEmoji: $('dayEmoji'), dayDate: $('dayDate'), dayBadge: $('dayBadge'),
  dayChecks: $('dayChecks'), dayNote: $('dayNote'), dayNoteText: $('dayNoteText'),
  valName1: $('valName1'), valQuestion1: $('valQuestion1'),
  valName2: $('valName2'), valQuestion2: $('valQuestion2'),
  valName3: $('valName3'), valQuestion3: $('valQuestion3'),
  saveValuesBtn: $('saveValuesBtn'),
  resetBtn: $('resetDataBtn'), logoutBtn: $('logoutBtn'),
  userDisplayName: $('userDisplayName'), userEmail: $('userEmail'),
  toast: $('toast'), toastText: $('toastText'), toastIcon: $('toastIcon'),
};

// ── Utilities ──
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function dateKor(dateStr) {
  const d = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
  const w = ['일','월','화','수','목','금','토'];
  return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 (${w[d.getDay()]})`;
}

function monthKor(d) { return `${d.getFullYear()}년 ${d.getMonth()+1}월`; }

let tt;
function toast(msg, ico='✅') {
  el.toastText.textContent = msg;
  el.toastIcon.textContent = ico;
  el.toast.classList.add('show');
  clearTimeout(tt);
  tt = setTimeout(() => el.toast.classList.remove('show'), 2200);
}

function hideLoading() {
  el.loadingOverlay.classList.add('fade-out');
  setTimeout(() => el.loadingOverlay.style.display = 'none', 300);
}

// ── Firestore helpers ──
function logsCol() { return collection(db, 'users', currentUser.uid, 'logs'); }
function logDoc(dateKey) { return doc(db, 'users', currentUser.uid, 'logs', dateKey); }
function valuesDoc() { return doc(db, 'users', currentUser.uid, 'settings', 'values'); }

async function saveLog(dateKey, data) {
  await setDoc(logDoc(dateKey), data);
  logsCache[dateKey] = data;
}

async function loadMonthLogs(year, month) {
  const prefix = `${year}-${String(month+1).padStart(2,'0')}`;
  try {
    const snap = await getDocs(logsCol());
    logsCache = {};
    snap.forEach(d => {
      logsCache[d.id] = d.data();
    });
  } catch (e) {
    console.warn('Firestore read failed, using cache:', e);
  }
}

async function loadValues() {
  try {
    const snap = await getDoc(valuesDoc());
    if (snap.exists()) {
      const data = snap.data();
      if (data.values && data.values.length === 3) return data.values;
    }
  } catch (e) { console.warn('Values load failed:', e); }
  return DEFAULT_VALUES.map(d => ({ ...d }));
}

async function saveValues(vals) {
  await setDoc(valuesDoc(), { values: vals });
}

// ── Auth ──
async function handleGoogleLogin() {
  try {
    el.googleLoginBtn.disabled = true;
    el.googleLoginBtn.querySelector('span').textContent = '로그인 중...';
    await signInWithPopup(auth, provider);
  } catch (e) {
    console.error('Login error:', e);
    toast('로그인에 실패했습니다', '❌');
    el.googleLoginBtn.disabled = false;
    el.googleLoginBtn.querySelector('span').textContent = 'Google로 시작하기';
  }
}

async function handleLogout() {
  if (confirm('로그아웃 할까요?')) {
    await signOut(auth);
  }
}

function showLoginPage() {
  [el.pageLogin, el.pageCalendar, el.pageSettings].forEach(p => p.classList.remove('active'));
  el.pageLogin.classList.add('active');
  el.bottomNav.classList.add('hidden');
}

async function showApp(user) {
  currentUser = user;
  el.userDisplayName.textContent = user.displayName || '사용자';
  el.userEmail.textContent = user.email || '';

  [el.pageLogin, el.pageCalendar, el.pageSettings].forEach(p => p.classList.remove('active'));
  el.pageCalendar.classList.add('active');
  el.bottomNav.classList.remove('hidden');
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.page === 'calendar'));

  await loadMonthLogs(calendarDate.getFullYear(), calendarDate.getMonth());
  refreshHome();
}

// ── Navigation ──
async function goPage(p) {
  [el.pageCalendar, el.pageSettings].forEach(pg => pg.classList.remove('active'));
  (p === 'calendar' ? el.pageCalendar : el.pageSettings).classList.add('active');
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.page === p));
  if (p === 'calendar') refreshHome();
  if (p === 'settings') await loadSettingsUI();
}

// ── Home ──
async function refreshHome() {
  el.todayDate.textContent = dateKor();

  const vals = await loadValues();
  for (let i = 0; i < 3; i++) {
    $(`checkIcon${i}`).textContent = vals[i].icon;
    $(`checkQ${i}`).textContent = vals[i].question;
    const pill = $(`coreVal${i}`);
    if (pill) {
      pill.querySelector('.cv-icon').textContent = vals[i].icon;
      pill.querySelector('.cv-name').textContent = vals[i].name;
    }
  }

  const t = logsCache[todayKey()];
  if (t && t.check1 !== undefined) {
    showDoneState(t.score);
  } else {
    showCheckState();
  }

  renderCalendar();
}

function showCheckState() {
  checks = [false, false, false];
  el.heroSection.classList.remove('hidden');
  el.checkSection.classList.remove('hidden');
  el.doneSection.classList.add('hidden');
  el.calendarSection.classList.add('hidden');
  el.coreValuesBar.classList.add('hidden');
  el.gratitudeInput.value = '';
  for (let i = 0; i < 3; i++) $(`checkItem${i}`).classList.remove('checked');
}

function showDoneState(score) {
  el.heroSection.classList.add('hidden');
  el.checkSection.classList.add('hidden');
  el.doneSection.classList.remove('hidden');
  el.calendarSection.classList.remove('hidden');
  el.coreValuesBar.classList.remove('hidden');
  el.doneMessage.textContent = DONE_MESSAGES[score] || DONE_MESSAGES[0];
}

function toggleCheck(index) {
  checks[index] = !checks[index];
  $(`checkItem${index}`).classList.toggle('checked', checks[index]);
}

async function submitCheck() {
  el.submitBtn.disabled = true;
  el.submitBtn.textContent = '저장 중...';

  const score = checks.filter(v => v).length;
  const note = el.gratitudeInput.value.trim();

  try {
    await saveLog(todayKey(), {
      date: todayKey(),
      check1: checks[0], check2: checks[1], check3: checks[2],
      score, note,
    });

    el.heroBaby.classList.add('happy');
    setTimeout(() => el.heroBaby.classList.remove('happy'), 500);

    showDoneState(score);
    renderCalendar();
    toast('오늘의 기록이 저장되었습니다 ✨');
  } catch (e) {
    console.error('Save error:', e);
    toast('저장에 실패했습니다. 다시 시도해주세요.', '❌');
  }

  el.submitBtn.disabled = false;
  el.submitBtn.textContent = '기록 완료 ✨';
}

// ── Calendar ──
function renderCalendar() {
  const y = calendarDate.getFullYear();
  const m = calendarDate.getMonth();
  el.currentMonth.textContent = monthKor(calendarDate);

  const firstDay = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const today = new Date();
  const tk = todayKey();

  let html = '';
  for (let i = 0; i < firstDay; i++) html += '<div class="cal-day empty"></div>';

  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const cell = new Date(y, m, d);
    const isFuture = cell > today && key !== tk;
    const isToday = key === tk;
    const log = logsCache[key];

    let cls = 'cal-day';
    let emoji = '';

    if (isToday) cls += ' today';
    if (isFuture) cls += ' future';

    if (log && !isFuture) {
      cls += ' has-log';
      if (log.score === 3) { cls += ' grateful'; emoji = '😊'; }
      else { emoji = '🤗'; }
    }

    html += `<div class="${cls}" data-date="${key}"><span class="day-num">${d}</span>${emoji ? `<span class="day-emoji">${emoji}</span>` : ''}</div>`;
  }

  el.calendarGrid.innerHTML = html;
  el.calendarGrid.querySelectorAll('.has-log').forEach(cell => {
    cell.addEventListener('click', () => openDayDetail(cell.dataset.date));
  });

  let count = 0;
  const prefix = `${y}-${String(m+1).padStart(2,'0')}`;
  Object.keys(logsCache).forEach(k => { if (k.startsWith(prefix) && logsCache[k].score === 3) count++; });
  el.gratefulDays.textContent = count;
}

async function openDayDetail(dateKey) {
  const log = logsCache[dateKey];
  if (!log) return;

  const vals = await loadValues();
  const isGrateful = log.score === 3;

  el.dayEmoji.textContent = isGrateful ? '😊' : '🤗';
  el.dayDate.textContent = dateKor(dateKey);
  el.dayBadge.textContent = isGrateful ? '감사한 하루' : '괜찮은 하루';

  const chks = [log.check1, log.check2, log.check3];
  el.dayChecks.innerHTML = vals.map((v, i) =>
    `<div class="day-check ${chks[i] ? 'yes' : ''}">
      <span class="day-check-icon">${chks[i] ? '😊' : '➖'}</span>
      <span class="day-check-label">${v.name}</span>
    </div>`
  ).join('');

  if (log.note) {
    el.dayNote.classList.remove('hidden');
    el.dayNoteText.textContent = log.note;
  } else {
    el.dayNote.classList.add('hidden');
  }

  el.dayOverlay.classList.remove('hidden');
}

function closeDayDetail() { el.dayOverlay.classList.add('hidden'); }

// ── Settings ──
async function loadSettingsUI() {
  const vals = await loadValues();
  el.valName1.value = vals[0].name;
  el.valQuestion1.value = vals[0].question;
  el.valName2.value = vals[1].name;
  el.valQuestion2.value = vals[1].question;
  el.valName3.value = vals[2].name;
  el.valQuestion3.value = vals[2].question;
}

async function handleSaveValues() {
  const vals = [
    { name: el.valName1.value.trim() || DEFAULT_VALUES[0].name, question: el.valQuestion1.value.trim() || DEFAULT_VALUES[0].question, icon: DEFAULT_VALUES[0].icon },
    { name: el.valName2.value.trim() || DEFAULT_VALUES[1].name, question: el.valQuestion2.value.trim() || DEFAULT_VALUES[1].question, icon: DEFAULT_VALUES[1].icon },
    { name: el.valName3.value.trim() || DEFAULT_VALUES[2].name, question: el.valQuestion3.value.trim() || DEFAULT_VALUES[2].question, icon: DEFAULT_VALUES[2].icon },
  ];
  try {
    await saveValues(vals);
    toast('핵심 가치가 저장되었습니다 💎');
  } catch (e) {
    toast('저장 실패. 다시 시도해주세요.', '❌');
  }
}

async function resetData() {
  if (confirm('정말 모든 데이터를 초기화할까요?')) {
    try {
      const snap = await getDocs(logsCol());
      const batch = writeBatch(db);
      snap.forEach(d => batch.delete(d.ref));
      await batch.commit();
      logsCache = {};
      refreshHome();
      toast('초기화되었습니다', '🗑️');
    } catch (e) {
      toast('초기화 실패', '❌');
    }
  }
}

// ── Events ──
function bind() {
  el.googleLoginBtn.addEventListener('click', handleGoogleLogin);
  el.logoutBtn.addEventListener('click', handleLogout);

  $$('.nav-btn').forEach(b => b.addEventListener('click', () => goPage(b.dataset.page)));
  el.heroBaby.addEventListener('click', () => {
    el.heroBaby.classList.add('happy');
    setTimeout(() => el.heroBaby.classList.remove('happy'), 500);
  });

  for (let i = 0; i < 3; i++) {
    $(`checkItem${i}`).addEventListener('click', () => toggleCheck(i));
  }

  el.submitBtn.addEventListener('click', submitCheck);
  el.recheckBtn.addEventListener('click', async () => {
    try {
      await deleteDoc(logDoc(todayKey()));
      delete logsCache[todayKey()];
      showCheckState();
      renderCalendar();
    } catch (e) { toast('오류 발생', '❌'); }
  });

  el.dayCloseBtn.addEventListener('click', closeDayDetail);
  el.dayOverlay.addEventListener('click', (e) => { if (e.target === el.dayOverlay) closeDayDetail(); });

  el.prevMonth.addEventListener('click', async () => {
    calendarDate.setMonth(calendarDate.getMonth() - 1);
    await loadMonthLogs(calendarDate.getFullYear(), calendarDate.getMonth());
    renderCalendar();
  });
  el.nextMonth.addEventListener('click', async () => {
    calendarDate.setMonth(calendarDate.getMonth() + 1);
    await loadMonthLogs(calendarDate.getFullYear(), calendarDate.getMonth());
    renderCalendar();
  });

  el.saveValuesBtn.addEventListener('click', handleSaveValues);
  el.resetBtn.addEventListener('click', resetData);
}

// ── Auth State Observer ──
onAuthStateChanged(auth, async (user) => {
  if (user) {
    await showApp(user);
  } else {
    showLoginPage();
  }
  hideLoading();
});

bind();
