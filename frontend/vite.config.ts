import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const here = (file: string) => fileURLToPath(new URL(file, import.meta.url))

export default defineConfig({
  base: '/build/v2board/',
  publicDir: false,
  build: {
    outDir: here('../public/build/v2board'),
    // Older files may still be referenced by an open page.
    emptyOutDir: false,
    manifest: 'manifest.json',
    rolldownOptions: {
      input: { admin: here('src/admin/main.tsx'), user: here('src/user/main.tsx') },
      preserveEntrySignatures: 'strict',
      output: {
        entryFileNames: '[name]/main-[hash].js',
        chunkFileNames: 'shared/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'] },
})
