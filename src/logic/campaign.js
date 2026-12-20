// Campaign unlocking. keys = progress keys in campaign order, progress = { key: bestStars }.
export const levelStatus = (keys, progress) => keys.map((key, i) => {
  const stars = progress[key] ?? 0;
  return { key, stars, open: i === 0 || stars > 0 || (progress[keys[i - 1]] ?? 0) > 0 };
});

export const firstUnsolved = (keys, progress) => keys.findIndex(k => !(progress[k] > 0));
