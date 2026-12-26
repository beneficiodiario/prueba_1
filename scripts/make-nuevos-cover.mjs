// Composite nuevos-proyectos-cover.webp from pocket + cambria
import sharp from 'sharp'

const PUB = 'public'
const W = 1600
const H = 600

const pocket = await sharp(`${PUB}/pocket-cover.webp`)
  .resize(W / 2, H, { fit: 'cover', position: 'center' })
  .toBuffer()

const cambria = await sharp(`${PUB}/cambria-cover.webp`)
  .resize(W / 2, H, { fit: 'cover', position: 'center' })
  .toBuffer()

const overlay = Buffer.from(`
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="split" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0.48" stop-color="#000" stop-opacity="0"/>
      <stop offset="0.5"  stop-color="#000" stop-opacity="0.55"/>
      <stop offset="0.52" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#split)"/>
</svg>`)

await sharp({
  create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } },
})
  .composite([
    { input: pocket, left: 0, top: 0 },
    { input: cambria, left: W / 2, top: 0 },
    { input: overlay, left: 0, top: 0 },
  ])
  .webp({ quality: 86 })
  .toFile(`${PUB}/nuevos-proyectos-cover.webp`)

console.log('done')
