import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

if (process.platform !== 'win32') throw new Error('Build the Wavezz Windows installer on Windows.')

const require = createRequire(import.meta.url)
const { version } = require('../package.json')
const output = resolve(process.env.WAVEZZ_RELEASE_DIR ?? join('release', `v${version}`))
const setup = join(output, `Wavezz-Setup-${version}.exe`)
const payload = join(output, `Wavezz-Setup-Payload-${version}.exe`)
const dotnet = join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319')
const targets = process.argv.includes('--installer-only') ? ['nsis'] : []

await mkdir(output, { recursive: true })
const staging = await mkdtemp(join(output, 'setup-build-'))

async function compile(target, title, extraArgs = []) {
  const versionFile = `${target}.cs`
  await writeFile(versionFile, [
    'using System.Reflection;',
    `[assembly: AssemblyTitle(${JSON.stringify(title)})]`,
    '[assembly: AssemblyProduct("Wavezz")]',
    '[assembly: AssemblyCompany("Wavezz")]',
    `[assembly: AssemblyInformationalVersion(${JSON.stringify(version)})]`
  ].join('\n'))

  execFileSync(join(dotnet, 'csc.exe'), [
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
    `/win32manifest:${resolve('build/setup/setup.manifest')}`,
    `/win32icon:${resolve('build/icon.ico')}`,
    `/resource:${resolve('build/icon.png')},Wavezz.Logo`, `/out:${target}`, ...extraArgs,
    resolve('build/setup/Setup.cs'), resolve('build/setup/SetupWindow.cs'), versionFile
  ], { stdio: 'inherit' })
}

try {
  const uninstallerUi = join(staging, 'WavezzUninstallUI.exe')
  await compile(uninstallerUi, 'Wavezz Uninstall', ['/define:WAVEZZ_UNINSTALLER'])

  execFileSync(process.execPath, [
    require.resolve('electron-builder/cli.js'), '--win', ...targets, '--publish', 'never',
    `--config.directories.output=${output}`
  ], { stdio: 'inherit', env: { ...process.env, WAVEZZ_UNINSTALL_UI_PATH: uninstallerUi } })

  const stagedSetup = join(staging, 'Wavezz-Setup.exe')
  await compile(stagedSetup, 'Wavezz Setup', [`/resource:${payload},Wavezz.Installer`])
  await rename(stagedSetup, setup)
  console.log(`Built branded installer at ${setup}`)
} finally {
  await rm(staging, { recursive: true, force: true })
}
// The public installer wraps the payload; payload-only update metadata doesn't apply.
await rm(payload)
await rm(`${payload}.blockmap`, { force: true })
