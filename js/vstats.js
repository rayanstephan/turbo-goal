// Vehicle handling. "fair" uses BASE for everyone; "different" applies each vehicle's own numbers.
export const BASE = {
  mass: 180, rad: 1.0, half: [1.4, 0.72, 2.15],
  accel: 34, maxSpeed: 46, brake: 80, coast: 7, boostAccel: 34, boostMax: 76,
  turnLow: 3.1, turnHigh: 1.35, grip: 1,
  jump: 10.5, jumpHold: 46, dj: 10.5, flip: 18, air: 1, grav: 1,
};

export const VEHICLES = {
  racer:   { name: 'Racer',         desc: 'Balanced all-rounder', mod: {} },
  cruiser: { name: 'LandCruiser 105', desc: 'Tough 4x4: heavy, grippy, hits hard', mod: { mass: 240, half: [1.45, 0.95, 2.5], rad: 1.05, accel: 31, maxSpeed: 45, turnLow: 2.8, turnHigh: 1.25, jump: 10, dj: 10, grip: 1.08 } },
  kart:    { name: 'Go-Kart',       desc: 'Small, quick, turns sharp', mod: { mass: 140, half: [1.2, 0.6, 1.8], accel: 40, maxSpeed: 47, turnLow: 3.5, turnHigh: 1.6, boostMax: 74 } },
  bus:     { name: 'School Bus',    desc: 'Heavy, hits hard, low jump', mod: { mass: 360, half: [1.6, 1.0, 3.0], rad: 1.15, accel: 27, maxSpeed: 43, turnLow: 2.5, turnHigh: 1.1, jump: 8.5, dj: 8.5, flip: 15, air: 0.75, boostMax: 74 } },
  plane:   { name: 'Stunt Plane',   desc: 'Light, jumps high, floats', mod: { mass: 130, accel: 31, maxSpeed: 44, jump: 13, dj: 13, air: 1.25, grav: 0.72, boostMax: 78 } },
  monster: { name: 'Monster Truck', desc: 'Big jumps, big hits', mod: { mass: 260, half: [1.6, 0.9, 2.3], rad: 1.1, accel: 31, maxSpeed: 45, jump: 12.5, dj: 11.5, turnLow: 2.8 } },
  ufo:     { name: 'Hover UFO',     desc: 'Slippery and agile in the air', mod: { mass: 160, half: [1.6, 0.6, 1.6], grip: 0.7, air: 1.35, turnLow: 3.4, turnHigh: 1.7, grav: 0.85 } },
};

export function statsFor(type, handling) {
  const s = { ...BASE, half: [...BASE.half] };
  if (handling === 'different') {
    const m = (VEHICLES[type] || VEHICLES.racer).mod;
    Object.assign(s, m);
    if (m.half) s.half = [...m.half];
  }
  return s;
}

export const ITEMS = {
  boost:     { name: 'Speed Boost', color: '#ff4d4d' },
  banana:    { name: 'Banana Slick', color: '#ffd23f' },
  shell:     { name: 'Homing Shell', color: '#e53935' },
  magnet:    { name: 'Ball Magnet', color: '#9c27b0' },
  giant:     { name: 'Giant Ball', color: '#ff9800' },
  freeze:    { name: 'Freeze Ray', color: '#4fc3f7' },
  shrink:    { name: 'Goal Shrink', color: '#8bc34a' },
  shield:    { name: 'Shield', color: '#29b6f6' },
  jump:      { name: 'Super Jump', color: '#66bb6a' },
  lightning: { name: 'Lightning', color: '#ffee58' },
};
export const ITEM_IDS = Object.keys(ITEMS);

export const TEAM_COLORS = ['#2f7bff', '#ff7a1a', '#25c26e', '#b44dff'];
export const TEAM_NAMES = ['Blue', 'Orange', 'Green', 'Purple'];
export const FFA_COLORS = ['#e53935', '#2f7bff', '#ffcc00', '#25c26e', '#ff7a1a', '#b44dff', '#00bcd4', '#ff4fa3'];
