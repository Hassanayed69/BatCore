import { fetchByBarcode, saveBarcodeFood } from '../services/food.js?v=20261213.4';
import {
  cameraSupported,
  captureScan,
  describeCameraError,
  scanImage,
  startScan,
  stopScan
} from '../services/camera.js?v=20261213.4';
import { fmt } from '../core/calc.js';
import { closeDialog, esc, icon, openDialog } from './dom.js';

let video = null;
let scanning = false;
let selected = null;
let pickCallback = null;
let lookupId = 0;

function setMessage(text, type = '') {
  const message = document.getElementById('scan-msg');
  if (!message) return;
  message.textContent = text;
  message.dataset.type = type;
}

function resetScanDialog() {
  lookupId += 1;
  stopCamera();
  selected = null;
  pickCallback = null;
  const input = document.getElementById('barcode-input');
  if (input) input.value = '';
  const photo = document.getElementById('scan-photo');
  if (photo) photo.value = '';
  const result = document.getElementById('scan-result');
  if (result) result.replaceChildren();
  setMessage('');
}

function resetCameraButton() {
  const button = document.getElementById('scan-start');
  if (button) button.innerHTML = `${icon('camera')} افتح الكاميرا`;
  const capture = document.getElementById('scan-capture');
  if (capture) capture.hidden = true;
  scanning = false;
}

function stopCamera() {
  if (!video) return;
  stopScan(video);
  resetCameraButton();
}

function renderProduct(food) {
  const result = document.getElementById('scan-result');
  if (!result) return;
  if (!food) {
    result.replaceChildren();
    return;
  }
  selected = food;
  result.innerHTML = `
    <div class="scanned-product">
      ${food.image && /^https?:\/\//.test(food.image)
        ? `<img class="scanned-thumb" src="${esc(food.image)}" alt="" referrerpolicy="no-referrer">`
        : `<span class="scanned-thumb scanned-thumb-text">${icon('food')}</span>`}
      <div class="scanned-info">
        <strong>${esc(food.name)}</strong>
        <span>${esc(food.en || 'منتج باركود')}</span>
        <small>${fmt(food.kcal)} سعرة / 100 جم</small>
      </div>
      <button class="btn btn-primary btn-sm" type="button" id="use-scanned">استخدمه</button>
    </div>
    <p class="micro-copy">بروتين ${fmt(food.p, 1)} · كارب ${fmt(food.c, 1)} · دهون ${fmt(food.f, 1)} لكل 100 جم</p>`;

  document.getElementById('use-scanned')?.addEventListener('click', () => {
    const callback = pickCallback;
    const product = selected;
    stopCamera();
    closeDialog('scan-dialog');
    resetScanDialog();
    callback?.(product);
  });
}

function renderManual(code, product = null) {
  const result = document.getElementById('scan-result');
  if (!result) return;
  selected = null;
  const knownName = product?.name && product.name !== 'منتج بدون اسم' ? product.name : '';
  const knownBrand = product?.en || '';
  result.innerHTML = `
    <form class="stack scan-manual" id="scan-manual-form">
      ${product ? `<p class="micro-copy">لقينا المنتج في القاعدة بس السعرات ناقصة — كمّلها من العلبة.</p>` : ''}
      <label class="field">اسم المنتج
        <input name="name" type="text" maxlength="60" value="${esc(knownName)}" placeholder="مثلاً: جبنة رومي" required>
      </label>
      ${knownBrand ? `<input type="hidden" name="en" value="${esc(knownBrand)}">` : ''}
      <div class="form-grid">
        <label class="field">سعرات / 100 جم
          <input name="kcal" type="number" min="0" max="5000" step="1" inputmode="numeric" placeholder="0" required>
        </label>
        <label class="field">بروتين (جم)
          <input name="p" type="number" min="0" max="500" step="0.1" inputmode="decimal" placeholder="0">
        </label>
        <label class="field">كارب (جم)
          <input name="c" type="number" min="0" max="500" step="0.1" inputmode="decimal" placeholder="0">
        </label>
        <label class="field">دهون (جم)
          <input name="f" type="number" min="0" max="500" step="0.1" inputmode="decimal" placeholder="0">
        </label>
      </div>
      <button class="btn btn-primary btn-block" type="submit">${icon('check')} احفظ المنتج</button>
      <p class="fine-print">هيتحفظ بالباركود ${esc(code)} ويفتح لوحده في أي مرة تانية.</p>
    </form>`;

  document.getElementById('scan-manual-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.target));
    try {
      const food = saveBarcodeFood(code, {
        ...data,
        en: data.en || product?.en || '',
        image: product?.image || ''
      });
      setMessage('اتحفظ! المرة الجاية هيتفتح لوحده.', 'success');
      navigator.vibrate?.(18);
      renderProduct(food);
    } catch (error) {
      setMessage(error.message || 'مش عارف أحفظ المنتج.', 'error');
    }
  });
}

async function lookup(code) {
  const value = String(code || '').trim();
  const requestId = ++lookupId;
  if (!/^\d{8,14}$/.test(value)) {
    setMessage('اكتب من 8 لـ 14 رقم من غير مسافات.', 'error');
    return;
  }
  setMessage('بندوّر على المنتج…');
  renderProduct(null);
  try {
    const food = await fetchByBarcode(value);
    if (requestId !== lookupId) return;
    if (!food) {
      setMessage('المنتج مش موجود في قاعدة البيانات. اكتب اسمه وسعراته مرة واحدة وهيتحفظ بالباركود.', 'info');
      renderManual(value);
      return;
    }
    if (!food.kcal) {
      setMessage('المنتج موجود بس السعرات ناقصة — كمّلها من العلبة.', 'info');
      renderManual(value, food);
      return;
    }
    setMessage('لقيته! القيم لكل 100 جم — عدّل الكمية بعد الإضافة.', 'success');
    navigator.vibrate?.(18);
    renderProduct(food);
  } catch (error) {
    if (requestId !== lookupId) return;
    setMessage(error.message || 'حصلت مشكلة في البحث.', 'error');
    renderManual(value);
  }
}

async function handlePhoto(file) {
  if (!file) return;
  const input = document.getElementById('scan-photo');
  const button = document.getElementById('scan-photo-btn');
  stopCamera();
  setMessage('بندوّر على باركود في الصورة…');
  renderProduct(null);
  button?.classList.add('is-busy');
  try {
    const code = await scanImage(file);
    if (!code) {
      setMessage('مفيش باركود واضح في الصورة. قرّب الكاميرا وصوّر تاني، أو اكتب الرقم يدوي.', 'error');
      return;
    }
    const field = document.getElementById('barcode-input');
    if (field) field.value = code;
    await lookup(code);
  } catch (error) {
    setMessage(describeCameraError(error), 'error');
    console.error(error);
  } finally {
    button?.classList.remove('is-busy');
    if (input) input.value = '';
  }
}

export function initScan() {
  video = document.getElementById('scan-video');

  document.querySelector('.scan-stage')?.addEventListener('pointerdown', () => {
    if (scanning) video?.play().catch(() => undefined);
  });

  document.getElementById('scan-start')?.addEventListener('click', async () => {
    if (scanning) {
      stopCamera();
      setMessage('اتوقفت الكاميرا.');
      return;
    }
    if (!cameraSupported()) {
      setMessage('المتصفح ده مش بيدعم قراءة الباركود. اكتب الرقم يدوي.', 'error');
      return;
    }
    try {
      setMessage('وجّه الكاميرا ناحية الباركود…');
      const button = document.getElementById('scan-start');
      if (button) button.innerHTML = `${icon('x')} إيقاف الكاميرا`;
      scanning = true;
      const engine = await startScan(
        video,
        (code) => {
          resetCameraButton();
          document.getElementById('barcode-input').value = code;
          lookup(code);
        },
        (status) => {
          if (!scanning) return;
          if (status === 'fallback') {
            setMessage('بنقرأ الباركود بطريقة تانية…');
          } else if (status === 'failed') {
            setMessage('قارئ الباركود مش متاح على المتصفح ده. ارفع صورة أو اكتب الرقم يدوي.', 'error');
          } else if (status === 'paused') {
            setMessage('دوس على صورة الكاميرا لو الصورة واقفة، أو استخدم صورة الباركود.', 'info');
          }
        }
      );
      if (!scanning) return;
      const capture = document.getElementById('scan-capture');
      if (capture) capture.hidden = false;
      if (video?.paused) {
        setMessage('الكاميرا واقفة. دوس على الصورة عشان تشتغل.', 'info');
      } else {
        setMessage(
          engine === 'native'
            ? 'ثبّت الباركود جوه الإطار — لو مش اتقرأ لوحده دوس «التقط الباركود».'
            : 'ثبّت الباركود جوه الإطار — القراءة ممكن تاخد لحظة. أو دوس «التقط الباركود».'
        );
      }
    } catch (error) {
      resetCameraButton();
      stopCamera();
      setMessage(describeCameraError(error), 'error');
      console.error(error);
    }
  });

  document.getElementById('scan-photo')?.addEventListener('change', (event) => {
    handlePhoto(event.target.files?.[0]);
  });

  document.getElementById('scan-capture')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    if (!scanning || !video) return;
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `${icon('clock')} بقرأ اللقطة…`;
    try {
      const code = await captureScan(video);
      if (!code) {
        setMessage(
          video.paused
            ? 'الكاميرا واقفة — دوس على الصورة عشان تشتغل تاني، أو استخدم صورة الباركود.'
            : 'مفيش باركود واضح في اللقطة. قرّب الكاميرا وثبّتها وجرّب تاني.',
          video.paused ? 'info' : 'error'
        );
        return;
      }
      stopCamera();
      document.getElementById('barcode-input').value = code;
      lookup(code);
    } finally {
      button.disabled = false;
      button.innerHTML = original;
    }
  });

  document.getElementById('barcode-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    stopCamera();
    lookup(document.getElementById('barcode-input').value);
  });

  const dialog = document.getElementById('scan-dialog');
  dialog?.addEventListener('close', resetScanDialog);
  dialog?.addEventListener('cancel', resetScanDialog);
  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close-dialog]')) resetScanDialog();
  });
}

export function openScanner(onPick) {
  resetScanDialog();
  pickCallback = onPick;
  setMessage('');
  renderProduct(null);
  openDialog('scan-dialog');
  if (!window.isSecureContext) {
    setMessage('الكاميرا الحية محتاجة https أو localhost — صوّر صورة للباركود أو اكتب الرقم.', 'info');
  } else if (!cameraSupported()) {
    setMessage('مفيش كاميرا حية على الجهاز ده — صوّر صورة للباركود أو اكتب الرقم.', 'info');
  }
}
