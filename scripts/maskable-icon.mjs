// Android may crop the home-screen icon to a circle, so its "maskable" PNG comes from a compact
// layout (pwa-maskable.svg) whose cat and word stay inside the central 80% circle, instead of
// from public/logo.svg. Run by `npm run icons`, after the generator.
import sharp from 'sharp'

await sharp('pwa-maskable.svg').resize(512, 512).png().toFile('public/maskable-icon-512x512.png')
console.log('public/maskable-icon-512x512.png from pwa-maskable.svg')
