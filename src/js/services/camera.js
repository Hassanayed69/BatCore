const ZXING_SRC = new URL('../../vendor/zxing.min.js?v=20261213.3', import.meta.url).href;
const WANTED_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];
const DETECT_TIMEOUT = 1600;
const STILL_AFTER = 5000;
const MAX_IMAGE_EDGE = 2000;
export const scannerBuild = '2026-12-13.4';

let stream = null;
let nativeTimer = null;
let zxingTimer = null;
let zxingStartTimer = null;
let stillTimer = null;
let nativeBusy = false;
let zxingBusy = false;
let reader = null;
let vendorPromise = null;
let active = false;
let finished = false;
let statusHandler = null;

export const cameraSupported = () => Boolean(navigator.mediaDevices?.getUserMedia);
export const nativeDetector = () => typeof window.BarcodeDetector === 'function';

function makeReader(ZXing) {
  let hints = null;
  try {
    hints = new Map([[ZXing.DecodeHintType.TRY_HARDER, true]]);
  } catch {
    hints = null;
  }
  return new ZXing.BrowserMultiFormatReader(hints || undefined);
}

async function ensurePlayback(video) {
  if (!video) return false;
  if (!video.paused) return true;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await video.play();
    } catch {}
    if (!video.paused) return true;
    await new Promise((resolve) => window.setTimeout(resolve, 200));
  }
  return !video.paused;
}

function withTimeout(promise, ms, fallback) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(fallback);
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

function notify(status) {
  try {
    statusHandler?.(status);
  } catch {}
}

function clearTimer(name) {
  if (name === 'native' && nativeTimer) {
    window.clearInterval(nativeTimer);
    nativeTimer = null;
  }
  if (name === 'zxing' && zxingTimer) {
    window.clearInterval(zxingTimer);
    zxingTimer = null;
  }
  if (name === 'zxingStart' && zxingStartTimer) {
    window.clearTimeout(zxingStartTimer);
    zxingStartTimer = null;
  }
  if (name === 'still' && stillTimer) {
    window.clearTimeout(stillTimer);
    stillTimer = null;
  }
}

function clearLoop() {
  clearTimer('native');
  clearTimer('zxing');
  clearTimer('zxingStart');
  clearTimer('still');
}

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
    if (!Array.isArray(formats)) return true;
    return formats.some((format) => WANTED_FORMATS.includes(String(format)));
  } catch {
    return true;
  }
}

export function describeCameraError(error) {
  const name = error?.name || '';
  const message = String(error?.message || '');
  if (message === 'zxing-unavailable' || message === 'scanner-unavailable') {
    return 'قارئ الباركود مش متاح على المتصفح ده. استخدم صورة أو اكتب الرقم يدوي.';
  }
  if (!window.isSecureContext) {
    return 'الكاميرا محتاجة HTTPS أو localhost. افتح الموقع من الرابط الآمن أو ارفع صورة الباركود.';
  }
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'الصلاحية مش مفتوحة للكاميرا. اسمح بالوصول من إعدادات المتصفح أو ارفع صورة الباركود.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'مفيش كاميرا متاحة على الجهاز ده. ارفع صورة الباركود أو اكتب الرقم يدوي.';
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'الكاميرا مشغولة في تطبيق تاني. اقفل التطبيق وجرّب تاني.';
  }
  return 'مش قادرين نفتح الكاميرا. ارفع صورة الباركود أو اكتب الرقم يدوي.';
}

async function openStream() {
  const attempts = [
    {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        advanced: [{ focusMode: 'continuous' }]
      },
      audio: false
    },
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
      if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') break;
    }
  }
  throw lastError || new Error('camera-unavailable');
}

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

function finishScan(video, onCode, value) {
  if (finished) return;
  finished = true;
  stopScan(video);
  onCode(value);
}

function startNativeLoop(video, detector, onCode) {
  let failures = 0;
  nativeTimer = window.setInterval(async () => {
    if (finished || !stream || nativeBusy) return;
    if (video.paused) video.play().catch(() => undefined);
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
    nativeBusy = true;
    let codes = null;
    try {
      codes = await withTimeout(detector.detect(video), DETECT_TIMEOUT, null);
    } catch {
      codes = null;
    } finally {
      nativeBusy = false;
    }
    if (finished || !stream) return;
    const value = String(codes?.[0]?.rawValue || '').trim();
    if (value) {
      finishScan(video, onCode, value);
      return;
    }
    if (codes === null) failures += 1;
    else failures = 0;
    if (failures >= 5) {
      clearTimer('native');
      notify('fallback');
    }
  }, 300);
}

async function startZXingLoop(video, onCode) {
  if (finished || !stream) return null;
  let ZXing = null;
  try {
    ZXing = await loadVendor();
  } catch {
    notify('failed');
    return null;
  }
  if (finished || !stream) return null;
  if (reader) return reader;
  reader = makeReader(ZXing);
  zxingTimer = window.setInterval(() => {
    if (finished || !stream || !reader || zxingBusy) return;
    if (video.paused) video.play().catch(() => undefined);
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
    zxingBusy = true;
    try {
      const result = reader.decode(video);
      const value = String(result?.getText?.() || '').trim();
      if (value) finishScan(video, onCode, value);
    } catch {} finally {
      zxingBusy = false;
    }
  }, 250);
  return reader;
}

export async function startScan(video, onCode, onStatus) {
  if (!cameraSupported()) throw new Error('camera-unavailable');
  stopScan(video);
  active = true;
  finished = false;
  statusHandler = typeof onStatus === 'function' ? onStatus : null;

  try {
    stream = await openStream();
    if (!active) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
      return null;
    }
    video.srcObject = stream;
    video.muted = true;
    video.defaultMuted = true;
    video.autoplay = true;
    video.playsInline = true;
    video.hidden = false;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('autoplay', '');
    try {
      await video.play();
    } catch {}
    await waitForVideo(video);
    if (!active) {
      stopScan(video);
      return null;
    }
    const playing = await ensurePlayback(video);
    if (!playing) notify('paused');
    video.onclick = () => {
      video.play().catch(() => undefined);
    };

    const detector = makeDetector();
    const useNative = Boolean(detector && (await detectorCanReadBarcodes(detector)));
    if (!active) {
      stopScan(video);
      return null;
    }

    if (useNative) {
      startNativeLoop(video, detector, onCode);
      zxingStartTimer = window.setTimeout(() => {
        zxingStartTimer = null;
        startZXingLoop(video, onCode);
      }, 1200);
      notify('native');
    } else {
      await startZXingLoop(video, onCode);
    }

    stillTimer = window.setTimeout(async () => {
      stillTimer = null;
      if (finished || !stream || !active) return;
      const code = await captureScan(video);
      if (code) finishScan(video, onCode, code);
    }, STILL_AFTER);

    return useNative ? 'native' : 'zxing';
  } catch (error) {
    stopScan(video);
    throw error;
  }
}

export function stopScan(video) {
  active = false;
  finished = true;
  statusHandler = null;
  nativeBusy = false;
  zxingBusy = false;
  clearLoop();
  if (reader) {
    try {
      reader.reset();
    } catch {}
    reader = null;
  }
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  if (video) {
    video.onclick = null;
    if (video.srcObject) video.srcObject = null;
    video.hidden = true;
  }
}

async function decodeCanvasWithZXing(ZXing, canvas) {
  const canvasReader = makeReader(ZXing);
  const url = canvas.toDataURL('image/jpeg', 0.92);
  try {
    const result = await canvasReader.decodeFromImageUrl(url);
    return String(result?.getText?.() || '').trim();
  } catch {
    return '';
  } finally {
    try {
      canvasReader.reset();
    } catch {}
  }
}

function centerCrop(source, ratio = 0.6, maxEdge = 1600) {
  const width = Math.max(1, Math.round(source.width * ratio));
  const height = Math.max(1, Math.round(source.height * ratio));
  const scale = Math.min(2, maxEdge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    source,
    (source.width - width) / 2,
    (source.height - height) / 2,
    width,
    height,
    0,
    0,
    canvas.width,
    canvas.height
  );
  return canvas;
}

async function decodeStillCanvas(canvas) {
  const cropped = centerCrop(canvas);
  const detector = makeDetector();
  const detect = (target) => withTimeout(Promise.resolve().then(() => detector.detect(target)), 2500, null);
  const nativePromise = detector
    ? Promise.all([detect(canvas), cropped ? detect(cropped) : Promise.resolve(null)]).then((lists) => {
        for (const codes of lists) {
          const value = String(codes?.[0]?.rawValue || '').trim();
          if (value) return value;
        }
        return '';
      })
    : Promise.resolve('');

  const zxingPromise = (async () => {
    let ZXing = null;
    try {
      ZXing = await loadVendor();
    } catch {
      return '';
    }
    const zxingTasks = [withTimeout(decodeCanvasWithZXing(ZXing, canvas), 6000, '')];
    if (cropped) zxingTasks.push(withTimeout(decodeCanvasWithZXing(ZXing, cropped), 6000, ''));
    const values = await Promise.all(zxingTasks);
    return values.find(Boolean) || '';
  })();

  const nativeValue = await nativePromise;
  if (nativeValue) return nativeValue;
  return await zxingPromise;
}

export async function captureScan(video) {
  if (!video || !video.videoWidth || !video.videoHeight) return '';

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext('2d');
  if (!context) return '';
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return decodeStillCanvas(canvas);
}

export async function scanImage(file) {
  if (!file) return '';

  let source = null;
  let objectUrl = '';
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        source = await createImageBitmap(file);
      } catch {
        source = null;
      }
    }
    if (!source) {
      objectUrl = URL.createObjectURL(file);
      source = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('image-unavailable'));
        image.src = objectUrl;
      });
    }

    const width = Number(source.width || source.naturalWidth) || 0;
    const height = Number(source.height || source.naturalHeight) || 0;
    if (!width || !height) return '';

    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) return '';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    source.close?.();
    source = null;

    return await decodeStillCanvas(canvas);
  } catch {
    return '';
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    source?.close?.();
  }
}
