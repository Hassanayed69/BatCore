/*
 * الكاميرا وقراءة الباركود.
 *
 * محرّكين:
 *  - BarcodeDetector API (Chrome / Edge / Android) — أسرع ومدمج في المتصفح.
 *  - ZXing محلي (src/vendor/zxing.min.js) — احتياطي لـ Safari / Firefox وأي متصفح
 *    مش فيه BarcodeDetector، أو لما الـ BarcodeDetector يبقى موجود بس مش بيقرأ.
 *
 * المحرّك الاحتياطي بيشتغل بحلقة قراءة خاصة بينا (مش decodeContinuously بتاعة
 * ZXing) عشان الحلقة متقفش لو حصل خطأ في فريم واحد، وكمان بنستنى الفيديو يبقى
 * جاهز بأبعاد حقيقية قبل أول قراءة — ده اللي كان بيخلّي الكاميرا تفتح ومتلتقطش.
 *
 * وفيه captureScan() لالتقاط فريم من الكاميرا الشغالة، وscanImage() لقراءة
 * الباركود من صورة أو سكرين شوت.
 */

const ZXING_SRC = new URL('../../vendor/zxing.min.js', import.meta.url).href;
const WANTED_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];
const NATIVE_TIMEOUT = 6000;

let stream = null;
let timer = null;
let busy = false;
let reader = null;
let vendorPromise = null;

export const cameraSupported = () => Boolean(navigator.mediaDevices?.getUserMedia);
export const nativeDetector = () => typeof window.BarcodeDetector === 'function';

/* ------------------------------------------------------------------ ZXing */

function loadVendor() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  if (vendorPromise) return vendorPromise;
  vendorPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = ZXING_SRC;
    script.async = true;
    script.onload = () => {
      if (window.ZXing) resolve(window.ZXing);
      else reject(new Error('zxing-unavailable'));
    };
    script.onerror = () => {
      vendorPromise = null;
      reject(new Error('zxing-unavailable'));
    };
    document.head.appendChild(script);
  });
  return vendorPromise;
}

function clearLoop() {
  if (timer) window.clearInterval(timer);
  timer = null;
}

/* -------------------------------------------------------- BarcodeDetector */

function makeDetector() {
  if (!nativeDetector()) return null;
  try {
    return new window.BarcodeDetector({ formats: WANTED_FORMATS });
  } catch {
    try {
      return new window.BarcodeDetector();
    } catch {
      return null;
    }
  }
}

async function detectorCanReadBarcodes(detector) {
  try {
    if (typeof detector?.getSupportedFormats !== 'function') return true;
    const formats = await detector.getSupportedFormats();
    return Array.isArray(formats) && formats.some((format) => /ean|upc/i.test(format));
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------- الأخطاء */

export function describeCameraError(error) {
  const name = error?.name || '';
  const message = String(error?.message || '');
  if (message === 'zxing-unavailable' || message === 'scanner-unavailable') {
    return 'قارئ الباركود مش قادر يتحمّل. استخدم «صوّر/ارفع صورة الباركود» أو اكتب الرقم يدوي.';
  }
  if (!window.isSecureContext) {
    return 'الكاميرا محتاجة HTTPS أو localhost. افتح الموقع صح أو استخدم «صوّر/ارفع صورة الباركود».';
  }
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'المتصفح رفض إذن الكاميرا. اسمح بالوصول من أيقونة القفل جنب العنوان وجرّب تاني.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'مفيش كاميرا متاحة على الجهاز ده — صوّر صورة للباركود أو اكتب الرقم تحت.';
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'الكاميرا مشغولة في تطبيق تاني. اقفله وجرّب تاني.';
  }
  return 'مقدرناش نفتح الكاميرا — جرّب «صوّر/ارفع صورة الباركود» أو اكتب الرقم يدوي.';
}

/* -------------------------------------------------------------- التشغيل */

async function openStream() {
  const attempts = [
    { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
    { video: { facingMode: 'environment' }, audio: false },
    { video: true, audio: false }
  ];
  let lastError = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (error) {
      lastError = error;
      // إذن مرفوض = مفيش فايدة من إعادة المحاولة بقيود تانية
      if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') break;
    }
  }
  throw lastError || new Error('camera-unavailable');
}

/** بنستنى الفيديو يبقى عنده أبعاد حقيقية قبل ما نبدأ نقرأ منه. */
function waitForVideo(video, timeout = 5000) {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok);
    };
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) finish(true);
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onReady);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('playing', onReady);
      window.clearTimeout(fallback);
    };
    video.addEventListener('loadedmetadata', onReady);
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('playing', onReady);
    const fallback = window.setTimeout(() => finish(video.videoWidth > 0 && video.videoHeight > 0), timeout);
    onReady();
  });
}

function startNativeLoop(video, detector, onCode) {
  const startedAt = Date.now();
  let failures = 0;
  let switched = false;

  const switchToZXing = async () => {
    if (switched || !stream) return;
    switched = true;
    clearLoop();
    try {
      await startZXingLoop(video, onCode);
    } catch {
      /* الكاميرا لسه شغالة — نقدر نلتقط من زر «التقط» أو من صورة */
    }
  };

  timer = window.setInterval(async () => {
    if (switched || busy || !stream) return;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      if (Date.now() - startedAt > NATIVE_TIMEOUT) switchToZXing();
      return;
    }
    busy = true;
    try {
      const codes = await detector.detect(video);
      failures = 0;
      const value = String(codes?.[0]?.rawValue || '').trim();
      if (value) {
        clearLoop();
        stopScan(video);
        onCode(value);
        return;
      }
      // BarcodeDetector موجود بس مش شايف حاجة بعد فترة → ZXing أكتر صبراً
      if (Date.now() - startedAt > NATIVE_TIMEOUT) switchToZXing();
    } catch {
      failures += 1;
      if (failures >= 5 || Date.now() - startedAt > NATIVE_TIMEOUT) switchToZXing();
    } finally {
      busy = false;
    }
  }, 350);
}

/**
 * حلقة قراءة ZXing خاصة بينا:
 * - بتستنى أبعاد الفيديو الحقيقية (وإلا أول فريم يخلّي الكانفس 0×0 ويقفل القراءة).
 * - أي خطأ في فريم بيتجاهَل والحلقة بتكمل، مش بتقف زي decodeContinuously.
 */
async function startZXingLoop(video, onCode) {
  const ZXing = await loadVendor();
  if (!stream) return null;
  reader = new ZXing.BrowserMultiFormatReader();
  timer = window.setInterval(() => {
    if (busy || !stream || !reader) return;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
    busy = true;
    try {
      const result = reader.decode(video);
      const value = String(result?.getText?.() || '').trim();
      if (value) {
        stopScan(video);
        onCode(value);
      }
    } catch {
      /* الفريم ده مفيهوش باركود واضح — نكمل */
    } finally {
      busy = false;
    }
  }, 250);
  return reader;
}

/**
 * تشغيل الكاميرا والبحث عن باركود.
 * بيرجّع اسم المحرّك المستخدم: 'native' أو 'zxing'.
 */
export async function startScan(video, onCode) {
  if (!cameraSupported()) throw new Error('camera-unavailable');
  stopScan(video);

  stream = await openStream();
  video.srcObject = stream;
  video.muted = true;
  video.autoplay = true;
  video.hidden = false;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  try {
    await video.play();
  } catch {
    /* الفريمات هتشتغل بعد أول تفاعل في بعض المتصفحات */
  }

  await waitForVideo(video);

  const detector = makeDetector();
  if (detector && await detectorCanReadBarcodes(detector)) {
    startNativeLoop(video, detector, onCode);
    return 'native';
  }

  await startZXingLoop(video, onCode);
  return 'zxing';
}

export function stopScan(video) {
  clearLoop();
  busy = false;
  if (reader) {
    try {
      reader.reset();
    } catch {
      /* تجاهل */
    }
    reader = null;
  }
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  if (video) {
    if (video.srcObject) video.srcObject = null;
    video.hidden = true;
  }
}

/* ------------------------------------------- قراءة باركود من فريم/صورة */

async function decodeCanvasWithZXing(ZXing, canvas) {
  const canvasReader = new ZXing.BrowserMultiFormatReader();
  const url = canvas.toDataURL('image/png');
  try {
    const result = await canvasReader.decodeFromImageUrl(url);
    return String(result?.getText?.() || '').trim();
  } catch {
    return '';
  } finally {
    try {
      canvasReader.reset();
    } catch {
      /* تجاهل */
    }
  }
}

/** التقاط الفريم الحالي من الكاميرا وقراءته فوراً. */
export async function captureScan(video) {
  if (!video || !video.videoWidth || !video.videoHeight) return '';

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext('2d');
  if (!context) return '';
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  const detector = makeDetector();
  if (detector) {
    try {
      const codes = await detector.detect(canvas);
      const value = String(codes?.[0]?.rawValue || '').trim();
      if (value) return value;
    } catch {
      /* نكمّل بـ ZXing */
    }
  }

  const ZXing = await loadVendor();
  return decodeCanvasWithZXing(ZXing, canvas);
}

export async function scanImage(file) {
  if (!file) return '';

  const detector = makeDetector();
  if (detector && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const codes = await detector.detect(bitmap);
        const value = String(codes?.[0]?.rawValue || '').trim();
        if (value) return value;
      } finally {
        bitmap.close?.();
      }
    } catch {
      /* نكمّل بمحرّك ZXing */
    }
  }

  const ZXing = await loadVendor();
  const imageReader = new ZXing.BrowserMultiFormatReader();
  const url = URL.createObjectURL(file);
  try {
    const result = await imageReader.decodeFromImageUrl(url);
    return String(result?.getText?.() || '').trim();
  } catch {
    return '';
  } finally {
    URL.revokeObjectURL(url);
    try {
      imageReader.reset();
    } catch {
      /* تجاهل */
    }
  }
}
