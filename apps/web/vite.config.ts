import { fileURLToPath, URL } from 'node:url'
import { mkdirSync, realpathSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { pointCloudAssets } from './vite.point-clouds.ts'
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

function packGalleryGeometry(): Plugin {
  let root = ""
  return {
    name: "space-pack-gallery",
    apply: "build",
    configResolved(config) { root = resolve(config.root,config.build.outDir) },
    async closeBundle() {
      const { packScene } = await import("./packScene.ts")
      const manifest = JSON.parse(readFileSync(resolve(root,"exhibits/manifest.json"),"utf8"))
      const paths = new Set<string>(["/models/space_main.glb","/models/space_minimap_strip.glb","/exhibits/game_shenzhen_waters/vessel.glb"])
      for(const work of manifest.exhibits) if(work.scene)paths.add(work.scene.modelUrl)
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

// Static hosts and the downloadable build can open shared links without a
// server-side rewrite. Keep every route on the same hashed application entry.
function routeDocuments(): Plugin {
  let root = ""
  return {
    name: "space-route-documents",
    apply: "build",
    configResolved(config) { root = resolve(config.root, config.build.outDir) },
    closeBundle() {
      const html = readFileSync(resolve(root,"index.html"),"utf8")
      const routes = new Map([["works","Works"],["profile","Profile"],["devstories","Dev Stories"]])
      const manifest = JSON.parse(readFileSync(resolve(root,"exhibits/manifest.json"),"utf8"))
      for (const {exhibitId} of manifest.exhibits) {
        if (!/^[a-z0-9_-]+$/i.test(exhibitId)) throw new Error("Invalid work route " + exhibitId)
        const content = JSON.parse(readFileSync(resolve(root,"exhibits",exhibitId,"content.json"),"utf8"))
        routes.set("works/"+exhibitId,content.title.en)
      }
      for (const [route,title] of routes) {
        const dir=resolve(root,route)
        mkdirSync(dir,{recursive:true})
        const safeTitle=title.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
        writeFileSync(resolve(dir,"index.html"),html.replace("<title>LizzardKevin SPACE</title>",
          () => "<title>"+safeTitle+" · LizzardKevin SPACE</title>"))
      }
    },
  }
}

// Rolldown also uses the process directory for module ids. On a Windows
// junction it can differ from Vite's resolved root, changing all chunk hashes.
const webRoot = realpathSync(fileURLToPath(new URL(".", import.meta.url)))
if (realpathSync(process.cwd()) === webRoot && process.cwd() !== webRoot) process.chdir(webRoot)

export default defineConfig({
  root: webRoot,
  plugins: [react(), pointCloudAssets(), pruneAuthoringAssets(), packGalleryGeometry(), routeDocuments()],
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
