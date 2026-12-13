import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Generates the PNG icons iOS and the manifest need from public/logo.svg:
//   npm run icons
// The logo is already a full square with its own margins, so no extra padding. The maskable
// (Android) PNG is then replaced from the compact pwa-maskable.svg by scripts/maskable-icon.mjs.
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    maskable: { ...minimal2023Preset.maskable, padding: 0 },
    apple: { ...minimal2023Preset.apple, padding: 0 },
  },
  images: ['public/logo.svg'],
})
