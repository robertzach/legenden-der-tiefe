// Reine Rechnungen für die Schnur und das gezogene Boot, ohne 3D-Bibliothek.
// Winkel 0 blickt nach -z, positive Winkel drehen nach rechts (+x).

const naehern = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const kurz = (w) => Math.atan2(Math.sin(w), Math.cos(w));
const LUFT = 0.05;

/**
 * Höhen der Schnur an n+1 Punkten von a nach b. Liegt etwas im Weg (Steg, Bug, Reling), spannt sie sich darüber.
 * hindernis(x, z) liefert die Oberkante an dieser Stelle oder -Infinity.
 */
export function schnurHoehen(a, b, durchhang, hindernis, n = 48) {
  const noetig = [];
  for (let i = 0; i <= n; i++) noetig.push(hindernis(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n) + LUFT);
  // Obere Hülle: so liegt eine gespannte Schnur über den Kanten
  const huelle = [[0, a.y]];
  for (let i = 1; i <= n; i++) {
    const y = i === n ? b.y : noetig[i];
    if (y === -Infinity) continue;
    while (huelle.length > 1) {
      const [p, q] = huelle.slice(-2);
      if ((q[1] - p[1]) * (i - p[0]) > (y - p[1]) * (q[0] - p[0])) break;
      huelle.pop();
    }
    huelle.push([i, y]);
  }
  const haengt = huelle.length === 2 ? durchhang : 0;
  const hoehen = [a.y];
  for (let i = 1, k = 1; i <= n; i++) {
    while (huelle[k][0] < i) k++;
    const [p, q] = [huelle[k - 1], huelle[k]];
    const y = p[1] + ((q[1] - p[1]) * (i - p[0])) / (q[0] - p[0]) - Math.sin((i / n) * Math.PI) * haengt;
    hoehen.push(i === n ? b.y : Math.max(y, noetig[i]));
  }
  return hoehen;
}

/** Wie schnell ein Fisch das Boot zieht, in Metern pro Sekunde. */
export function zugkraft(kg, boot, flucht, spannung) {
  const traege = { ruderboot: 1, motorboot: 0.9, hochseeboot: 0.75 }[boot];
  return Math.min(2.6, 0.35 + Math.sqrt(kg) * 0.13) * traege * (flucht ? 1.5 : 0.9) * (0.6 + Math.min(1, spannung) * 0.5);
}

/** Bewegt das Boot zum Fisch und dreht den Bug mit. frei(x, z): ist dort tiefes Wasser? */
export function ziehen(boot, winkel, kraft, frei, dt) {
  boot.v = naehern(boot.v, kraft, 1.1, dt);
  boot.w += kurz(winkel - boot.w) * (1 - Math.exp(-0.35 * (0.4 + boot.v) * dt));
  const dx = Math.sin(winkel), dz = -Math.cos(winkel);
  if (!frei(boot.x + dx * 4, boot.z + dz * 4)) {
    boot.v = naehern(boot.v, 0, 4, dt);
    return;
  }
  boot.x += dx * boot.v * dt;
  boot.z += dz * boot.v * dt;
}

/** Ab der halben erlaubten Entfernung vom Platz schwimmt der Fisch einen Bogen zurück. */
export function lenken(winkel, boot, radius, dt) {
  const weit = Math.hypot(boot.x, boot.z) / radius;
  if (weit < 0.5) return winkel;
  return winkel + kurz(Math.atan2(-boot.x, boot.z) - winkel) * (1 - Math.exp(-(weit - 0.5) * 0.7 * dt));
}

/**
 * Wie weit es von (x, z) in Richtung `winkel` ins Wasser geht: ab dem ersten freien Punkt hinter `min`
 * bis höchstens `weite`. Liegt dort gar kein Wasser, kommt `min` zurück.
 */
export function wasserweite(x, z, winkel, min, weite, frei) {
  const ist = (d) => frei(x + Math.sin(winkel) * d, z - Math.cos(winkel) * d);
  let d = min;
  while (d <= weite && !ist(d)) d += 0.5;
  if (d > weite) return ist(weite) ? weite : min;
  let gut = d;
  for (d += 0.5; d <= weite; d += 0.5) {
    if (!ist(d)) return gut;
    gut = d;
  }
  return ist(weite) ? weite : gut;
}

/**
 * Gehen am Ufer: vor (-1..1) geht in Blickrichtung, dreh (-1..1) dreht. darf(x, z) sagt, ob man dort stehen kann.
 * Wo es nicht weitergeht, rutscht man an der Kante entlang.
 */
export function gehen(lage, { vor = 0, dreh = 0 }, dt, darf) {
  lage.w += dreh * 1.9 * dt;
  const s = vor * (vor > 0 ? 1.8 : 1.1) * dt;
  if (!s) return false;
  const dx = Math.sin(lage.w) * s, dz = -Math.cos(lage.w) * s;
  for (const [x, z] of [[dx, dz], [dx, 0], [0, dz]]) {
    if ((x || z) && darf(lage.x + x, lage.z + z)) {
      lage.x += x;
      lage.z += z;
      return true;
    }
  }
  return false;
}
