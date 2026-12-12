import { todayKey } from '../core/dates.js';

/**
 * مواقيت الصلاة والتاريخ الهجري عبر Aladhan API.
 * الطلبات مباشرة من المتصفح (GET بسيط بدون CORS preflight)،
 * والموقع والإعدادات بيتحفظوا محلياً في بيانات التطبيق.
 */

const API_ROOT = 'https://api.aladhan.com/v1/timings';
const CACHE_KEY = 'batcore.prayer.cache.v1';
const CACHE_MAX_AGE = 3 * 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT = 15000;
const DAY_MINUTES = 24 * 60;

export const PRAYER_METHODS = [
  { id: 5, name: 'الهيئة المصرية العامة للمساحة' },
  { id: 4, name: 'أم القرى — مكة المكرمة' },
  { id: 3, name: 'رابطة العالم الإسلامي' },
  { id: 2, name: 'ISNA — أمريكا الشمالية' },
  { id: 1, name: 'جامعة العلوم الإسلامية — كراتشي' },
  { id: 8, name: 'منطقة الخليج' },
  { id: 9, name: 'الكويت' },
  { id: 10, name: 'قطر' },
  { id: 16, name: 'دبي' },
  { id: 23, name: 'الأردن' },
  { id: 21, name: 'المغرب' },
  { id: 18, name: 'تونس' },
  { id: 19, name: 'الجزائر' },
  { id: 13, name: 'تركيا — ديانت' }
];

export const CITY_PRESETS = [
  { id: 'cairo', name: 'القاهرة', country: 'مصر', lat: 30.0444, lng: 31.2357 },
  { id: 'alexandria', name: 'الإسكندرية', country: 'مصر', lat: 31.2001, lng: 29.9187 },
  { id: 'giza', name: 'الجيزة', country: 'مصر', lat: 30.0131, lng: 31.2089 },
  { id: 'mansoura', name: 'المنصورة', country: 'مصر', lat: 31.0409, lng: 31.3785 },
  { id: 'tanta', name: 'طنطا', country: 'مصر', lat: 30.7865, lng: 31.0004 },
  { id: 'asyut', name: 'أسيوط', country: 'مصر', lat: 27.1809, lng: 31.1837 },
  { id: 'luxor', name: 'الأقصر', country: 'مصر', lat: 25.6872, lng: 32.6396 },
  { id: 'aswan', name: 'أسوان', country: 'مصر', lat: 24.0889, lng: 32.8998 },
  { id: 'port-said', name: 'بورسعيد', country: 'مصر', lat: 31.2653, lng: 32.3019 },
  { id: 'suez', name: 'السويس', country: 'مصر', lat: 29.9668, lng: 32.5498 },
  { id: 'hurghada', name: 'الغردقة', country: 'مصر', lat: 27.2579, lng: 33.8116 },
  { id: 'sharm', name: 'شرم الشيخ', country: 'مصر', lat: 27.9158, lng: 34.3299 },
  { id: 'makkah', name: 'مكة المكرمة', country: 'السعودية', lat: 21.3891, lng: 39.8579 },
  { id: 'madinah', name: 'المدينة المنورة', country: 'السعودية', lat: 24.5247, lng: 39.5692 },
  { id: 'riyadh', name: 'الرياض', country: 'السعودية', lat: 24.7136, lng: 46.6753 },
  { id: 'jeddah', name: 'جدة', country: 'السعودية', lat: 21.4858, lng: 39.1925 },
  { id: 'dubai', name: 'دبي', country: 'الإمارات', lat: 25.2048, lng: 55.2708 },
  { id: 'doha', name: 'الدوحة', country: 'قطر', lat: 25.2854, lng: 51.531 },
  { id: 'kuwait', name: 'مدينة الكويت', country: 'الكويت', lat: 29.3759, lng: 47.9774 },
  { id: 'amman', name: 'عمّان', country: 'الأردن', lat: 31.9454, lng: 35.9284 },
  { id: 'beirut', name: 'بيروت', country: 'لبنان', lat: 33.8938, lng: 35.5018 },
  { id: 'baghdad', name: 'بغداد', country: 'العراق', lat: 33.3152, lng: 44.3661 },
  { id: 'khartoum', name: 'الخرطوم', country: 'السودان', lat: 15.5007, lng: 32.5599 },
  { id: 'casablanca', name: 'الدار البيضاء', country: 'المغرب', lat: 33.5731, lng: -7.5898 },
  { id: 'tunis', name: 'تونس', country: 'تونس', lat: 36.8065, lng: 10.1815 },
  { id: 'algiers', name: 'الجزائر', country: 'الجزائر', lat: 36.7538, lng: 3.0588 },
  { id: 'istanbul', name: 'إسطنبول', country: 'تركيا', lat: 41.0082, lng: 28.9784 }
];

const TIMING_ROWS = [
  { id: 'fajr', key: 'fajr', name: 'الفجر', icon: 'moon', prayer: true },
  { id: 'sunrise', key: 'sunrise', name: 'الشروق', icon: 'sun', prayer: false },
  { id: 'dhuhr', key: 'dhuhr', name: 'الظهر', icon: 'sun', prayer: true },
  { id: 'asr', key: 'asr', name: 'العصر', icon: 'sun', prayer: true },
  { id: 'maghrib', key: 'maghrib', name: 'المغرب', icon: 'moon', prayer: true },
  { id: 'isha', key: 'isha', name: 'العشاء', icon: 'moon', prayer: true }
];

/* --------------------------------------------------------------- helpers */

function cleanTime(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  return `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
}

function timeMinutes(value) {
  const [hours, minutes] = String(value || '').split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

function stripDiacritics(value) {
  return String(value || '').replace(/[\u064B-\u0652]/g, '').trim();
}

/** دقائق اليوم الحالية في توقيت المدينة (مش توقيت الجهاز). */
function nowMinutes(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date());
    const read = (type) => Number(parts.find((part) => part.type === type)?.value || 0);
    return (read('hour') % 24) * 60 + read('minute') + read('second') / 60;
  } catch {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  }
}

function apiDate(dateKey) {
  const [year, month, day] = String(dateKey).split('-');
  return `${day}-${month}-${year}`;
}

function validLocation(location) {
  const lat = Number(location?.lat);
  const lng = Number(location?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

/* ----------------------------------------------------------------- cache */

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && parsed.entries) return parsed;
  } catch {
    /* تجاهل */
  }
  return { v: 1, entries: {} };
}

function writeCache(cache) {
  try {
    const now = Date.now();
    Object.entries(cache.entries).forEach(([key, entry]) => {
      if (!entry || !entry.savedAt || now - entry.savedAt > CACHE_MAX_AGE) delete cache.entries[key];
    });
    const keys = Object.keys(cache.entries);
    if (keys.length > 30) {
      keys
        .sort((a, b) => cache.entries[a].savedAt - cache.entries[b].savedAt)
        .slice(0, keys.length - 30)
        .forEach((key) => delete cache.entries[key]);
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* التخزين ممتلئ أو ممنوع */
  }
}

/* --------------------------------------------------------------- request */

function normalizeDay(dateKey, data) {
  const timings = data?.timings || {};
  const hijri = data?.date?.hijri || {};
  return {
    dateKey,
    timezone: data?.meta?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
    timings: {
      fajr: cleanTime(timings.Fajr),
      sunrise: cleanTime(timings.Sunrise),
      dhuhr: cleanTime(timings.Dhuhr),
      asr: cleanTime(timings.Asr),
      maghrib: cleanTime(timings.Maghrib),
      isha: cleanTime(timings.Isha),
      imsak: cleanTime(timings.Imsak),
      midnight: cleanTime(timings.Midnight)
    },
    hijri: {
      day: Number(hijri.day) || null,
      monthNumber: Number(hijri.month?.number) || null,
      monthAr: stripDiacritics(hijri.month?.ar || hijri.month?.en || ''),
      monthEn: hijri.month?.en || '',
      year: hijri.year || '',
      weekdayAr: stripDiacritics(hijri.weekday?.ar || '')
    }
  };
}

async function requestDay(dateKey, location, method) {
  const { lat, lng } = location;
  const url = `${API_ROOT}/${apiDate(dateKey)}?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&method=${encodeURIComponent(method)}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
      const error = new Error('الخدمة رجّعت خطأ. جرّب تاني بعد شوية.');
      error.code = `http-${response.status}`;
      throw error;
    }
    const payload = await response.json();
    if (!payload?.data?.timings) {
      const error = new Error('رد غير متوقع من خدمة المواقيت. جرّب تاني.');
      error.code = 'bad-response';
      throw error;
    }
    return normalizeDay(dateKey, payload.data);
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeout = new Error('خدمة المواقيت اتأخرت في الرد. جرّب تاني.');
      timeout.code = 'timeout';
      throw timeout;
    }
    if (error?.code) throw error;
    const network = new Error('مش قادر أوصل لخدمة المواقيت. اتأكد من النت وجرّب تاني.');
    network.code = 'network';
    throw network;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * بترجع مواقيت يوم كامل من الكاش لو موجود، وإلا بتجيبها من Aladhan.
 * لو النت قطع والكاش موجود بترجع آخر نسخة مع stale=true.
 */
export function getCachedPrayerDay({ location, method = 5, date = todayKey() } = {}) {
  const coords = validLocation(location);
  if (!coords) return null;
  const cacheKey = `${date}|${coords.lat.toFixed(4)}|${coords.lng.toFixed(4)}|${Number(method) || 5}`;
  return readCache().entries[cacheKey]?.day || null;
}

export async function getPrayerDay({ location, method = 5, date = todayKey() } = {}) {
  const coords = validLocation(location);
  if (!coords) {
    const error = new Error('محتاج تحدد موقعك الأول.');
    error.code = 'no-location';
    throw error;
  }
  const cacheKey = `${date}|${coords.lat.toFixed(4)}|${coords.lng.toFixed(4)}|${Number(method) || 5}`;
  const cache = readCache();
  const cached = cache.entries[cacheKey];

  // مواقيت اليوم نفسه مبتتغيرش — الكاش بيمنع أي طلبات متكررة.
  if (cached?.day) return cached.day;

  try {
    const day = await requestDay(date, coords, Number(method) || 5);
    cache.entries[cacheKey] = { savedAt: Date.now(), day };
    writeCache(cache);
    return day;
  } catch (error) {
    if (cached?.day) return { ...cached.day, stale: true };
    throw error;
  }
}

/* ------------------------------------------------------------- location */

export function cityById(id) {
  return CITY_PRESETS.find((city) => city.id === id) || null;
}

export function detectLocation({ timeout = 12000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('المتصفح ده مش بيدعم تحديد الموقع. اختار مدينتك يدوي.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: Number(position.coords.latitude.toFixed(4)),
          lng: Number(position.coords.longitude.toFixed(4)),
          label: 'موقعي الحالي',
          source: 'gps'
        });
      },
      (error) => {
        const messages = {
          1: 'رفضت إذن الموقع. اسمح بالموقع من إعدادات المتصفح وجرّب تاني، أو اختار مدينتك.',
          2: 'مش قادر أحدد موقعك دلوقتي. جرّب تاني أو اختار مدينتك.',
          3: 'تحديد الموقع خد وقت طويل. جرّب تاني أو اختار مدينتك.'
        };
        const failure = new Error(messages[error?.code] || 'تعذر تحديد الموقع. اختار مدينتك يدوي.');
        failure.code = 'geo';
        reject(failure);
      },
      { enableHighAccuracy: false, timeout, maximumAge: 10 * 60 * 1000 }
    );
  });
}

/* ---------------------------------------------------------------- timing */

export function prayerRows(day) {
  const timings = day?.timings || {};
  return TIMING_ROWS.map((row) => {
    const time = timings[row.key] || '';
    return { ...row, time, minutes: timeMinutes(time) };
  }).filter((row) => row.minutes !== null && row.time);
}

/**
 * الصلاة الجاية (بدون الشروق). لو كل صلوات اليوم خلصت بترجع فجر بكرة
 * بنفس توقيت النهارده.
 */
export function nextPrayer(day, now = new Date()) {
  const rows = prayerRows(day).filter((row) => row.prayer);
  if (!rows.length) return null;
  const minutes = now instanceof Date ? nowMinutes(day?.timezone) : Number(now);
  const upcoming = rows.find((row) => row.minutes > minutes + 0.01);
  if (upcoming) return { ...upcoming, targetMinutes: upcoming.minutes, tomorrow: false };
  const fajr = rows[0];
  return { ...fajr, targetMinutes: fajr.minutes + DAY_MINUTES, tomorrow: true };
}

/** milliseconds متبقية لوقت معين (دقائق من بداية اليوم في توقيت المدينة). */
export function minutesUntil(day, targetMinutes) {
  if (targetMinutes === null || targetMinutes === undefined) return 0;
  return Math.max(0, Math.round((Number(targetMinutes) - nowMinutes(day?.timezone)) * 60000));
}

/** دقائق اليوم الحالية في توقيت المدينة (للمقارنة مع المواقيت). */
export function currentMinutes(day) {
  return nowMinutes(day?.timezone);
}

export function formatCountdown(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 60000));
  if (!total) return 'أقل من دقيقة';
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours && minutes) return `${hours} ساعة و${minutes} دقيقة`;
  if (hours) return `${hours} ساعة`;
  return `${minutes} دقيقة`;
}

export function hijriLabel(hijri) {
  if (!hijri?.day) return '';
  const weekday = hijri.weekdayAr ? `${hijri.weekdayAr} ` : '';
  return `${weekday}${hijri.day} ${hijri.monthAr || ''} ${hijri.year || ''}`.replace(/\s+/g, ' ').trim();
}

export function ramadanActive(hijri, mode = 'auto') {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return Number(hijri?.monthNumber) === 9;
}

/* ----------------------------------------------------- ramadan countdown */

const RAMADAN_CACHE_KEY = 'batcore.ramadan.targets.v1';
const HIJRI_TO_GREGORIAN = 'https://api.aladhan.com/v1/hToG';

/** السنة الهجرية اللي جاي فيها رمضان (null لو إحنا في رمضان بالفعل). */
export function nextRamadanYear(hijri) {
  const month = Number(hijri?.monthNumber);
  const year = Number(hijri?.year);
  if (!month || !year || month === 9) return null;
  return month < 9 ? year : year + 1;
}

function utcDay(dateKey) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  if (!year || !month || !day) return NaN;
  return Date.UTC(year, month - 1, day);
}

/** عدد الأيام من النهارده (بتوقيت الجهاز) لتاريخ معين. */
export function daysUntil(dateKey) {
  const target = utcDay(dateKey);
  if (!Number.isFinite(target)) return null;
  return Math.round((target - utcDay(todayKey())) / 86400000);
}

export function formatGregorianDate(dateKey) {
  const time = utcDay(dateKey);
  if (!Number.isFinite(time)) return '';
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(new Date(time));
  } catch {
    return dateKey;
  }
}

/**
 * تقدير تقريبي لعدد الأيام المتبقية على رمضان من التاريخ الهجري،
 * بيستخدم كبديل فوري لو خدمة التحويل مش متاحة.
 */
export function approximateRamadanDays(hijri) {
  const month = Number(hijri?.monthNumber);
  const day = Number(hijri?.day);
  if (!month || !day || month === 9) return null;
  const remaining = 29.5 - day;
  const months = month < 9 ? 8 - month : 8 + (12 - month);
  return Math.max(0, Math.ceil(remaining + months * 29.5 + 1));
}

function readRamadanCache() {
  try {
    const raw = localStorage.getItem(RAMADAN_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    /* تجاهل */
  }
  return {};
}

function writeRamadanCache(cache) {
  try {
    const today = todayKey();
    Object.keys(cache).forEach((year) => {
      if (!cache[year]?.start || cache[year].start < today) delete cache[year];
    });
    localStorage.setItem(RAMADAN_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* التخزين ممتلئ أو ممنوع */
  }
}

export function getCachedRamadanStart(year) {
  if (!year) return null;
  return readRamadanCache()[year]?.start || null;
}

/** تاريخ 1 رمضان بالميلادي (YYYY-MM-DD) من Aladhan مع كاش محلي. */
export async function getRamadanStart(year) {
  if (!year) return null;
  const cache = readRamadanCache();
  if (cache[year]?.start) return cache[year].start;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    const response = await fetch(`${HIJRI_TO_GREGORIAN}/01-09-${year}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error('bad-response');
    const payload = await response.json();
    const gregorian = payload?.data?.gregorian;
    if (!gregorian) throw new Error('bad-response');
    const yearPart = String(gregorian.year || '').padStart(4, '0');
    const monthPart = String(gregorian.month?.number ?? '').padStart(2, '0');
    const dayPart = String(gregorian.day || '').padStart(2, '0');
    const start = `${yearPart}-${monthPart}-${dayPart}`;
    if (!Number.isFinite(utcDay(start))) throw new Error('bad-response');
    cache[year] = { start, savedAt: Date.now() };
    writeRamadanCache(cache);
    return start;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/** مرحلة الصيام الحالية: سحور / صيام / خلص. */
export function fastingInfo(day) {
  const timings = day?.timings || {};
  const imsak = timings.imsak || timings.fajr || '';
  const iftar = timings.maghrib || '';
  const imsakMinutes = timeMinutes(imsak);
  const iftarMinutes = timeMinutes(iftar);
  const now = nowMinutes(day?.timezone);

  if (imsakMinutes !== null && now < imsakMinutes) {
    return { phase: 'suhoor', label: 'فاضل للسحور', targetMinutes: imsakMinutes, imsak, iftar };
  }
  if (iftarMinutes !== null && now < iftarMinutes) {
    return { phase: 'fasting', label: 'فاضل للإفطار', targetMinutes: iftarMinutes, imsak, iftar };
  }
  return { phase: 'done', label: 'الإفطار كان', targetMinutes: null, imsak, iftar };
}

export function methodLabel(id) {
  return PRAYER_METHODS.find((method) => Number(method.id) === Number(id))?.name || 'طريقة افتراضية';
}
