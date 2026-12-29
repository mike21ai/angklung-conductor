// Matches a canvas to its size on the page and clears it.
export function fitCanvas(canvas) {
  const density = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const width = Math.floor(w * density);
  const height = Math.floor(h * density);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const g = canvas.getContext('2d');
  g.setTransform(density, 0, 0, density, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}
