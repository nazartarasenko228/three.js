// Бот для автотеста. Живёт в странице и играет теми же входами, что и человек:
// удерживает клавиши движения, поворачивает взгляд, жмёт E. Игру не «подкручивает».
window.makeBot = (g, opt = {}) => {
  const keys = (g.input.virtual = new Set()),
    log = [],
    P = g.player,
    on = g.input.on,
    render = g.engine.render;
  let ticks = 0,
    game = null;
  const R = (() => {
    let s = (opt.seed || 1) * 7919;
    return () => (s = (s * 48271) % 2147483647) / 2147483647;
  })();
  const say = m => {
    const t = `${(ticks / 3600).toFixed(1)}м ${m}`;
    log.push(t);
    console.log('#' + t);
  };
  class Died extends Error {}
  const S = () => g.S,
    f = () => g.S.flags,
    has = k => g.story.has(k),
    note = k => S().notes.includes(k);
  // ---- время: логика идёт шагами 1/60, кадр считается без рисования
  const step = (sec = 1 / 30) => {
    if (ticks > 3600 * (opt.maxMin || 90)) throw new Error('слишком долго');
    const n = Math.max(1, Math.round(sec * 30));
    for (let i = 0; i < n; i++) {
      g.tick(1 / 60);
      g.tick(1 / 60);
      g.engine.render = () => {};
      g.frame(1 / 30);
      g.engine.render = render;
      ticks += 2;
      opt.each?.(g, ticks);
      if (opt.trace && ticks % (60 * opt.trace) < 2) {
        const c = g.creature;
        say(
          `· ${(performance.now() / 1000).toFixed(1)}с ${P.mode}${g.cut ? ' cut' : ''} ${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)} тварь ${c.state} ${c.active ? c.dist().toFixed(1) : ''} путь ${c.path.length} сон ${g.scenes.on || ''}`
        );
      }
      if (g.S !== game || g.story.dying) {
        const was = game;
        if (was) {
          keys.clear();
          let k = 0;
          g.engine.render = () => {};
          while (g.story.dying && k++ < 900) {
            g.tick(1 / 60);
            g.frame(1 / 60);
          }
          g.engine.render = render;
          game = g.S;
          throw new Died();
        }
        game = g.S;
      }
    }
  };
  const wait = (fn, max = 30) => {
    const t0 = ticks;
    while (!fn()) {
      if (ticks - t0 > max * 60) return false;
      step();
    }
    return true;
  };
  const free = () => wait(() => !g.cut && (P.mode === 'play' || P.mode === 'hide' || g.scenes.on), 60);
  const aim = p => {
    const e = g.engine.cam.position,
      dx = p.x - e.x,
      dy = p.y - e.y,
      dz = p.z - e.z;
    P.yaw = Math.atan2(-dx, -dz);
    P.pitch = Math.max(-1.4, Math.min(1.4, Math.atan2(dy, Math.hypot(dx, dz))));
  };
  const press = k => {
    on[k]?.();
    step();
  };
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  // ---- двери на пути
  const openDoor = d => {
    for (let k = 0; k < 4 && d.t < 0.5; k++) {
      keys.clear();
      free();
      aim(d.pos);
      step(0.1);
      if (g.interact.cur?.id !== 'door_' + d.name) {
        P.yaw += (R() - 0.5) * 0.3;
        keys.add('back');
        step(0.25);
        keys.clear();
        aim(d.pos);
        step(0.1);
      }
      if (g.interact.cur?.id === 'door_' + d.name) press('use');
      wait(() => d.t > 0.7, 2.5);
    }
    return d.t >= 0.5;
  };
  const doorAhead = to => {
    const x = P.pos.x,
      z = P.pos.z,
      vx = to.x - x,
      vz = to.z - z,
      L = Math.hypot(vx, vz) || 1;
    return g.doors.find(d => {
      if (d.t >= 0.5 || (d.name === 'cell' && d.locked) || Math.abs(d.y - P.pos.y) > 0.9) return false;
      const dx = d.c[0] - x,
        dz = d.c[1] - z,
        along = (dx * vx + dz * vz) / L;
      return along > 0 && along < Math.min(1.1, L + 0.3) && Math.abs(dx * vz - dz * vx) / L < 0.6;
    });
  };
  // ---- ходьба по навигационной сетке, но ногами
  const walk = (to, o = {}) => {
    const tol = o.tol ?? 0.25;
    let tries = 0;
    while (tries++ < 7) {
      if (P.pos.x < -4.45 && Math.abs(P.pos.z) < 3.3 && ((P.pos.y > 0.55 && P.pos.y < 3.15) || (P.pos.y < 0.35 && P.pos.y > -2.15))) {
        const up = P.pos.y > 0.45,
          z = up ? (to.y > 2.5 ? -1.1 : 3.7) : to.y < -0.5 ? 3.8 : 0.1;
        let k = 0;
        while (Math.abs(P.pos.z - z) > 0.25 && k++ < 200) {
          P.yaw = Math.atan2(-(-4.92 - P.pos.x) * 0.3, -(z - P.pos.z));
          keys.add('forward');
          step();
        }
        keys.clear();
      }
      const from = g.nav.near(P.pos);
      let path = g.nav.path(from, to);
      if (!path.length) return false;
      const blocked = path.blocked;
      let i = 0,
        best = 1e9,
        still = 0;
      free();
      while (i < path.length) {
        const w = path[i],
          d = flat(P.pos, w);
        if (d < (i === path.length - 1 ? tol : 0.32)) {
          i++;
          best = 1e9;
          still = 0;
          continue;
        }
        const D = doorAhead(w);
        if (D && !openDoor(D)) {
          if (D.locked) return false;
        }
        P.yaw = Math.atan2(-(w.x - P.pos.x), -(w.z - P.pos.z));
        P.pitch *= 0.9;
        keys.add('forward');
        if (o.run || opt.run || f().final) keys.add('run');
        else keys.delete('run');
        step();
        if (d < best - 0.02) {
          best = d;
          still = 0;
        } else if (++still > 40) break;
        if (o.until?.()) {
          keys.clear();
          return true;
        }
      }
      keys.clear();
      if (i >= path.length) {
        if (blocked) {
          const D = g.doors.find(d => d.locked && Math.hypot(d.c[0] - P.pos.x, d.c[1] - P.pos.z) < 2.2);
          if (!D || !S().items.includes(D.locked) || !openDoor(D)) return false;
          continue;
        }
        if (flat(P.pos, to) < tol + 0.35 || o.loose) return true;
      }
      if (o.quietStuck !== true && still > 40)
        say(
          `застрял (${P.mode}${g.cut ? ', cut' : ''}) у ${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)} → ${to.x.toFixed(1)},${to.z.toFixed(1)}`
        );
      if (still > 40) {
        P.yaw += Math.PI + (R() - 0.5) * 2;
        keys.add('forward');
        step(0.5);
        keys.clear();
      }
    }
    return false;
  };
  // ---- подойти к предмету так, чтобы его было видно, и нажать E
  const spots = (id, q, d) => {
    const V = P.pos.constructor,
      o = g.interact.list.get(id),
      out = [];
    const y = q.y > 3.2 ? 3.3 : q.y < 0.1 && Math.abs(q.x) < 5.5 && Math.abs(q.z) < 4.6 ? -2.2 : 0.5,
      lay = g.nav.layerOf(new V(q.x, y, q.z)),
      L = g.nav.L[lay];
    for (let r = 0.45; r < Math.min(d, 1.9); r += 0.25)
      for (let a = 0; a < 16; a++) {
        const x = q.x + Math.cos((a / 16) * 6.283) * r,
          z = q.z + Math.sin((a / 16) * 6.283) * r,
          k = L.idx(x, z);
        if (!L.free(k)) continue;
        const fy = lay === 'out' ? g.terrain.y(x, z) : L.floor(x, z),
          ey = fy + 1.64;
        const clear =
          o.free ||
          g.phys.ray(
            x,
            ey,
            z,
            x + (q.x - x) * 0.96,
            ey + (q.y - ey) * 0.96,
            z + (q.z - z) * 0.96,
            c =>
              c.noSight ||
              c.tag === 'door' ||
              (o.self && c.tag === o.self) ||
              (c.t === 0 ? Math.hypot(q.x - c.x, q.z - c.z) < c.r + 0.12 : g.interact.contains(c, q))
          ) >= 1;
        if (!clear || Math.hypot(r, q.y - ey) > d + 0.2) continue;
        out.push({ p: new V(x, fy, z), s: Math.abs(r - 0.95) + 0.02 * flat(P.pos, { x, z }) });
      }
    return out.sort((a, b) => a.s - b.s);
  };
  // запертая дверь между ботом и целью: подойти и открыть своим ключом
  const unlock = q => {
    const V = P.pos.constructor,
      H = g.house.doors,
      inn = Math.abs(q.x) < 5.5 && Math.abs(q.z) < 4.6;
    if (!inn) return true;
    for (const [d, at, hit] of [
      [H.study, new V(-2.9, 0.45, 0.35), q.y > 0.3 && q.y < 3 && q.x < -0.7 && q.z < -0.6],
      [H.basement, new V(-3.75, 0.45, 0.05), q.y < 0.1],
    ])
      if (hit && d.locked) {
        if (!S().items.includes(d.locked)) return false;
        if (!walk(at)) return false;
        if (!openDoor(d)) {
          say('дверь не открылась: ' + d.name);
          return false;
        }
        step(0.8);
      }
    return true;
  };
  const act = (id, o = {}) => {
    const it = g.interact.list.get(id);
    if (!it) {
      say('нет такого: ' + id);
      return false;
    }
    if (it.on && !it.on()) return false;
    free();
    if (!unlock(g.interact.posOf(it))) return false;
    const list = spots(id, g.interact.posOf(it), it.d);
    if (!list.length) {
      say('не подойти: ' + id);
      return false;
    }
    const pick = [];
    for (const c of list) if (pick.every(p => flat(p.p, c.p) > 0.4)) pick.push(c);
    let went = 0;
    for (const c of pick.slice(0, 7)) {
      if (!walk(c.p, { tol: 0.2 })) {
        if (++went > 3) break;
        continue;
      }
      if (it.on && !it.on()) return false;
      free();
      for (let k = 0; k < 3; k++) {
        aim(g.interact.posOf(it));
        step(0.12);
      }
      if (g.interact.cur?.id === id) {
        press('use');
        step(0.2);
        return true;
      }
      const seen = g.interact.cur?.id;
      if (seen && !o.quiet) say(`вместо ${id} под прицелом ${seen}`);
    }
    say('не вышло: ' + id);
    return false;
  };
  const closeDoc = (flip = true) => {
    if (!g.inspect.o) return;
    step(0.4);
    if (flip && g.inspect.o.back) {
      press('right');
      step(0.9);
    }
    if (g.inspect.o) press('use');
    step(0.2);
  };
  const read = id => act('note_' + id) && (closeDoc(), true);
  const drag = (n, dx, dy) => {
    for (let i = 0; i < n && g.inspect.o; i++) {
      on.look(dx, dy);
      step();
    }
  };
  // ---- шаги прохождения; порядок задаёт сценарий
  const NOTES1 = [
    'kitchen',
    'drawing',
    'flyer',
    'fusenote',
    'photo78',
    'photo81',
    'photo83',
    'photo84',
    'diary',
    'safenote',
    'radiolog',
    'towerlog',
    'egorletter',
    'photocar',
    'tags',
  ];
  const T = {
    hood: {
      done: () => f().hood || f().entered,
      can: () => 1,
      run: () => {
        act('hood');
        wait(() => !g.story.queue?.length, 1);
        step(3);
      },
    },
    enter: {
      done: () => f().entered,
      can: () => 1,
      run: () => {
        walk({
          x: -1.25,
          y: 0.45,
          z: 2.6,
          clone() {
            return new P.pos.constructor(-1.25, 0.45, 2.6);
          },
        });
        step(2);
      },
    },
    clock: {
      done: () => S().done.vo_clock,
      can: () => f().entered,
      run: () => {
        act('clockH');
        step(1);
        act('clockK');
        step(3);
      },
    },
    fuses: {
      done: () => f().power,
      can: () => 1,
      run: () => {
        if (!act('fuses')) return;
        const X = g.puz.fuses,
          O = ['red', 'blue', 'yellow', 'green'];
        step(0.6);
        if (opt.wrong && !T.fuses.w) {
          T.fuses.w = 1;
          press('use');
          wait(() => !g.focus.on, 4);
          step(3);
          return;
        }
        for (const k of ['yellow', 'green', 'blue', 'red']) {
          let n = 0;
          while (O[X.sel] !== k && n++ < 6) {
            press(O.indexOf(k) > X.sel ? 'right' : 'left');
          }
          press('use');
          wait(() => !X.busy, 2);
          step(0.3);
        }
        wait(() => f().power && !g.story.running('power'), 40);
      },
    },
    egor: {
      done: () => f().egor,
      can: () => f().power,
      run: () => {
        if (act('egor')) {
          wait(() => f().egor, 90);
          step(0.5);
        }
      },
    },
    studyKey: { done: () => f().study || S().items.includes('studyKey'), can: () => f().power, run: () => act('studyKey') },
    tape: {
      done: () => f().tape,
      can: () => f().power,
      run: () => {
        if (act('boombox')) wait(() => f().tape, 90);
      },
    },
    matr: {
      done: () => f().matr,
      can: () => f().entered,
      run: () => {
        if (!act('matryoshka')) return;
        step(0.5);
        const M = g.puz.matr;
        for (let k = 0; k < 40 && !M.seen; k++) drag(4, 0, k < 20 ? -14 : 14);
        for (let k = 0; k < 60 && M.op !== 2; k++) {
          if (g.inspect.act && !M.op) press('use');
          step(0.15);
        }
        wait(() => M.op === 2 && g.inspect.act, 5);
        press('use');
        step(0.5);
        if (g.inspect.o) g.inspect.close();
      },
    },
    safe: {
      done: () => has('carkeys'),
      can: () => f().study || S().items.includes('studyKey'),
      run: () => {
        if (!f().safe) {
          if (!act('safe')) return;
          step(0.4);
          const X = g.puz.safe;
          for (const c of [4, 17, 83]) {
            let n = 0;
            while (X.num !== c && n++ < 120) (on[(c - X.num + 100) % 100 < 50 ? 'right' : 'left'](), n % 6 === 0 && step());
            step(0.2);
            press('use');
          }
          step(3);
        }
        act('loot');
        step(1);
      },
    },
    battery: {
      done: () => has('battery'),
      can: () => f().basement || S().items.includes('basementKey'),
      run: () => {
        if (act('battery')) wait(() => has('battery') && !g.cut, 40);
      },
    },
    radio: {
      done: () => f().digits,
      can: () => f().power,
      run: () => {
        if (!act('p305')) return;
        step(0.4);
        const X = g.puz.radio;
        let n = 0;
        while (Math.abs(X.f - 71.8) > 0.06 && n++ < 200) {
          on[X.f < 71.8 ? 'right' : 'left']();
          if (n % 4 === 0) step();
        }
        wait(() => f().digits, 60);
        if (g.focus.on) press('pause');
        step(0.4);
      },
    },
    lock: {
      done: () => f().well,
      can: () => f().digits || opt.knows,
      run: () => {
        if (!act('lock')) return;
        step(0.4);
        const X = g.puz.padlock;
        for (let i = 0; i < 3; i++) {
          let n = 0;
          while (X.sel !== i && n++ < 4) press(X.sel < i ? 'right' : 'left');
          n = 0;
          while (X.n[i] !== [4, 1, 9][i] && n++ < 12) press('forward');
        }
        press('use');
        step(1);
        if (g.focus.on) press('pause');
      },
    },
    canister: {
      done: () => has('canister'),
      can: () => f().well,
      run: () => {
        if (!f().winch) {
          if (act('winch')) wait(() => f().winch && !g.cut, 15);
        }
        act('can');
        wait(() => g.inspect.o, 20);
        closeDoc();
        step(0.5);
      },
    },
    ask: {
      done: () => f().lera,
      can: () => opt.lera && has('battery') && f().egor && S().ev.length >= 4 && S().ev.includes('apple'),
      run: () => {
        if (!act('door_cell')) return;
        if (!wait(() => g.story.asking, 60)) return;
        const go = id => {
          const A = g.story.asking,
            i = A.findIndex(a => a.id === id);
          let n = 0;
          while (g.story.sel !== i && n++ < 8) press(g.story.sel < i ? 'back' : 'forward');
          press('use');
        };
        if (!S().done.proved) {
          go('apple');
          wait(() => g.story.asking, 40);
        }
        go('open');
        wait(() => f().lera && !g.cut, 60);
        step(1);
      },
    },
    cellLook: {
      done: () => f().cellSeen,
      can: () => opt.look && f().basement,
      run: () => {
        if (act('door_cell')) {
          wait(() => g.story.asking, 60);
          press('pause');
          step(0.5);
        }
      },
    },
    inBattery: {
      done: () => f().in_battery,
      can: () => S().items.includes('battery') && ready3(),
      run: () => {
        act('hood');
        wait(() => f().in_battery && !g.cut, 12);
      },
    },
    inFuel: {
      done: () => f().in_canister,
      can: () => S().items.includes('canister') && ready3(),
      run: () => {
        act('tank');
        wait(() => f().in_canister && !g.cut, 12);
      },
    },
    drive: {
      done: () => !!g.scenes.on,
      can: () => g.story.ready() && ready3(),
      run: () => {
        act('car');
        step(0.3);
      },
    },
  };
  const ready3 = () => ['carkeys', 'battery', 'canister'].every(k => has(k)) && (!opt.lera || f().lera);
  for (const id of NOTES1) {
    const need = { photocar: () => f().photocar && !g.set.paper.photocar.userData.hidden, tags: () => f().safe };
    T['n_' + id] = {
      note: 1,
      done: () => note(id),
      can: () => f().entered && !g.set.paper[id]?.userData.hidden && (need[id] ? need[id]() : 1),
      run: () => {
        if (id === 'tags') {
          if (act('bunch')) closeDoc();
        } else read(id);
      },
    };
  }
  const reach = { n_diary: 'study', n_safenote: 'study', n_radiolog: 'study', n_photo84: 'study', n_egorletter: 'basement' };
  const usable = k => {
    const t = T[k];
    if (t.done() || !t.can()) return false;
    const r = reach[k];
    if (r === 'study' && !(f().study || S().items.includes('studyKey'))) return false;
    if (r === 'basement' && !(f().basement || S().items.includes('basementKey'))) return false;
    return true;
  };
  // ---- убежать и спрятаться, если Существо погналось

  // письмо Леры лежит в сумке с самого начала; улика на обороте
  T.letter = {
    done: () => S().ev.includes('apple'),
    can: () => f().entered,
    run: () => {
      free();
      press('inv');
      const b = [...document.querySelectorAll('#bag button')].find(x => /Письмо Леры/.test(x.textContent));
      if (!b) {
        say('письма нет в сумке');
        press('inv');
        return;
      }
      b.click();
      closeDoc();
      step(0.3);
      if (g.bagOpen) press('inv');
    },
  };
  const play = order => {
    const fails = {};
    let deaths = 0,
      guard = 0;
    step(0.5);
    while (!g.scenes.on && guard++ < 400) {
      let k = order.find(usable);
      if (opt.shuffle) {
        const u = Object.keys(T)
          .filter(usable)
          .filter(x => (fails[x] || 0) < 3 && !(T[x].note && R() < 0.4));
        if (u.length) k = u[(R() * u.length) | 0];
      } else k = order.find(x => usable(x) && (fails[x] || 0) < 4);
      if (!k) {
        const left = order.filter(x => !T[x].done());
        say('дальше некуда: ' + left.join(','));
        break;
      }
      try {
        T[k].run();
        if (T[k].done()) say('+ ' + k);
        else {
          fails[k] = (fails[k] || 0) + 1;
          say(`− ${k} (${fails[k]})`);
          if (fails[k] >= 4 && !T[k].note) break;
        }
      } catch (e) {
        if (!(e instanceof Died)) {
          say('ОШИБКА ' + k + ': ' + String(e.stack || e).slice(0, 400));
          break;
        }
        deaths++;
        keys.clear();
        say(`смерть ${deaths} на шаге ${k}`);
        if (deaths > (opt.maxDeaths ?? 25)) break;
        try {
          step(0.6);
        } catch {
          /* ещё раз */
        }
      }
    }
    if (g.scenes.on) {
      const t0 = ticks;
      try {
        while (!g.scenes.ended && ticks - t0 < 60 * 240) step();
      } catch (e) {
        say('ОШИБКА финал: ' + String(e.stack || e).slice(0, 300));
      }
    }
    return { end: g.scenes.ended || null, min: +(ticks / 3600).toFixed(1), deaths, ev: S().ev, notes: S().notes.length, log };
  };
  game = g.S;
  g.director.hold = opt.ai ? 0 : 1;
  return {
    play,
    act,
    walk,
    step,
    wait,
    T,
    log,
    keys,
    read,
    get min() {
      return ticks / 3600;
    },
  };
};
