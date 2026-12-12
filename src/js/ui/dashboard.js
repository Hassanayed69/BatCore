import {
  currentStreak,
  getDay,
  getPrayerSettings,
  getSession,
  getState,
  getTarget,
  getWater,
  latestWeight,
  savePrayerSettings,
  setWater,
  totalsFor,
  weightChange
} from '../core/store.js';
import { ACTIVITIES, GOALS, fmt } from '../core/calc.js';
import {
  dayName,
  lastDays,
  relativeDay,
  shortDate,
  todayKey
} from '../core/dates.js';
import { getPlan, dayForDate } from '../services/plans.js';
import { sessionStats } from '../core/workout.js';
import {
  CITY_PRESETS,
  approximateRamadanDays,
  currentMinutes,
  daysUntil,
  detectLocation,
  fastingInfo,
  formatCountdown,
  formatGregorianDate,
  getCachedPrayerDay,
  getCachedRamadanStart,
  getPrayerDay,
  getRamadanStart,
  hijriLabel,
  methodLabel,
  minutesUntil,
  nextPrayer,
  nextRamadanYear,
  prayerRows,
  ramadanActive
} from '../services/prayer.js';
import { barChart, sparkline } from './charts.js';
import { esc, icon, pct, progress, ringStyle, toast } from './dom.js';

const $ = (selector, root = document) => root.querySelector(selector);

function macroRow(label, value, target, tone) {
  return `<div class="macro-row">
    <div class="macro-row-head"><span>${label}</span><strong>${Math.round(value)} <small>/ ${target} جم</small></strong></div>
    ${progress(value, target, `progress-${tone}`, label)}
  </div>`;
}

function calorieCard(target, totals, profile) {
  const left = Math.round(target.kcal - totals.kcal);
  const over = left < 0;
  const usedPct = Math.min(100, Math.round(pct(totals.kcal, target.kcal)));
  return `<article class="card calorie-card">
    <header class="card-head">
      <div><p class="eyebrow">ملخص النهارده</p><h2>سعراتك</h2></div>
      <span class="badge badge-accent">${icon('target')} ${esc(GOALS[profile.goal]?.label || 'ثبات')}</span>
    </header>
    <div class="calorie-main">
      <div class="calorie-ring${over ? ' is-over' : ''}">
        <svg viewBox="0 0 150 150" aria-hidden="true">
          <circle class="ring-track" cx="75" cy="75" r="62"/>
          <circle class="ring-value" cx="75" cy="75" r="62" style="${ringStyle(totals.kcal, target.kcal, 62)}"/>
        </svg>
        <div class="ring-center">
          <span>${over ? 'زيادة' : 'باقي'}</span>
          <strong>${fmt(Math.abs(left))}</strong>
          <small>سعرة</small>
        </div>
      </div>
      <div class="calorie-numbers">
        <div><span>اتاكل</span><strong>${fmt(totals.kcal)}</strong><small>سعرة</small></div>
        <div><span>هدفك</span><strong>${fmt(target.kcal)}</strong><small>سعرة</small></div>
        <div><span>الإنجاز</span><strong>${usedPct}%</strong><small>من الهدف</small></div>
      </div>
    </div>
    <div class="macro-list">
      ${macroRow('بروتين', totals.p, target.protein, 'protein')}
      ${macroRow('كارب', totals.c, target.carbs, 'carb')}
      ${macroRow('دهون', totals.f, target.fat, 'fat')}
    </div>
    <div class="calorie-foot">
      <span>${icon('info')} محسوب على نشاط ${esc(ACTIVITIES[profile.activity]?.label || 'متوسط')}</span>
      <button type="button" class="link-btn" data-nav="profile">عدّل هدفك</button>
    </div>
  </article>`;
}

function workoutCard() {
  const state = getState();
  const plan = getPlan(state.planState.activePlan);
  const today = todayKey();
  if (!plan) {
    return `<article class="card workout-card">
      <header class="card-head"><div><p class="eyebrow">التمرين</p><h2>مفيش خطة لسه</h2></div></header>
      <p class="muted">اختار جدول تمرين من صفحة التمرين وابدأ.</p>
      <button class="btn btn-soft btn-block" type="button" data-nav="train">${icon('dumbbell')} اختار جدول</button>
    </article>`;
  }
  const { day } = dayForDate(plan, today);
  const session = getSession(today);
  const stats = sessionStats(session, day);
  const completed = session?.completed;
  const isRest = !day;

  if (isRest) {
    return `<article class="card workout-card is-rest">
      <header class="card-head">
        <div><p class="eyebrow">تمرين النهارده</p><h2>يوم راحة</h2></div>
        <span class="badge badge-muted">${icon('moon')} استشفاء</span>
      </header>
      <div class="rest-visual">${icon('dumbbell')}</div>
      <p class="muted">الجسم بيبني العضل وإنت مرتاح. مشي خفيف 20 دقيقة وتمدّد كفاية.</p>
      <button class="btn btn-ghost btn-block" type="button" data-nav="train">${icon('calendar')} شوف الأسبوع</button>
    </article>`;
  }

  const preview = (day.ex || []).slice(0, 3).map((exercise) => {
    if (exercise.en) {
      return `<span class="mini-tag"><strong>${esc(exercise.en)}</strong><small>${esc(exercise.name)}</small></span>`;
    }
    return `<span class="mini-tag is-ar-only"><strong>${esc(exercise.name)}</strong></span>`;
  }).join('');
  return `<article class="card workout-card${completed ? ' is-done' : ''}">
    <header class="card-head">
      <div><p class="eyebrow">تمرين النهارده · ${esc(plan.name.split('—')[0].trim())}</p><h2>${esc(day.label)}</h2></div>
      <span class="badge ${completed ? 'badge-success' : 'badge-muted'}">${completed ? `${icon('check')} خلصت` : esc(plan.level)}</span>
    </header>
    <p class="workout-focus">${esc(day.focus || '')}</p>
    <div class="workout-meta">
      <span>${icon('dumbbell')} ${stats.exerciseCount} تمرين</span>
      <span>${icon('clock')} ${plan.duration} دقيقة</span>
      <span>${icon('target')} ${stats.totalSets} مجموعة</span>
    </div>
    <div class="mini-tags">${preview}</div>
    <div class="workout-progress">
      <div class="workout-progress-head"><span>${completed ? 'تمرين مكتمل' : `${stats.doneSets} من ${stats.totalSets} مجموعة`}</span><strong>${stats.percent}%</strong></div>
      ${progress(stats.percent, 100, completed ? 'progress-success' : '', 'إنجاز التمرين')}
    </div>
    <button class="btn ${completed ? 'btn-soft' : 'btn-primary'} btn-block" type="button" data-nav="train">
      ${completed ? icon('chart') + ' شوف تفاصيل التمرين' : icon('play') + (stats.doneSets ? ' كمّل التمرين' : ' ابدأ التمرين')}
    </button>
  </article>`;
}

function waterCard(target) {
  const water = getWater(todayKey());
  const goal = target.water;
  const cups = Math.max(8, Math.round(goal / 250));
  const filled = Math.min(cups, Math.round(water / 250));
  return `<article class="card water-card">
    <header class="card-head">
      <div><p class="eyebrow">المية</p><h2>${(water / 1000).toFixed(1)} <small>/ ${(goal / 1000).toFixed(1)} لتر</small></h2></div>
      <span class="water-badge">${icon('drop')}</span>
    </header>
    <div class="water-glasses" style="--cups:${cups}">
      ${Array.from({ length: cups }, (_, index) => `<button type="button" class="water-glass${index < filled ? ' is-filled' : ''}" data-water-set="${(index + 1) * 250}" aria-label="اضبط المية على ${(index + 1) * 250} مل"></button>`).join('')}
    </div>
    <div class="water-foot">
      <span>${filled} من ${cups} كوب</span>
      <div class="water-actions">
        <button type="button" class="btn btn-xs btn-soft" data-water-add>${icon('plus')} كوب</button>
        <button type="button" class="link-btn" data-water-reset>تصفير</button>
      </div>
    </div>
  </article>`;
}

function weightCard() {
  const latest = latestWeight();
  const change = weightChange(30);
  const list = [...getState().weights].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  const values = list.map((item) => item.kg);
  const deltaTone = change.delta < 0 ? 'down' : change.delta > 0 ? 'up' : '';
  return `<article class="card weight-card">
    <header class="card-head">
      <div><p class="eyebrow">الوزن</p><h2>${latest.kg} <small>كجم</small></h2></div>
      <button type="button" class="icon-btn icon-btn-sm" data-open-weight aria-label="سجّل الوزن">${icon('plus')}</button>
    </header>
    ${values.length > 1 ? sparkline(values) : `<div class="weight-empty">${icon('scale')} سجّل وزنك للمتابعة</div>`}
    <div class="weight-foot">
      <span class="weight-delta ${deltaTone}">${change.count > 1 ? `${change.delta > 0 ? '+' : ''}${change.delta} كجم` : 'أول قياس'}</span>
      <span>${change.count > 1 ? 'آخر 30 يوم' : 'ابدأ المتابعة'}</span>
    </div>
  </article>`;
}

function mealsCard() {
  const state = getState();
  const day = getDay(todayKey());
  const rows = [
    { id: 'breakfast', label: 'الفطار', icon: 'sun' },
    { id: 'lunch', label: 'الغدا', icon: 'food' },
    { id: 'dinner', label: 'العشا', icon: 'moon' },
    { id: 'snacks', label: 'سناكس', icon: 'star' }
  ].map((meal) => {
    const entries = day.meals[meal.id] || [];
    const kcal = entries.reduce((total, entry) => total + (Number(entry.kcal) || 0), 0);
    const names = entries.map((entry) => entry.name).join('، ');
    return `<button class="meal-row" type="button" data-add-food data-meal="${meal.id}">
      <span class="meal-icon">${icon(meal.icon)}</span>
      <span class="meal-text"><strong>${meal.label}</strong><small>${entries.length ? esc(names) : 'لسه مفيش حاجة مسجلة'}</small></span>
      <span class="meal-kcal">${kcal ? `${fmt(kcal)} <small>سعرة</small>` : '<small>أضف</small>'}</span>
      <span class="meal-plus">${icon('plus')}</span>
    </button>`;
  }).join('');
  const totals = totalsFor(todayKey());
  return `<article class="card meals-card">
    <header class="card-head">
      <div><p class="eyebrow">${esc(relativeDay(todayKey()))}</p><h2>وجبات النهارده <small>${fmt(totals.kcal)} سعرة</small></h2></div>
      <button class="btn btn-soft btn-sm" type="button" data-add-food>${icon('plus')} أضف</button>
    </header>
    <div class="meal-list">${rows}</div>
  </article>`;
}

function weekChartCard(target) {
  const days = lastDays(7);
  const data = days.map((date) => {
    const totals = totalsFor(date);
    return {
      label: shortDate(date),
      short: dayName(date, true),
      value: totals.kcal,
      active: date === todayKey()
    };
  });
  const logged = data.filter((item) => item.value > 0);
  const average = logged.length ? Math.round(logged.reduce((sum, item) => sum + item.value, 0) / logged.length) : 0;
  const onTarget = logged.filter((item) => Math.abs(item.value - target.kcal) <= target.kcal * 0.1).length;
  return `<article class="card chart-card">
    <header class="card-head">
      <div><p class="eyebrow">آخر 7 أيام</p><h2>إيقاع السعرات</h2></div>
      <span class="badge badge-muted">${icon('chart')} ${onTarget} يوم على الهدف</span>
    </header>
    ${barChart({ data, target: target.kcal, unit: 'سعرة' })}
    <div class="chart-foot">
      <div><span>متوسط اليوم</span><strong>${average ? fmt(average) : '—'}</strong><small>سعرة</small></div>
      <div><span>أيام مسجلة</span><strong>${logged.length}</strong><small>من 7</small></div>
      <div><span>سلسلة المتابعة</span><strong>${currentStreak()}</strong><small>يوم</small></div>
    </div>
  </article>`;
}

function tipCard(target) {
  const tips = [
    `وزّع ${target.protein} جم بروتين على 3–4 وجبات عشان تحافظ على عضلاتك وإحساس الشبع.`,
    `اشرب ${(target.water / 1000).toFixed(1)} لتر مية على مدار اليوم — مش مرة واحدة.`,
    'النوم 7–8 ساعات بيحسّن الاستشفاء ونتايج التمرين أكتر من أي مكمل.',
    'قبل التمرين بساعة: كارب سهل الهضم + بروتين خفيف. بعد التمرين: وجبة كاملة.',
    'ثبّت مواعيد الوجبات. الالتزام 80% لمدة طويلة أفضل من كمال أسبوع واحد.',
    'خد يوم راحة كامل كل 7–10 أيام، والمشي الخفيف أفضل من الراحة السلبية.'
  ];
  const index = (new Date().getDate() + getState().weights.length) % tips.length;
  return `<article class="card tip-card">
    <span class="tip-icon">${icon('bulb')}</span>
    <div><p class="eyebrow">نصيحة النهارده</p><p>${esc(tips[index])}</p></div>
    <button type="button" class="link-btn" data-nav="profile">اهدافك ${icon('chevron-left')}</button>
  </article>`;
}

function insightStrip(target, totals, profile) {
  const left = Math.round(target.kcal - totals.kcal);
  const water = getWater(todayKey());
  let text = '';
  if (!totals.kcal && !water) text = 'لسه مفيش حاجة مسجلة النهارده — ابدأ بالفطار وسجّل أول وجبة.';
  else if (left < 0) text = `تعدّيت هدفك بـ ${fmt(Math.abs(left))} سعرة. مش مشكلة — امشي 20 دقيقة وارجع لروتينك.`;
  else if (left < 150) text = `قريب جداً من هدفك، فاضل ${fmt(left)} سعرة بس. اختار عشا خفيف.`;
  else if (water < target.water * 0.4) text = `فاضل ${fmt(left)} سعرة — ولسه محتاج ${((target.water - water) / 1000).toFixed(1)} لتر مية.`;
  else text = `فاضل لك ${fmt(left)} سعرة النهارده. كمّل بنفس الهدوء والالتزام.`;
  const name = profile.name ? `يا ${profile.name}` : 'يا صديقي';
  return `<div class="insight-strip">
    <span class="insight-icon">${icon('flame')}</span>
    <p><strong>${esc(name)}</strong> ${esc(text)}</p>
    <span class="insight-pill">${esc(GOALS[profile.goal]?.label || 'ثبات')}</span>
  </div>`;
}

/* ------------------------------------------------------ prayer + hijri */

let prayerTicker = null;
let prayerToken = 0;

function prayerCard() {
  const settings = getPrayerSettings();
  const label = settings.location
    ? `${icon('pin')} ${esc(settings.location.label || 'موقعك')}`
    : 'محتاج موقع';
  return `<article class="card prayer-card" id="prayer-card">
    <header class="card-head">
      <div><p class="eyebrow">Aladhan API</p><h2>مواقيت الصلاة</h2></div>
      <span class="badge badge-muted" data-prayer-badge>${label}</span>
    </header>
    <div class="prayer-body" data-prayer-body>
      <p class="prayer-loading">${icon('clock')} بنجيب المواقيت…</p>
    </div>
  </article>`;
}

function prayerSetupBody() {
  const cities = CITY_PRESETS.map((city) => `<option value="${esc(city.id)}">${esc(city.name)} — ${esc(city.country)}</option>`).join('');
  return `<div class="prayer-setup">
    <span class="prayer-setup-icon">${icon('pin')}</span>
    <div><strong>حدّد موقعك عشان نجيب المواقيت بدقة</strong><p>موقعك بيتحفظ على جهازك بس، والطلب بيروح لخدمة Aladhan مباشرة.</p></div>
  </div>
  <div class="prayer-setup-actions">
    <button type="button" class="btn btn-primary btn-sm" data-prayer-locate>${icon('target')} استخدم موقعي الحالي</button>
    <div class="prayer-city-form">
      <label class="field"><span>أو اختار مدينة</span><select data-prayer-city>${cities}</select></label>
      <button type="button" class="btn btn-soft btn-sm" data-prayer-city-save>${icon('check')} حفظ</button>
    </div>
  </div>
  <p class="prayer-status" data-prayer-status></p>`;
}

function bindPrayerSetup(body) {
  body.querySelector('[data-prayer-locate]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const status = body.querySelector('[data-prayer-status]');
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `${icon('clock')} بنحدد موقعك…`;
    if (status) {
      status.textContent = 'لو المتصفح طلب إذن الموقع، اسمح بيه.';
      status.dataset.type = '';
    }
    try {
      const location = await detectLocation();
      savePrayerSettings({ location });
      toast('حدّدنا موقعك — بنجيب المواقيت', { type: 'success' });
    } catch (error) {
      button.disabled = false;
      button.innerHTML = original;
      if (status) {
        status.textContent = error.message;
        status.dataset.type = 'error';
      }
    }
  });

  body.querySelector('[data-prayer-city-save]')?.addEventListener('click', () => {
    const city = CITY_PRESETS.find((item) => item.id === body.querySelector('[data-prayer-city]')?.value);
    if (!city) return;
    savePrayerSettings({ location: { lat: city.lat, lng: city.lng, label: city.name, source: 'city' } });
    toast(`بنعرض مواقيت ${city.name}`, { type: 'success' });
  });
}

function prayerLoadingBody(label) {
  return `<p class="prayer-loading">${icon('clock')} بنجيب مواقيت ${esc(label || 'موقعك')}…</p>`;
}

function ramadanBlock(day) {
  const fasting = fastingInfo(day);
  const text = fasting.phase === 'done'
    ? `الإفطار كان الساعة ${fasting.iftar || '—'} — تقبل الله`
    : `${fasting.label} ${formatCountdown(minutesUntil(day, fasting.targetMinutes))}`;
  return `<div class="ramadan-block">
    <div class="ramadan-head">
      <strong>${icon('moon')} وضع رمضان</strong>
      <span class="badge badge-accent">${icon('flame')} صيام</span>
    </div>
    <div class="ramadan-times">
      <div><span>السحور لحد (الإمساك)</span><strong>${esc(fasting.imsak || '—')}</strong><small>الفجر ${esc(day.timings.fajr || '—')}</small></div>
      <div><span>الإفطار (المغرب)</span><strong>${esc(fasting.iftar || '—')}</strong><small>${fasting.phase === 'done' ? 'تقبل الله' : 'أذان المغرب'}</small></div>
    </div>
    <p class="ramadan-countdown">${icon('clock')} <span data-ramadan-text>${text}</span></p>
    <div class="btn-row">
      <button type="button" class="btn btn-soft btn-sm" data-add-food data-meal="breakfast">${icon('sun')} سجّل السحور</button>
      <button type="button" class="btn btn-primary btn-sm" data-add-food data-meal="dinner">${icon('moon')} سجّل الفطار</button>
    </div>
  </div>`;
}

function ramadanEtaMarkup(days, { year, startKey = '', approximate = false } = {}) {
  const headline = days > 0
    ? `فاضل <strong>${days}</strong> يوم على رمضان ${year}`
    : `رمضان ${year} على الأبواب`;
  const hint = approximate || !startKey
    ? 'الموعد تقريبي وبيتأكد من التقويم'
    : `يبدأ ${formatGregorianDate(startKey)} — جهّز خطتك من دلوقتي`;
  return `<span class="ramadan-eta-icon">${icon('moon')}</span>
    <div class="ramadan-eta-main">
      <p>${headline}</p>
      <small>${esc(hint)}</small>
    </div>`;
}

function ramadanEtaBlock(day) {
  if (!nextRamadanYear(day.hijri)) return '';
  return `<div class="ramadan-eta" data-ramadan-eta>
    <span class="ramadan-eta-icon">${icon('moon')}</span>
    <div class="ramadan-eta-main"><p>بنجيب عدّاد رمضان…</p></div>
  </div>`;
}

function hydrateRamadanEta(card, day) {
  const el = card.querySelector('[data-ramadan-eta]');
  if (!el) return;
  const year = nextRamadanYear(day.hijri);
  if (!year) {
    el.remove();
    return;
  }
  const paintExact = (startKey) => {
    if (!startKey || !el.isConnected) return;
    const days = daysUntil(startKey);
    if (days === null) return;
    el.innerHTML = ramadanEtaMarkup(days, { year, startKey });
  };
  const cached = getCachedRamadanStart(year);
  if (cached) {
    paintExact(cached);
    return;
  }
  const approximate = approximateRamadanDays(day.hijri);
  if (approximate !== null) {
    el.innerHTML = ramadanEtaMarkup(approximate, { year, approximate: true });
  }
  getRamadanStart(year).then(paintExact);
}

function prayerLoadedBody(day, settings) {
  const rows = prayerRows(day);
  const next = nextPrayer(day);
  const now = currentMinutes(day);
  const ramadan = ramadanActive(day.hijri, settings.ramadan);
  const nextLabel = next.tomorrow ? 'فجر بكرة' : next.name;
  const countdown = formatCountdown(minutesUntil(day, next.targetMinutes));
  const chips = rows.map((row) => {
    const isNext = !next.tomorrow && row.id === next.id;
    const isPast = row.minutes <= now;
    return `<div class="prayer-chip${isNext ? ' is-next' : ''}${isPast && !isNext ? ' is-past' : ''}">
      <span class="prayer-chip-icon">${icon(row.icon)}</span>
      <strong>${esc(row.name)}</strong>
      <span class="prayer-chip-time">${esc(row.time)}</span>
    </div>`;
  }).join('');

  return `<div class="prayer-hero">
    <span class="prayer-hero-icon">${icon(next.tomorrow ? 'moon' : next.icon)}</span>
    <div class="prayer-hero-main">
      <p class="eyebrow">الصلاة الجاية</p>
      <h3>${esc(nextLabel)} <small>${esc(next.time)}</small></h3>
      <p class="prayer-countdown"><span data-next-countdown>باقي ${esc(countdown)}</span></p>
    </div>
    <div class="prayer-date">
      <span>${esc(hijriLabel(day.hijri) || '—')}</span>
      <small>${esc(settings.location?.label || '')}</small>
    </div>
  </div>
  <div class="prayer-strip">${chips}</div>
  ${ramadan ? ramadanBlock(day) : ramadanEtaBlock(day)}
  <div class="prayer-foot">
    <span>${icon('info')} ${esc(methodLabel(settings.method))}${day.stale ? ' · نسخة محفوظة' : ''}</span>
    <button type="button" class="link-btn" data-nav="profile">الإعدادات</button>
  </div>`;
}

function refreshPrayerCountdown(card, day, settings) {
  const next = nextPrayer(day);
  if (!next) return;
  const key = `${next.id}:${next.tomorrow ? 't' : 'n'}`;
  if (card.dataset.nextKey !== key) {
    renderPrayerLoaded(card, day, settings);
    return;
  }
  const nextEl = card.querySelector('[data-next-countdown]');
  if (nextEl) nextEl.textContent = `باقي ${formatCountdown(minutesUntil(day, next.targetMinutes))}`;
  const ramadanEl = card.querySelector('[data-ramadan-text]');
  if (ramadanEl && ramadanActive(day.hijri, settings.ramadan)) {
    const fasting = fastingInfo(day);
    ramadanEl.textContent = fasting.phase === 'done'
      ? `الإفطار كان الساعة ${fasting.iftar || '—'} — تقبل الله`
      : `${fasting.label} ${formatCountdown(minutesUntil(day, fasting.targetMinutes))}`;
  }
}

function startPrayerTicker(card, day, settings) {
  window.clearInterval(prayerTicker);
  prayerTicker = window.setInterval(() => {
    if (!card.isConnected) {
      window.clearInterval(prayerTicker);
      prayerTicker = null;
      return;
    }
    if (day.dateKey !== todayKey()) {
      renderHome();
      return;
    }
    refreshPrayerCountdown(card, day, settings);
  }, 20000);
}

function renderPrayerLoaded(card, day, settings) {
  const body = card.querySelector('[data-prayer-body]');
  const badge = card.querySelector('[data-prayer-badge]');
  const next = nextPrayer(day);
  if (!body || !next) return;
  card.dataset.nextKey = `${next.id}:${next.tomorrow ? 't' : 'n'}`;
  if (badge) badge.innerHTML = `${icon('calendar')} ${esc(hijriLabel(day.hijri) || 'التاريخ الهجري')}`;
  body.innerHTML = prayerLoadedBody(day, settings);
  hydrateRamadanEta(card, day);
  startPrayerTicker(card, day, settings);
}

async function mountPrayerCard(root) {
  const card = root.querySelector('#prayer-card');
  if (!card) return;
  const token = ++prayerToken;
  window.clearInterval(prayerTicker);
  prayerTicker = null;
  const settings = getPrayerSettings();
  const body = card.querySelector('[data-prayer-body]');
  if (!body) return;

  if (!settings.location) {
    body.innerHTML = prayerSetupBody();
    bindPrayerSetup(body);
    const badge = card.querySelector('[data-prayer-badge]');
    if (badge) badge.textContent = 'محتاج موقع';
    return;
  }

  body.innerHTML = prayerLoadingBody(settings.location.label);
  const cached = getCachedPrayerDay({ location: settings.location, method: settings.method });
  if (cached && token === prayerToken && card.isConnected) {
    renderPrayerLoaded(card, cached, settings);
    return;
  }
  try {
    const day = await getPrayerDay({ location: settings.location, method: settings.method });
    if (token !== prayerToken || !card.isConnected) return;
    renderPrayerLoaded(card, day, settings);
  } catch (error) {
    if (token !== prayerToken || !card.isConnected) return;
    body.innerHTML = `<div class="prayer-error">${icon('info')}<div><strong>تعذر جلب المواقيت</strong><p>${esc(error.message)}</p></div></div>
      <div class="btn-row">
        <button type="button" class="btn btn-soft btn-sm" data-prayer-retry>${icon('undo')} جرّب تاني</button>
        <button type="button" class="btn btn-ghost btn-sm" data-nav="profile">${icon('edit')} الإعدادات</button>
      </div>`;
    body.querySelector('[data-prayer-retry]')?.addEventListener('click', () => mountPrayerCard(root));
  }
}

function bindWater(root) {
  root.querySelectorAll('[data-water-set]').forEach((button) => {
    button.addEventListener('click', () => {
      const current = getWater(todayKey());
      const value = Number(button.dataset.waterSet);
      setWater(todayKey(), current === value ? value - 250 : value);
    });
  });
  root.querySelector('[data-water-add]')?.addEventListener('click', () => {
    setWater(todayKey(), getWater(todayKey()) + 250);
  });
  root.querySelector('[data-water-reset]')?.addEventListener('click', () => {
    setWater(todayKey(), 0);
  });
}

export function renderHome() {
  const root = document.getElementById('view-home');
  if (!root) return;
  const state = getState();
  const target = getTarget();
  const totals = totalsFor(todayKey());

  root.innerHTML = `<div class="dashboard">
    ${insightStrip(target, totals, state.profile)}
    <div class="dash-grid">
      ${calorieCard(target, totals, state.profile)}
      <div class="dash-side">
        ${workoutCard()}
        <div class="dash-mini">
          ${waterCard(target)}
          ${weightCard()}
        </div>
      </div>
    </div>
    <div class="dash-lower">
      ${mealsCard()}
      ${weekChartCard(target)}
    </div>
    ${prayerCard()}
    ${tipCard(target)}
    <p class="fine-print dashboard-note">${icon('info')} الأرقام تقديرية مبنية على بياناتك ومعادلة Mifflin-St Jeor. استشر مختص قبل أي تغيير كبير.</p>
  </div>`;

  bindWater(root);
  mountPrayerCard(root);
}
