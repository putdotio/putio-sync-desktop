import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

const REPO = 'putdotio/putio-sync'
const BIN_DIR = path.join('static', 'bin')

async function getLatestVersion() {
  if (process.env.PUTIO_SYNC_VERSION) {
    return process.env.PUTIO_SYNC_VERSION.replace(/^v/, '')
  }
  const url = `https://api.github.com/repos/${REPO}/releases/latest`
  console.log(`Getting latest release from: ${url}`)
  const headers = { 'User-Agent': 'putio-sync-desktop' }
  const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  const response = await fetch(url, { headers })
  if (!response.ok) {
    throw new Error(`Failed to fetch latest release (${response.status}): ${await response.text()}`)
  }
  const data = await response.json()
  if (typeof data.tag_name !== 'string' || !data.tag_name.startsWith('v')) {
    throw new Error(`Unexpected release tag: ${String(data.tag_name)}`)
  }
  return data.tag_name.slice(1)
}

async function fetchChecksums(version) {
  const url = `https://github.com/${REPO}/releases/download/v${version}/checksums.txt`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to fetch checksums (${response.status}) from ${url}`)
  }
  const text = await response.text()
  const checksums = new Map()
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const match = /^([0-9a-f]{64})\s+(.+)$/i.exec(trimmed)
    if (match) {
      checksums.set(match[2], match[1].toLowerCase())
    }
  }
  return checksums
}

async function downloadAndVerify(version, filename, checksums, destDir) {
  const expected = checksums.get(filename)
  if (!expected) {
    throw new Error(`No checksum found for ${filename}`)
  }
  const url = `https://github.com/${REPO}/releases/download/v${version}/${filename}`
  console.log(`Downloading ${url}`)
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to download ${url} (${response.status})`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  const actual = createHash('sha256').update(buffer).digest('hex')
  if (actual !== expected) {
    throw new Error(`Checksum mismatch for ${filename}: expected ${expected}, got ${actual}`)
  }
  const archivePath = path.join(destDir, filename)
  fs.writeFileSync(archivePath, buffer)
  return archivePath
}

function extractBinary(archivePath, extractDir, binaryName) {
  fs.mkdirSync(extractDir, { recursive: true })
  execFileSync('tar', ['-xf', archivePath, '-C', extractDir, binaryName], { stdio: 'inherit' })
  return path.join(extractDir, binaryName)
}

async function main() {
  fs.mkdirSync(BIN_DIR, { recursive: true })
  const version = await getLatestVersion()
  console.log(`Downloading putio-sync binary version: ${version}`)
  const checksums = await fetchChecksums(version)

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'putio-sync-bin-'))
  try {
    switch (os.platform()) {
      case 'darwin': {
        const armArchive = await downloadAndVerify(
          version,
          `putio-sync_${version}_darwin_arm64.tar.gz`,
          checksums,
          tempDir
        )
        const amdArchive = await downloadAndVerify(
          version,
          `putio-sync_${version}_darwin_amd64.tar.gz`,
          checksums,
          tempDir
        )
        const armBin = extractBinary(armArchive, path.join(tempDir, 'arm64'), 'putio-sync')
        const amdBin = extractBinary(amdArchive, path.join(tempDir, 'amd64'), 'putio-sync')
        const target = path.join(BIN_DIR, 'putio-sync')
        execFileSync('lipo', ['-create', armBin, amdBin, '-output', target], { stdio: 'inherit' })
        fs.chmodSync(target, 0o755)
        console.log(`Created universal binary at ${target}`)
        break
      }
      case 'win32': {
        const archive = await downloadAndVerify(
          version,
          `putio-sync_${version}_windows_amd64.zip`,
          checksums,
          tempDir
        )
        const extracted = extractBinary(archive, path.join(tempDir, 'amd64'), 'putio-sync.exe')
        const target = path.join(BIN_DIR, 'putio-sync.exe')
        fs.copyFileSync(extracted, target)
        console.log(`Extracted Windows binary to ${target}`)
        break
      }
      default:
        throw new Error(`Unsupported platform: ${os.platform()}`)
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
