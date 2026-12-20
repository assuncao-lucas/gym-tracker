// Serves dist-e2e for the browser tests, as GitHub Pages serves the app. Not "vite preview", which
// refuses to run beside another one of this project.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../dist-e2e', import.meta.url))
const BASE = '/gym-tracker/'
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json',
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost')
  const path = normalize(decodeURIComponent(pathname.slice(BASE.length)) || 'index.html')
  try {
    if (!pathname.startsWith(BASE) || path.startsWith('..')) throw new Error('outside')
    const body = await readFile(join(ROOT, path))
    response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body)
  } catch {
    response.writeHead(404).end('not found')
  }
}).listen(Number(process.env.PORT ?? 4280), '127.0.0.1')
