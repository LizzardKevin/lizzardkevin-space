import { fileURLToPath, URL } from 'node:url'
import { realpathSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { studioModel, phoneImage } from './studioModel.mjs'
import { routeDocuments } from './vite.route-documents.ts'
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

// Serve the same production mesh in development and in the Pages artifact.
// The editable assembly is outside public/ and never copied into dist.
function studioAssets(): Plugin {
  const models = [
    { fileName: "studio/desk.bin", touch: false },
    { fileName: "studio/touch.bin", touch: true },
  ]
  return {
    name: 'space-studio-model',
    transform(code, id) {
      if (!/\/studio\/(?:Sugi\/grain|Bass\/coat)\.mjs\?phone$/.test(id)) return
      const image = /data:image\/webp;base64,([\w+/=]+)/.exec(code)
      if (!image) throw Error('Missing instrument finish in ' + id)
      const skin = phoneImage(Buffer.from(image[1], 'base64'), 1024, 90)
      return 'export default "data:image/webp;base64,' + skin.toString('base64') + '"'
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.headers.origin === 'null' && req.headers['sec-fetch-dest'] !== 'document' &&
          /^\/(?:@fs\/[^?]+\/node_modules\/vite\/dist\/client\/env\.mjs(?:$|[?])|@vite\/client(?:$|[?])|@react-refresh(?:$|[?])|studio\/|audio\/|fonts\/|exhibits\/|volumes\/|covers\/|src\/|node_modules\/)/.test(req.url ?? '')) {
          res.setHeader('Access-Control-Allow-Origin', 'null')
        }
        const target = models.find(({fileName}) => req.url === server.config.base + fileName)
        if (!target) return next()
        try {
          const model = await studioModel(webRoot, target.touch)
          res.setHeader('Content-Type','application/octet-stream')
          res.end(model)
        } catch(error) { next(error) }
      })
    },
    async generateBundle() {
      for (const {fileName,touch} of models) {
        this.emitFile({type:'asset', fileName, source:await studioModel(webRoot,touch)})
      }
    },
  }
}

function packGalleryGeometry(): Plugin {
  let root = ""
  return {
    name: "space-pack-gallery",
    apply: "build",
    configResolved(config) { root = resolve(config.root,config.build.outDir) },
    async closeBundle() {
      const { packScene } = await import("./packScene.ts")
      const manifest = JSON.parse(readFileSync(resolve(root,"exhibits/manifest.json"),"utf8"))
      const paths = new Set<string>(["/models/space_main.glb","/models/space_minimap_strip.glb","/models/atrium-studies.glb","/exhibits/game_shenzhen_waters/vessel.glb","/exhibits/game_detective_study/study.glb"])
      for(const work of manifest.exhibits) {
        if(work.scene)paths.add(work.scene.modelUrl)
        if(work.focusGlbUrl && !isRuntimePublicAsset(work.focusGlbUrl))delete work.focusGlbUrl
        if(work.media?.videoUrl && !isRuntimePublicAsset(work.media.videoUrl))delete work.media.videoUrl
        const photos: string[] | undefined = work.media?.imageUrls
        if (!photos) continue
        const keep = photos.map(isRuntimePublicAsset)
        if (keep.every(Boolean)) continue
        const selected = (_: unknown, i: number) => keep[i]
        work.media.imageUrls = photos.filter(selected)
        const copy = resolve(root, "exhibits", work.exhibitId, "content.json")
        if (!copy.startsWith(root + sep)) throw new Error("Invalid exhibit path " + copy)
        const content = JSON.parse(readFileSync(copy, "utf8"))
        for (const { imageCaptions } of [work.media, content]) {
          for (const lang of Object.keys(imageCaptions ?? {})) {
            if (imageCaptions[lang].length !== photos.length) {
              throw new Error("Match each " + lang + " caption with its source image in " + work.exhibitId)
            }
            imageCaptions[lang] = imageCaptions[lang].filter(selected)
          }
        }
        writeFileSync(copy, JSON.stringify(content))
      }
      writeFileSync(resolve(root,"exhibits/manifest.json"),JSON.stringify(manifest))
      for(const url of paths) {
        const path=resolve(root,url.slice(1))
        if (!path.startsWith(root+sep) || !path.endsWith(".glb")) throw new Error("Invalid scene path "+url)
        const data = readFileSync(path)
        const packed = await packScene(data)
        if(packed !== data) writeFileSync(path,packed)
      }
    }
  }
}

// Rolldown also uses the process directory for module ids. On a Windows
// junction it can differ from Vite's resolved root, changing all chunk hashes.
const webRoot = realpathSync(fileURLToPath(new URL(".", import.meta.url)))
if (realpathSync(process.cwd()) === webRoot && process.cwd() !== webRoot) process.chdir(webRoot)

export default defineConfig({
  root: webRoot,
  // Opaque STUDIO iframes request static assets with Origin: null.
  preview: { cors: { origin: 'null' } },
  // Discover the worker-only simplifier before the first visit. Discovering it
  // while the gallery starts would reload the development page mid-entry.
  optimizeDeps: { include: ['meshoptimizer/simplifier'] },
  plugins: [react(), studioAssets(), pruneAuthoringAssets(), packGalleryGeometry(), routeDocuments()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // A shared /works/:id link must resolve entry chunks from the site root.
  // The project-site build passes its own /lizzardkevin-space/ prefix.
  base: "/",
  build: {
    modulePreload: false,
    chunkSizeWarningLimit: KNOWN_LAZY_VENDOR_WARNING_LIMIT_KB,
    rolldownOptions: {
      input: {
        index: resolve(webRoot, 'index.html'),
        studio: resolve(webRoot, 'studio/index.html'),
        touch: resolve(webRoot, 'studio/touch.html'),
      },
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
