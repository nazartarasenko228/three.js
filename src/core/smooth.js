// Логика идёт шагами по 1/60 с, а экран может обновляться 144 раза в секунду. Между шагами положение считается
// промежуточным, поэтому ходьба, двери и персонажи движутся ровно на любой частоте.
import { Vector3 } from 'three';
import { wrapAngle } from './util.js';

export class Smooth {
  constructor() {
    this.list = [];
  }
  // o — объект сцены; двигается его положение и поворот вокруг вертикали
  add(o) {
    this.list.push({ o, p0: new Vector3(), p1: new Vector3(), a0: 0, a1: 0, on: false });
    return this;
  }
  // перед шагом логики: запомнить, где всё стояло
  before() {
    for (const s of this.list) {
      s.p0.copy(s.o.position);
      s.a0 = s.o.rotation.y;
    }
  }
  // после шага: запомнить, куда всё приехало
  after() {
    for (const s of this.list) {
      s.p1.copy(s.o.position);
      s.a1 = s.o.rotation.y;
    }
  }
  // перед рисованием: k — доля следующего шага, которая уже прошла
  apply(k) {
    for (const s of this.list) {
      const { o, p0, p1 } = s,
        da = wrapAngle(s.a1 - s.a0),
        d = p0.distanceToSquared(p1);
      // большой скачок — это перестановка, а не движение; то, что с тех пор передвинула сцена, не трогаем
      s.on = o.visible && (d > 1e-10 || Math.abs(da) > 1e-5) && d < 0.36 && Math.abs(da) < 0.8 && o.position.equals(p1) && o.rotation.y === s.a1;
      if (!s.on) continue;
      o.position.lerpVectors(p0, p1, k);
      o.rotation.y = s.a0 + da * k;
    }
  }
  restore() {
    for (const s of this.list)
      if (s.on) {
        s.o.position.copy(s.p1);
        s.o.rotation.y = s.a1;
        s.on = false;
      }
  }
}
