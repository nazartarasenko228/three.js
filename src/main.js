import './ui/style.css';
import { Game } from './game.js';
import { UI } from './ui/ui.js';
import { Touch } from './ui/touch.js';
import { fresh } from './story/story.js';
import { WEB } from './core/packs.js';

const manual = location.search.includes('manual'); // режим автотеста: шаги выполняет сценарий проверки
const canvas = document.getElementById('c');
async function boot() {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) {
    document.body.innerHTML =
      '<p style="padding:3em">Браузер не поддерживает WebGL2. Нужен свежий Chrome, Edge или Firefox с включённым аппаратным ускорением.</p>';
    return;
  }
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  const g = new Game(canvas);
  window.__game = g;
  const ui = new UI(g);
  try {
    g.cold = manual && !location.search.includes('warm'); // автотесту прогрев ни к чему
    g.onWarm = p => ui.progress(0.8 + p * 0.2);
    await g.load(p => ui.progress(p * 0.8));
  } catch (e) {
    console.error(e);
    window.__err = String(e.stack || e);
    ui.fail(
      WEB
        ? 'Не удалось загрузить игру. Обнови страницу. Если не поможет, закрой лишние вкладки или открой её в свежем Chrome.'
        : 'Не удалось загрузить игру. Обнови страницу. Если не поможет, запусти её командой npm start: из папки файлы не открываются.'
    );
    return;
  }
  g.ui = ui;
  g.bind();
  g.touch = new Touch(g, document.getElementById('app'));
  if (manual) {
    ui.$.load.remove();
    g.story.begin(fresh());
    ui.hud(true);
    g.engine.fx.fade = 0;
    g.ready = true;
    return;
  }
  g.scenes.startMenu();
  g.engine.fx.fade = 1;
  g.start();
  await ui.warning();
  g.engine.fx.fade = 0;
  g.audio.startWorld();
  ui.menu(true);
  g.ready = true;
}
boot();
