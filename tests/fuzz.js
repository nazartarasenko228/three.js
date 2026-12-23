// Проверка столкновений: случайная ходьба, бег, приседания и хлопанье дверьми по всей карте.
// Ошибки: тело вошло в стену или предмет, провалилось под пол, застряло без выхода.
window.fuzz = (g, { seed = 1, minutes = 20, legs = 25 } = {}) => {
  let s = seed * 7919;
  const R = () => (s = (s * 48271) % 2147483647) / 2147483647,
    P = g.player,
    keys = (g.input.virtual = new Set()),
    bad = [],
    dt = 1 / 60;
  g.scenes.stopMenu();
  const st = g.S;
  Object.assign(st.flags, { power: true, entered: true, study: true, basement: true, chairs: R() < 0.5 });
  g.story.begin(st);
  g.set.sync(st);
  g.nav.ground();
  for (const d of g.doors) d.locked = null;
  const layers = Object.values(g.nav.L),
    spots = layers.map(L => [...L.ok.keys()].filter(k => L.ok[k] && L.cz(k) < 75.5 && L.cz(k) > -79.5 && Math.abs(L.cx(k)) < 46.5).map(k => [L, k]));
  const where = () => `${P.pos.x.toFixed(2)}, ${P.pos.y.toFixed(2)}, ${P.pos.z.toFixed(2)}`,
    tick = () => {
      P.tick(dt, g.input);
      for (const d of g.doors) d.update(dt);
    };
  const note = (kind, what) => {
    const t = `${kind} у ${where()}${what ? ' — ' + what : ''}`;
    if (bad.length < 40) bad.push(t);
  };
  const escape = () => {
    for (let k = 0; k < 16; k++) {
      const a = { x: P.pos.x, z: P.pos.z };
      P.yaw = (k * Math.PI) / 8;
      keys.clear();
      keys.add('forward');
      for (let i = 0; i < 50; i++) tick();
      if (Math.hypot(P.pos.x - a.x, P.pos.z - a.z) > 0.35) return true;
    }
    return false;
  };
  let walked = 0,
    steps = 0,
    doors = 0;
  const N = Math.round((minutes * 3600) / legs);
  for (let leg = 0; leg < legs; leg++) {
    const pool = spots[leg % spots.length],
      [L, k] = pool[Math.floor(R() * pool.length)],
      x = L.cx(k),
      z = L.cz(k);
    const y = L.name === 'out' ? g.phys.floorAt(x, z, g.terrain.y(x, z) + 0.3).y : L.name === 'base' ? -2.25 : L.name === 'attic' ? 3.25 : 0.45;
    P.teleport(x, y, z, R() * 6.28, 0);
    P.mode = 'play';
    let turn = 0,
      box = [x, x, z, z],
      t0 = 0;
    for (let i = 0; i < N; i++) {
      if (--turn <= 0) {
        turn = 20 + R() * 110;
        P.yaw += (R() - 0.5) * (R() < 0.3 ? 6 : 2.2);
        keys.clear();
        keys.add(R() < 0.9 ? 'forward' : 'back');
        if (R() < 0.3) keys.add(R() < 0.5 ? 'left' : 'right');
        if (R() < 0.35) keys.add('run');
        else if (R() < 0.15) keys.add('crouch');
        if (R() < 0.5) {
          const d = g.doors.find(q => Math.abs(q.y - P.pos.y) < 1 && Math.hypot(q.c[0] - P.pos.x, q.c[1] - P.pos.z) < 1.7);
          if (d) {
            d.swing(d.t > 0.5 ? 0 : 1, 5, true);
            doors++;
          }
        }
      }
      const ox = P.pos.x,
        oy = P.pos.y,
        oz = P.pos.z;
      tick();
      steps++;
      const p = P.pos,
        m = Math.hypot(p.x - ox, p.z - oz);
      walked += m;
      if (m > 0.32) note('рывок', m.toFixed(2) + ' м за шаг');
      const c = g.phys.blocked(p.x, p.z, p.y, 0.12, 1.0, 0.42);
      if (c && !(c.tag === 'door' && Math.abs(c.door.a - c.door.t) > 0.01)) {
        note('внутри', c.tag);
        break;
      }
      const fl = g.phys.floorAt(p.x, p.z, p.y + 0.1).y;
      if (p.y < fl - 0.05 || !isFinite(p.y) || p.y < oy - 0.5) {
        note('пол', `высота пола ${fl.toFixed(2)}`);
        break;
      }
      box = [Math.min(box[0], p.x), Math.max(box[1], p.x), Math.min(box[2], p.z), Math.max(box[3], p.z)];
      if (++t0 > 720) {
        if (box[1] - box[0] < 0.3 && box[3] - box[2] < 0.3 && !escape()) {
          note('застрял');
          break;
        }
        t0 = 0;
        box = [p.x, p.x, p.z, p.z];
      }
    }
  }
  return { bad, walked: Math.round(walked), minutes: Math.round(steps / 3600), doors };
};
