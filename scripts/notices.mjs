import fs from 'node:fs'
import path from 'node:path'

const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'))
const packages = new Set()
for (const [directory, entry] of Object.entries(lock.packages)) {
  if (directory && !entry.dev) packages.add(directory)
}
// Workbox is a build dependency, but its service worker is shipped to the browser.
for (const directory of Object.keys(lock.packages)) {
  if (directory.includes('/workbox-')) packages.add(directory)
}

const sections = [
  'Smart Planner license and third-party notices',
  fs.readFileSync('LICENSE', 'utf8'),
  fs.readFileSync('THIRD_PARTY_NOTICES.md', 'utf8'),
]
for (const directory of [...packages].sort()) {
  const installed = fs.existsSync(directory)
  if (!installed) continue
  const pkg = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'))
  const notices = fs.readdirSync(directory).filter(name => /^(license|licence|copying|notice)(\.|$)/i.test(name))
  if (!notices.length) {
    sections.push(pkg.name + ' ' + pkg.version + ' (' + (pkg.license ?? 'license in upstream sources') + ')\n' +
      (lock.packages[directory].resolved ?? 'See package-lock.json'))
    continue
  }
  for (const name of notices) {
    const file = path.join(directory, name)
    if (fs.statSync(file).isFile()) sections.push(pkg.name + ' ' + pkg.version + ' — ' + name + '\n' + fs.readFileSync(file, 'utf8'))
  }
}
fs.writeFileSync('dist/THIRD-PARTY-LICENSES.txt', sections.join('\n\n' + '='.repeat(72) + '\n\n'))
