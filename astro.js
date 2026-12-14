'use strict';
// 太陽と月の位置（簡易天文計算）。ゲームをプレイしている現在時刻で計算する。
// 戻り値は地球中心・地球固定座標（x: 経度0°, y: 東経90°, z: 北極）の単位ベクトル。
(() => {
  const RAD = Math.PI / 180;
  const daysJ2000 = (date) => date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  // グリニッジ恒星時
  const gmst = (d) => ((((280.46061837 + 360.98564736629 * d) % 360) + 360) % 360) * RAD;

  function sunRaDec(d) {
    const g = (357.529 + 0.98560028 * d) * RAD;
    const q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
    const e = (23.439 - 0.00000036 * d) * RAD;
    return { ra: Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec: Math.asin(Math.sin(e) * Math.sin(L)) };
  }
  function moonRaDec(d) {
    const L = (218.316 + 13.176396 * d) * RAD;
    const M = (134.963 + 13.064993 * d) * RAD;
    const F = (93.272 + 13.229350 * d) * RAD;
    const lon = L + 6.289 * RAD * Math.sin(M);
    const lat = 5.128 * RAD * Math.sin(F);
    const e = 23.4397 * RAD;
    return {
      ra: Math.atan2(Math.sin(lon) * Math.cos(e) - Math.tan(lat) * Math.sin(e), Math.cos(lon)),
      dec: Math.asin(Math.sin(lat) * Math.cos(e) + Math.cos(lat) * Math.sin(e) * Math.sin(lon)),
    };
  }
  function toEcef({ ra, dec }, gm) {
    const lon = ra - gm;
    return [Math.cos(dec) * Math.cos(lon), Math.cos(dec) * Math.sin(lon), Math.sin(dec)];
  }
  function at(date) {
    const d = daysJ2000(date), gm = gmst(d);
    const sun = toEcef(sunRaDec(d), gm), moon = toEcef(moonRaDec(d), gm);
    // 月齢（0=新月, 0.5=満月）
    const el = Math.acos(Math.max(-1, Math.min(1, sun[0] * moon[0] + sun[1] * moon[1] + sun[2] * moon[2])));
    return { sun, moon, phase: el / Math.PI };
  }
  window.Astro = { at };
})();
