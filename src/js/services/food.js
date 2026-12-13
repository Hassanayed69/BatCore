import { getState } from '../core/store.js';

let foods = [];

const BARCODE_KEY = 'batcore.barcodes.v1';
const BARCODE_LIMIT = 200;

export const CATEGORIES = ['الكل', 'مصري', 'بروتين', 'كارب', 'خضار وفاكهة', 'ألبان', 'سناكس', 'فطار', 'أكلاتي'];

function readBarcodeMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(BARCODE_KEY));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeBarcodeMap(map) {
  try {
    localStorage.setItem(BARCODE_KEY, JSON.stringify(map));
  } catch {
    
  }
}

function cachedBarcodeFoods() {
  return Object.values(readBarcodeMap()).filter((food) => food && food.barcode);
}

function rememberBarcode(food) {
  if (!food || !food.barcode) return food;
  const map = readBarcodeMap();
  map[food.barcode] = { ...food, cachedAt: Date.now() };
  const keys = Object.keys(map);
  if (keys.length > BARCODE_LIMIT) {
    keys.sort((a, b) => (Number(map[a].cachedAt) || 0) - (Number(map[b].cachedAt) || 0));
    keys.slice(0, keys.length - BARCODE_LIMIT).forEach((key) => delete map[key]);
  }
  writeBarcodeMap(map);
  return food;
}

export function saveBarcodeFood(code, data = {}) {
  const value = String(code || '').trim();
  if (!/^\d{8,14}$/.test(value)) throw new Error('الباركود لازم يكون من 8 لـ 14 رقم');
  const name = String(data.name || '').trim();
  if (!name) throw new Error('اكتب اسم المنتج');
  const food = {
    id: `barcode-${value}`,
    barcode: value,
    name,
    en: String(data.en || 'منتج باركود').trim(),
    portion: '100 جم',
    grams: 100,
    kcal: Math.max(0, Math.round(Number(data.kcal) || 0)),
    p: Math.max(0, Number((Number(data.p) || 0).toFixed(1))),
    c: Math.max(0, Number((Number(data.c) || 0).toFixed(1))),
    f: Math.max(0, Number((Number(data.f) || 0).toFixed(1))),
    cat: 'باركود',
    custom: true,
    image: /^https?:\/\//.test(String(data.image || '')) ? String(data.image) : ''
  };
  return rememberBarcode(food);
}

const normalize = (value) => String(value || '')
  .toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[^\w\u0600-\u06FF\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export async function loadFoods() {
  const response = await fetch('src/data/foods.json');
  if (!response.ok) throw new Error('تعذر تحميل قاعدة الأكل');
  const data = await response.json();
  foods = Array.isArray(data.foods) ? data.foods : [];
  return foods;
}

export function allFoods() {
  return [...foods, ...(getState().customFoods || []), ...cachedBarcodeFoods()];
}

export function getFoodById(id) {
  return allFoods().find((food) => food.id === id) || null;
}

export function searchFoods(query = '', category = 'الكل', limit = 40) {
  const terms = normalize(query).split(' ').filter(Boolean);
  let list = allFoods();
  if (category && category !== 'الكل') list = list.filter((food) => food.cat === category);

  if (!terms.length) return list.slice(0, limit);

  return list
    .map((food) => {
      const name = normalize(food.name);
      const alias = normalize(food.alias);
      const en = normalize(food.en);
      const haystack = `${name} ${alias} ${en}`;
      if (!terms.every((term) => haystack.includes(term))) return null;
      let score = 3;
      if (name === normalize(query)) score = 0;
      else if (name.startsWith(normalize(query))) score = 1;
      else if (name.includes(normalize(query))) score = 2;
      else if (alias.includes(normalize(query))) score = 3;
      return { food, score };
    })
    .filter(Boolean)
    .sort((a, b) => a.score - b.score || a.food.name.length - b.food.name.length)
    .slice(0, limit)
    .map((item) => item.food);
}

export function favoriteFoods() {
  const ids = getState().favorites || [];
  return ids.map((id) => getFoodById(id)).filter(Boolean);
}

export function recentFoods(limit = 10) {
  const state = getState();
  const dates = Object.keys(state.diary).sort().reverse();
  const seen = new Set();
  const result = [];
  for (const date of dates) {
    const meals = state.diary[date]?.meals || {};
    for (const meal of ['snacks', 'dinner', 'lunch', 'breakfast']) {
      for (const entry of [...(meals[meal] || [])].reverse()) {
        if (!entry.foodId || seen.has(entry.foodId)) continue;
        const food = getFoodById(entry.foodId);
        if (!food) continue;
        seen.add(entry.foodId);
        result.push(food);
        if (result.length >= limit) return result;
      }
    }
  }
  return result;
}

export async function fetchByBarcode(code) {
  const value = String(code || '').trim();
  if (!/^\d{8,14}$/.test(value)) throw new Error('الباركود لازم يكون من 8 لـ 14 رقم');
  const saved = readBarcodeMap()[value];
  if (saved) return saved;
  const local = (getState().customFoods || []).find((food) => food.barcode === value);
  if (local) return local;

  const fields = 'product_name,product_name_ar,brands,nutriments,serving_size,image_front_small_url';
  const urls = [
    `https://world.openfoodfacts.org/api/v2/product/${value}.json?fields=${fields}`,
    `https://world.openfoodfacts.org/api/v1/product/${value}.json`
  ];
  let data = null;
  let reached = false;
  for (const url of urls) {
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json' } });
      reached = true;
      if (!response.ok) continue;
      data = await response.json();
      if (data) break;
    } catch {
      
    }
  }
  if (!data) {
    if (reached) return null;
    throw new Error(navigator.onLine === false
      ? 'مفيش إنترنت — البحث بالباركود محتاج اتصال، أو ضيف المنتج مرة واحدة وهيتحفظ عندك.'
      : 'تعذر الاتصال بقاعدة Open Food Facts. جرّب تاني أو اضغط «ضيف المنتج» وهيتحفظ عندك.');
  }
  if (data.status !== 1 || !data.product) return null;
  const product = data.product;
  const nutriments = product.nutriments || {};
  const kcal = Number(nutriments['energy-kcal_100g'])
    || Math.round((Number(nutriments['energy-kj_100g']) || Number(nutriments.energy_100g) || 0) / 4.184);
  const rawName = String(product.product_name_ar || product.product_name || '').trim();
  const name = rawName && rawName !== value ? rawName : '';
  if (!name && !kcal) return null;
  const food = {
    id: `barcode-${value}`,
    barcode: value,
    name: name || 'منتج بدون اسم',
    en: product.brands || '',
    portion: '100 جم',
    grams: 100,
    kcal: Math.round(kcal),
    p: Number((Number(nutriments.proteins_100g) || 0).toFixed(1)),
    c: Number((Number(nutriments.carbohydrates_100g) || 0).toFixed(1)),
    f: Number((Number(nutriments.fat_100g) || 0).toFixed(1)),
    cat: 'باركود',
    image: product.image_front_small_url || ''
  };
  return rememberBarcode(food);
}
