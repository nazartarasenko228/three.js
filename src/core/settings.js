// Настройки игрока: громкость, чувствительность, яркость, качество.
// Телефон или планшет: другое управление и свои пределы графики.
export const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches || /[?&]touch\b/.test(location.search);
const KEY = 'dom-lesnika.settings';
export const QUALITY = {
  low: {
    name: 'Низкое',
    scale: 0.8,
    lines: 900, // больше строк на экране эта графика не рисует, остальное растягивается
    moon: 1024,
    spot: 512,
    moonEvery: 3,
    fogSteps: 7,
    fogDiv: 4,
    ao: 0,
    grass: 1100,
    grassR: 13,
    lod0: 9,
    lod1: 26,
    far: 62,
    refl: 0,
    rain: 1500,
    mirror: 256,
    bloom: 4,
  },
  medium: {
    name: 'Среднее',
    scale: 1,
    lines: 1440,
    moon: 1536,
    spot: 1024,
    moonEvery: 2,
    fogSteps: 12,
    fogDiv: 3,
    ao: 8,
    grass: 2600,
    grassR: 17,
    lod0: 12,
    lod1: 34,
    far: 78,
    refl: 0.25,
    rain: 2600,
    mirror: 512,
    bloom: 5,
  },
  high: {
    name: 'Высокое',
    scale: 1.25,
    lines: 1800,
    moon: 2048,
    spot: 1024,
    moonEvery: 1,
    fogSteps: 20,
    fogDiv: 2,
    ao: 14,
    grass: 5200,
    grassR: 22,
    lod0: 18,
    lod1: 46,
    far: 95,
    refl: 0.5,
    rain: 4200,
    mirror: 768,
    bloom: 6,
  },
};
if (TOUCH) {
  Object.assign(QUALITY.low, { scale: 1, lines: 540, moon: 768, grass: 700, grassR: 11, far: 50, lod0: 7, lod1: 20, rain: 900, fogSteps: 6 });
  QUALITY.medium.lines = 720;
  QUALITY.high.lines = 1080;
}
export const settings = {
  volume: 0.85,
  sens: 1,
  bright: TOUCH ? 1.25 : 1.1,
  quality: TOUCH ? 'low' : 'medium',
  sharp: 'auto',
  fps: false,
  flashes: true,
  subs: true,
};
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}'));
} catch {
  /* повреждённые настройки не мешают запуску */
}
if (!QUALITY[settings.quality]) settings.quality = 'medium';
const subs = new Set();
export const onSettings = f => {
  subs.add(f);
  f(settings);
};
export function setSetting(k, v) {
  settings[k] = v;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* приватный режим */
  }
  subs.forEach(f => f(settings, k));
}
export const q = () => QUALITY[settings.quality];
