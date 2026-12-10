const fs = require('fs');
const { createCanvas } = require('canvas');

function drawIcon(ctx, size) {
  const margin = size * 0.1;
  const innerSize = size - margin * 2;
  
  // Fondo verde redondeado
  const radius = size * 0.15;
  ctx.fillStyle = '#1f7a4d';
  ctx.beginPath();
  ctx.roundRect(margin, margin, innerSize, innerSize, radius);
  ctx.fill();
  
  // "PDF" texto
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${size * 0.35}px Arial`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PDF', size / 2, size / 2 - size * 0.1);
  
  // Flecha hacia abajo
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.06;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const cx = size / 2;
  const cy = size / 2 + size * 0.15;
  const arrowSize = size * 0.15;
  ctx.moveTo(cx, cy - arrowSize);
  ctx.lineTo(cx, cy + arrowSize);
  ctx.moveTo(cx - arrowSize, cy);
  ctx.lineTo(cx, cy + arrowSize);
  ctx.moveTo(cx + arrowSize, cy);
  ctx.lineTo(cx, cy + arrowSize);
  ctx.stroke();
  
  // "XL" pequeño
  ctx.font = `bold ${size * 0.2}px Arial`;
  ctx.fillText('XL', size / 2, size / 2 + size * 0.28);
}

const sizes = [16, 24, 32, 48, 64, 128, 256];
const pngBuffers = [];

for (const size of sizes) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  drawIcon(ctx, size);
  pngBuffers.push(canvas.toBuffer('image/png'));
  fs.writeFileSync(`build-resources/icon-${size}.png`, pngBuffers[pngBuffers.length - 1]);
  console.log(`Generado: icon-${size}.png`);
}

// Crear ICO con múltiples tamaños
// Formato ICO: header (6) + dir entries (16 cada uno) + image data
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);   // Reserved
icoHeader.writeUInt16LE(1, 2);   // Type: ICO
icoHeader.writeUInt16LE(sizes.length, 4); // Count

let offset = 6 + sizes.length * 16;
const dirEntries = [];
const imageDataBuffers = [];

for (let i = 0; i < sizes.length; i++) {
  const size = sizes[i];
  const png = pngBuffers[i];
  
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size === 256 ? 0 : size, 0);  // Width (0 = 256)
  entry.writeUInt8(size === 256 ? 0 : size, 1);  // Height (0 = 256)
  entry.writeUInt8(0, 2);                         // Colors
  entry.writeUInt8(0, 3);                         // Reserved
  entry.writeUInt16LE(1, 4);                      // Planes
  entry.writeUInt16LE(32, 6);                     // BitCount
  entry.writeUInt32LE(png.length, 8);             // Size
  entry.writeUInt32LE(offset, 12);                // Offset
  
  dirEntries.push(entry);
  imageDataBuffers.push(png);
  offset += png.length;
}

const ico = Buffer.concat([icoHeader, ...dirEntries, ...imageDataBuffers]);
fs.writeFileSync('build-resources/icon.ico', ico);
console.log('Icono ICO multi-tamaño creado: build-resources/icon.ico');