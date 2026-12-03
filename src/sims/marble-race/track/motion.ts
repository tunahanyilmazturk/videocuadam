import type { BodySpec, Q4, V3 } from "./types";

const qMul = (a: Q4, b: Q4): Q4 => {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
};

const axisAngle = (axis: V3, angle: number): Q4 => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};

const easeInOut = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Bir govdenin t anindaki dunya pozu. Fizik ve render ayni fonksiyonu kullanir. */
export const poseAt = (body: BodySpec, t: number): { position: V3; rotation: Q4 } => {
  const m = body.motion;
  if (!m) return { position: body.position, rotation: body.rotation };
  switch (m.type) {
    case "spin": {
      const q = axisAngle(m.axis, m.phase + m.speed * t);
      return { position: body.position, rotation: qMul(q, body.rotation) };
    }
    case "pendulum": {
      const a = m.amplitude * Math.sin((2 * Math.PI * t) / m.period + m.phase);
      return { position: body.position, rotation: qMul(axisAngle(m.axis, a), body.rotation) };
    }
    case "slide": {
      const d = m.amplitude * Math.sin((2 * Math.PI * t) / m.period + m.phase);
      const p = body.position;
      return { position: [p[0] + m.dir[0] * d, p[1] + m.dir[1] * d, p[2] + m.dir[2] * d], rotation: body.rotation };
    }
    case "gate": {
      const k = easeInOut((t - m.openAt) / m.duration) * m.distance;
      const p = body.position;
      return { position: [p[0] + m.dir[0] * k, p[1] + m.dir[1] * k, p[2] + m.dir[2] * k], rotation: body.rotation };
    }
  }
};
