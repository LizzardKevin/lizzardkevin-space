import { fileURLToPath, URL } from 'node:url'
import { readdirSync, rmSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { isRuntimePublicAsset } from './vite.public-assets.ts'

const KNOWN_LAZY_VENDOR_WARNING_LIMIT_KB = 3300

// Vite copies public/ verbatim. Prune only known authoring files from the
// generated distribution; the source exports remain available in public/.
function pruneAuthoringAssets(): Plugin {
  let publicRoot = ''
  let outputRoot = ''
  return {
    name: 'prune-authoring-assets',
    apply: 'build',
    configResolved(config) {
      publicRoot = config.publicDir
      outputRoot = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      if (!publicRoot) return
      function visit(directory: string) {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
          const source = resolve(directory, entry.name)
          if (entry.isDirectory()) visit(source)
          else if (entry.isFile()) {
            const name = relative(publicRoot, source)
            if (isRuntimePublicAsset(name)) continue
            const output = resolve(outputRoot, name)
            if (!output.startsWith(outputRoot + sep)) throw new Error(`Invalid distribution asset: ${name}`)
            rmSync(output, { force: true })
          }
        }
      }
      visit(publicRoot)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pruneAuthoringAssets()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  /** 相对路径，便于解压后用本地静态服务器直接打开 */
  base: "./",
  build: {
    modulePreload: false,
    chunkSizeWarningLimit: KNOWN_LAZY_VENDOR_WARNING_LIMIT_KB,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vite-preload-helper",
              test: (id) => id.includes("vite/preload-helper"),
              priority: 40,
            },
            {
              name: "react-vendor",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: "three-core-vendor",
              test: /node_modules[\\/](three|@react-three[\\/]fiber)[\\/]/,
              priority: 28,
              maxSize: 450_000,
            },
            {
              name: "rapier-vendor",
              test: /node_modules[\\/](@react-three[\\/]rapier|@dimforge)[\\/]/,
              priority: 25,
            },
            {
              name: "three-vendor",
              test: /node_modules[\\/](three|@react-three|@react-spring|@use-gesture|zustand|troika-three-text|troika-worker-utils|camera-controls|meshline)[\\/]/,
              priority: 20,
              maxSize: 450_000,
            },
          ],
        },
      },
    },
  },
})
