import * as THREE from 'three';

/**
 * Simplified continent polygons in [lng, lat] degrees for crisp procedural Earth rendering.
 * Avoids external image CDN or tile server dependencies.
 */
const CONTINENT_POLYGONS: Array<Array<[number, number]>> = [
  // North America
  [
    [-168, 66], [-152, 70], [-132, 69], [-115, 68], [-94, 70], [-80, 63],
    [-64, 58], [-55, 51], [-66, 44], [-75, 36], [-81, 25], [-89, 21],
    [-84, 10], [-78, 8], [-86, 12], [-96, 16], [-105, 20], [-112, 28],
    [-118, 33], [-124, 42], [-125, 50], [-138, 59], [-156, 58], [-164, 62],
  ],
  // Greenland
  [
    [-54, 60], [-42, 60], [-22, 70], [-18, 81], [-48, 82], [-66, 76], [-56, 68],
  ],
  // South America
  [
    [-78, 10], [-70, 12], [-61, 10], [-50, 1], [-35, -6], [-38, -15],
    [-44, -23], [-53, -34], [-63, -41], [-67, -54], [-74, -52], [-73, -41],
    [-71, -30], [-70, -18], [-77, -12], [-81, -5], [-79, 2],
  ],
  // Europe
  [
    [-9, 37], [-9, 43], [-2, 44], [-5, 48], [2, 51], [8, 54], [10, 58],
    [5, 61], [15, 69], [28, 71], [42, 68], [58, 68], [60, 55], [46, 46],
    [38, 45], [29, 41], [23, 37], [16, 38], [12, 44], [5, 43], [0, 39], [-5, 36],
  ],
  // UK & Ireland
  [[-6, 50], [1, 51], [-2, 58], [-6, 57], [-10, 53]],
  // Africa
  [
    [-17, 15], [-16, 28], [-6, 36], [10, 37], [15, 32], [25, 32], [33, 31],
    [39, 20], [43, 12], [51, 12], [49, 4], [41, -3], [40, -15], [35, -24],
    [28, -33], [18, -35], [14, -22], [12, -12], [9, 4], [2, 6], [-8, 5], [-15, 11],
  ],
  // Madagascar
  [[44, -25], [49, -15], [50, -13], [47, -23]],
  // Asia (including Middle East, India, SE Asia, East Asia, Siberia)
  [
    [28, 41], [36, 36], [35, 30], [43, 13], [55, 22], [60, 25], [68, 24],
    [73, 18], [77, 8], [80, 14], [86, 20], [91, 22], [96, 16], [100, 12],
    [104, 2], [105, 10], [109, 14], [108, 21], [116, 23], [121, 31], [120, 38],
    [126, 39], [131, 43], [141, 53], [155, 58], [170, 64], [178, 67], [160, 71],
    [130, 73], [104, 77], [78, 73], [60, 69], [58, 55], [46, 46], [38, 45],
  ],
  // Japan
  [[130, 32], [136, 34], [141, 38], [145, 44], [140, 42], [135, 36]],
  // Indonesia / Maritime SE Asia
  [[96, 5], [105, -6], [114, -8], [119, -2], [115, 4], [104, 1]],
  // Australia
  [
    [114, -22], [123, -16], [131, -12], [137, -15], [142, -11], [149, -20],
    [153, -28], [150, -37], [141, -38], [135, -34], [125, -33], [115, -34],
  ],
  // New Zealand
  [[167, -46], [173, -41], [178, -37], [174, -35], [170, -43]],
];

/**
 * Builds a high-resolution procedural midnight-navy & cyan Earth texture.
 */
export function createMultiverseEarthTexture(): THREE.CanvasTexture {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  // Deep midnight ocean gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, '#040e24');
  oceanGrad.addColorStop(0.5, '#071c3d');
  oceanGrad.addColorStop(1, '#040e24');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle lat/lng holographic grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
  ctx.lineWidth = 1;
  for (let lng = -165; lng <= 180; lng += 15) {
    const x = ((lng + 180) / 360) * width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Equator subtle accent
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  // Continents
  for (const poly of CONTINENT_POLYGONS) {
    ctx.beginPath();
    poly.forEach(([lng, lat], idx) => {
      const x = ((lng + 180) / 360) * width;
      const y = ((90 - lat) / 180) * height;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();

    ctx.fillStyle = '#102d54';
    ctx.fill();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
