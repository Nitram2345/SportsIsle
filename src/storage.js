// localStorage wrapper. Every access may throw (private mode, quota) -> game runs without saving.
const SAVE = 'si.save', MAPS = 'si.maps', LEVELS = 'si.levels', PROGRESS = 'si.progress';

const read = (k, fallback) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const saveGame = state => write(SAVE, state);
export const loadGame = () => read(SAVE, null);
export const clearGame = () => { try { localStorage.removeItem(SAVE); } catch { /* ignore */ } };

// Local maps are stored in file format, keyed by id.
export const listLocalMaps = () => Object.values(read(MAPS, {}));
export function saveLocalMap(json) { const all = read(MAPS, {}); all[json.id] = json; return write(MAPS, all); }
export function deleteLocalMap(id) { const all = read(MAPS, {}); delete all[id]; write(MAPS, all); }

// Own levels (file format, keyed by id); never mixed with maps.
export const listLocalLevels = () => Object.values(read(LEVELS, {}));
export function saveLocalLevel(json) { const all = read(LEVELS, {}); all[json.id] = json; return write(LEVELS, all); }
export function deleteLocalLevel(id) { const all = read(LEVELS, {}); delete all[id]; write(LEVELS, all); }

// Campaign progress: { [progressKey]: bestStars }
export const loadProgress = () => read(PROGRESS, {});
export function saveStars(key, stars) { const all = read(PROGRESS, {}); if (stars > (all[key] ?? 0)) { all[key] = stars; write(PROGRESS, all); } }
