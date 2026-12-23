// Сборка игры: загрузка ресурсов, мир, цикл обновления.
import * as T from 'three';
import { Engine } from './core/engine.js';
import { Assets } from './core/assets.js';
import { setTextures, U } from './core/materials.js';
import { Lights } from './core/lights.js';
import { Input } from './core/input.js';
import { settings, TOUCH } from './core/settings.js';
import { damp } from './core/util.js';
import { Smooth } from './core/smooth.js';
import { warm } from './core/warm.js';
import { Terrain } from './world/terrain.js';
import { Forest } from './world/forest.js';
import { Weather } from './world/weather.js';
import { House } from './world/house.js';
import { Furnish } from './world/furnish.js';
import { Visibility } from './world/visibility.js';
import { Physics } from './player/physics.js';
import { makeCreature, makeEgor, makeLera, makeAndrei } from './ai/actor.js';
import { Player } from './player/player.js';
import { Interact, Focus, Inspect } from './player/interact.js';
import { Audio } from './audio/audio.js';
import { Nav } from './ai/nav.js';
import { Creature } from './ai/creature.js';
import { Director } from './ai/director.js';
import { Papers, loadFonts } from './story/papers.js';
import { NOTES } from './story/texts.js';
import { StorySet } from './story/set.js';
import { Story, fresh } from './story/story.js';
import { Scenes } from './story/scenes.js';
import { Safe } from './puzzles/safe.js';
import { Fuses } from './puzzles/fuses.js';
import { Radio } from './puzzles/radio.js';
import { Padlock } from './puzzles/padlock.js';
import { Matryoshka } from './puzzles/matryoshka.js';

const TEX = [
  'logs',
  'floor',
  'floor2',
  'paint',
  'planks',
  'beam',
  'plaster',
  'concrete',
  'concrete2',
  'rust',
  'greenmetal',
  'roof',
  'fabric',
  'panel',
  'wallpaper',
  'wallpaper2',
  'bark_spruce',
  'bark_pine',
  'bark_birch',
  'ground',
]
  .flatMap(n => [n + '_c', n + '_n'])
  .concat('detail', 'leaf_spruce', 'leaf_birch', 'leaf_oak');
const MODELS =
  'car lantern kerolamp flashlight generator jerrycan battery key keys18 carkeys padlock safe p305 radio boombox cassette alarm grandclock wallclock secretary chestcab bed potbelly gasstove sink fridge table table2 chair rocking desk desklamp cupboard dresser bookcase books candle candles well fusebox wardrobe shelf barrels crate tarpcrate axe shovel logpile stump deadlog firewood rocks fern bush coatrack kettle samovar mug pan crock tv boots curtains teddy shotgun sofa bulb fence cloth deadtree coat matryoshka bucket carpet carpets jacket egor creature lera arms'.split(
    ' '
  );

export class Game {
  constructor(canvas) {
    this.engine = new Engine(canvas);
    this.scene = this.engine.scene;
    this.time = 0;
    this.doors = [];
    this.updaters = [];
    this.speed = 1;
  }
  async load(onP) {
    const a = (this.assets = new Assets(this.engine.r));
    a.onProgress = onP;
    this.audio = new Audio(this);
    await Promise.all([
      a.png('noise.png').then(t => {
        U.uNoise.value = t;
      }),
      ...TEX.map(n => a.texture(n)),
      ...MODELS.map(n => a.model(n)),
      this.audio.load(p => a.track(p)),
      loadFonts(),
    ]);
    setTextures(a.tex);
    U.uDet.value = a.tex.detail;
    await new Promise(r => setTimeout(r));
    await this.buildWorld();
    this.furnish.mirror.torch();
    if (!this.cold)
      await warm(
        this.engine,
        [
          ...Object.keys(NOTES)
            .slice(0, TOUCH ? 2 : 99)
            .map(id => this.papers.hand(id)),
          this.puz.matr.G,
        ],
        p => this.onWarm?.(p)
      );
  }
  async buildWorld() {
    const y = () => new Promise(r => setTimeout(r));
    const g = this;
    g.lights = new Lights(g.engine);
    g.engine.onQuality = Q => g.lights.setQuality(Q);
    g.terrain = new Terrain(g.scene, g.assets);
    await y();
    g.phys = new Physics((x, z) => g.terrain.y(x, z));
    g.input = new Input(g.engine.r.domElement);
    g.player = new Player(g);
    g.house = new House(g);
    await y();
    g.furnish = new Furnish(g);
    await y();
    g.forest = new Forest(g);
    g.forest.bakeImpostors(g.engine.r);
    await y();
    g.weather = new Weather(g);
    g.vis = new Visibility(g);
    const egor = makeEgor(g);
    g.actors = { creature: makeCreature(g), egor, lera: makeLera(g, egor), andrei: makeAndrei(g) };
    g.player.dress();
    g.smooth = new Smooth();
    for (const k of ['creature', 'egor', 'lera']) g.smooth.add(g.actors[k].root);
    for (const d of g.doors) g.smooth.add(d.root);
    g.engine.hooks.push(() => {
      const e = g.engine,
        p = U.uEye.value;
      if (!e.rt.refl || g.zone || p.y < -0.5) return;
      if (e.frame % 2 || !g.reflH) {
        const c = e.cam,
          d = c.getWorldDirection(new T.Vector3());
        g.reflH = g.terrain.y(p.x + d.x * 4, p.z + d.z * 4) + 0.01;
        U.uReflOn.value = 0;
        e.renderReflection(g.reflH);
      }
      U.uRefl.value = e.rt.refl.texture;
      U.uReflOn.value = 1;
    });
    await y();
    g.nav = new Nav(g);
    g.creature = new Creature(g);
    g.director = new Director(g);
    g.papers = new Papers(g);
    if (!(import.meta.env.DEV && location.search.includes('nophotos'))) await g.papers.load(p => g.assets.track(p));
    g.papers.band = g.papers.bandage(g.actors.lera);
    g.papers.band.visible = false;
    await y();
    g.puz = {};
    g.puz.safe = new Safe(g);
    g.puz.fuses = new Fuses(g);
    g.puz.radio = new Radio(g);
    g.puz.padlock = new Padlock(g);
    g.puz.matr = new Matryoshka(g);
    g.set = new StorySet(g);
    await y();
    g.interact = new Interact(g);
    g.focus = new Focus(g);
    g.inspect = new Inspect(g);
    g.S = fresh();
    g.story = new Story(g);
    g.scenes = new Scenes(g);
    g.run = f => g.story.run(f);
    g.say = (id, o) => g.story.say(id, o);
    g.noise = (p, r, t) => g.creature.hear(p, r, t);
    g.onBounds = () => g.story.bounds();
    g.updaters.push(dt => {
      for (const k in g.puz) g.puz[k].update?.(dt);
      g.set.update(dt);
      g.focus.tick(dt);
      g.creature.tick(dt);
      g.director.tick(dt);
      g.story.tick(dt);
      g.interact.tick();
    });
  }
  tick(dt) {
    // логика фиксированным шагом
    this.time += dt;
    this.player.tick(dt, this.input);
    for (const d of this.doors) d.update(dt);
    for (const f of this.updaters) f(dt);
  }
  // в комнате что-то движется: тени от лампы надо обновлять часто, иначе хватает нескольких раз в секунду
  live() {
    const A = this.actors;
    return (
      !!(this.cut || this.scenes.on || A.creature.root.visible || A.egor.root.visible || A.lera.root.visible) || this.doors.some(d => d.a !== d.t)
    );
  }
  frame(dt) {
    // то, что нужно только для картинки
    const e = this.engine;
    if (this.cutCam && !this.paused) this.cutCam(dt);
    this.player.update(dt);
    if (!this.cutCam) this.focus?.apply(dt);
    if (!this.paused) this.inspect?.update(dt);
    this.player.hands.show2 = !(this.inspect?.o || (this.focus && this.focus.k > 0.35));
    this.audio?.update(dt);
    this.ui?.tick(dt);
    e.fx.fear = this.player.fear;
    this.engine.cam.updateMatrixWorld(true);
    const eye = this.engine.cam.getWorldPosition((this.eye ||= new T.Vector3()));
    U.uEye.value.copy(eye);
    this.weather.update(dt, eye);
    this.lights.live = this.live();
    this.lights.update(dt, eye, this.player.light);
    this.forest.update(this.engine.cam);
    this.forest.shade(!this.zone || this.lights.moon.shadow.needsUpdate);
    this.vis.update(eye);
    for (const k in this.actors) this.actors[k].update(dt);
    const z = this.zone,
      inn = z ? 1 : 0;
    e.fx.inside = damp(e.fx.inside, inn, 3, dt);
    e.fx.warm = damp(e.fx.warm, z && z.name !== 'cellar' ? 1 : z ? 0.55 : 0, 2.5, dt);
    e.fx.flash = this.weather.flash * (inn ? 0.12 : 0.5) * (settings.flashes ? 1 : 0.2);
    e.render(dt);
  }
  // ---- переходы между меню и игрой
  newGame() {
    this.story.clearSave();
    this.scenes.stopMenu();
    const S = fresh();
    this.story.begin(S);
    this.player.mode = 'cut';
    this.scenes.intro(() => this.play(S));
    this.input.lock();
  }
  continueGame() {
    const S = this.story.read_();
    if (!S) return this.newGame();
    this.scenes.stopMenu();
    this.play(S);
    this.input.lock();
  }
  play(S) {
    this.paused = false;
    this.story.begin(S);
    this.audio?.startWorld();
    this.ui?.hud(true);
    this.engine.fx.fade = 1;
    this.story.run(this.story.fadeIn(1.6));
    this.story.goalNow();
    if (!S.pos) this.story.save(true);
    this.input.capture = true;
  }
  toMenu() {
    this.paused = false;
    this.input.capture = false;
    this.input.unlock();
    if (this.scenes.on && this.scenes.on !== 'menu') this.scenes.end();
    this.audio?.hush();
    this.scenes.startMenu();
    this.ui?.menu(true);
  }
  pause() {
    if (this.paused || this.scenes.menu || this.scenes.on === 'credits') return;
    this.paused = true;
    this.input.unlock();
    this.ui.pause(true);
    this.audio.silence(true);
  }
  resume() {
    this.paused = false;
    this.ui.pause(false);
    this.audio.silence(false);
    this.input.lock();
  }
  openBag() {
    if (this.player.mode !== 'play' || this.cut || this.paused || this.creature.state === 'attack') return;
    this.bagOpen = this.paused = true;
    this.input.unlock();
    this.ui.bag(true);
    this.audio.ui('zip', 0.4);
  }
  closeBag() {
    if (!this.bagOpen) return;
    this.bagOpen = this.paused = false;
    this.ui.bag(false);
    this.input.lock();
  }
  // привязка клавиш к действиям
  bind() {
    const I = this.input,
      on = I.on,
      busy = () => this.paused || this.scenes.menu || this.scenes.on === 'credits';
    on.look = (x, y) => {
      if (busy()) return;
      if (this.inspect.o) this.inspect.look(x, y);
      else if (this.focus.on) this.focus.look(x, y);
      else this.player.look(x, y);
    };
    const act = k => {
      if (busy()) return true;
      return this.inspect.key(k) || this.focus.key(k);
    };
    for (const k of ['forward', 'back', 'left', 'right']) on[k] = () => act(k);
    on.use = () => {
      if (!act('use') && !this.cut) this.interact.use();
    };
    on.torch = () => {
      if (!busy() && !this.cut && (this.player.mode === 'play' || this.player.mode === 'hide') && !this.focus.on) this.player.toggleTorch();
    };
    on.inv = () => {
      if (this.bagOpen) this.closeBag();
      else if (!busy() && !this.inspect.o && !this.focus.on) this.openBag();
    };
    on.pause = () => {
      if (this.bagOpen) return this.closeBag();
      if (this.scenes.menu) return this.ui.sub_ && this.ui.act('back');
      if (this.paused) return this.ui.sub_ ? this.ui.act('back') : this.resume();
      if (this.inspect.o || this.focus.on) {
        act('pause');
        this.escT = performance.now();
        return;
      }
      this.pause();
    };
    on.unlock = () => {
      if (this.paused || this.scenes.menu || this.scenes.on === 'credits' || performance.now() - (this.escT || 0) < 300) return;
      if (this.inspect.o || this.focus.on) {
        this.inspect.close();
        this.focus.close();
        return;
      }
      this.pause();
    };
    on.mouse = e => {
      if (busy()) return;
      if (!I.locked && !I.virtual && !I.nolock) {
        I.lock();
        return;
      }
      if (e.button === 0) on.use();
      else if (e.button === 2) {
        if (this.inspect.o) this.inspect.close();
        else this.focus.close();
      }
    };
    on.key = e => {
      if (e.code === 'Space' && !this.paused) this.scenes.skip();
      if (/^Digit[1-5]$/.test(e.code) && this.focus.on && !this.paused) this.focus.key(e.code.slice(5));
    };
    addEventListener(
      'wheel',
      e => {
        if (!busy()) this.inspect.wheel(Math.sign(e.deltaY));
      },
      { passive: true }
    );
  }
  start() {
    let last = performance.now(),
      acc = 0;
    const step = 1 / 60;
    const loop = now => {
      requestAnimationFrame(loop);
      if (this.manual) return;
      const t0 = performance.now(),
        ms = now - last;
      last = now;
      const dt = Math.min(0.1, ms / 1000) * this.speed;
      if (!this.paused) {
        acc += dt;
        let n = 0;
        while (acc >= step && n++ < 8) {
          this.smooth.before();
          this.player.before();
          this.tick(step);
          this.player.after();
          this.smooth.after();
          acc -= step;
        }
        if (n >= 8) acc = 0;
      }
      const k = acc / step;
      this.smooth.apply(k);
      this.player.between(k);
      this.frame(Math.min(dt, 0.1));
      this.player.restore();
      this.smooth.restore();
      this.engine.adapt(ms, performance.now() - t0);
      this.ui?.fps(ms);
    };
    requestAnimationFrame(loop);
  }
}
