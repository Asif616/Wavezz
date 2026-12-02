import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { getAlbum, getArtist, getHome, searchMusic } from '../src/main/services/provider/youtubeMusic'

const root = process.cwd()
const ytDlp = join(root, 'resources', 'bin', 'yt-dlp.exe')

const results: Array<{ name: string; ok: boolean; detail: string }> = []

function check(name: string, ok: boolean, detail: string): void {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${detail}`)
}

function resolveAudio(videoId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      ytDlp,
      [
        '--no-warnings',
        '--no-playlist',
        '--no-progress',
        '--skip-download',
        '--no-cache-dir',
        '-f',
        'bestaudio[ext=m4a]/bestaudio/best',
        '-g',
        `https://music.youtube.com/watch?v=${videoId}`
      ],
      { timeout: 45000, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message))
        const url = stdout
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.startsWith('https://'))
        if (!url) return reject(new Error('no URL in yt-dlp output'))
        resolve(url)
      }
    )
  })
}

async function main(): Promise<void> {
  console.log('\nWavezz music verification\n-------------------------')

  check('yt-dlp binary', existsSync(ytDlp), ytDlp)

  let t = Date.now()
  const search = await searchMusic('Blinding Lights The Weeknd')
  check(
    'Search returns songs',
    search.songs.length > 0,
    `${search.songs.length} songs, ${search.albums.length} albums, ${search.artists.length} artists (${Date.now() - t} ms)`
  )

  const track = search.songs[0]
  check(
    'Song metadata',
    Boolean(track?.id && track.title && track.artists.length && track.duration > 0 && track.thumbnail),
    track ? `"${track.title}" by ${track.artists.join(', ')} · ${track.duration}s` : 'none'
  )

  check('Album results', search.albums.length > 0, search.albums[0]?.title ?? 'none')
  check('Artist results', search.artists.length > 0, search.artists[0]?.name ?? 'none')

  if (search.albums[0]) {
    t = Date.now()
    const album = await getAlbum(search.albums[0].id)
    check(
      'Album detail',
      album.tracks.length > 0,
      `"${album.title}" · ${album.tracks.length} tracks (${Date.now() - t} ms)`
    )
  }

  if (search.artists[0]) {
    t = Date.now()
    const artist = await getArtist(search.artists[0].id)
    check(
      'Artist detail',
      artist.topSongs.length > 0,
      `"${artist.name}" · ${artist.topSongs.length} top songs, ${artist.albums.length} albums (${Date.now() - t} ms)`
    )
  }

  t = Date.now()
  const home = await getHome()
  check('Home shelves', home.length > 0, `${home.length} shelves (${Date.now() - t} ms)`)

  if (track) {
    t = Date.now()
    const url = await resolveAudio(track.id)
    const resolvedIn = Date.now() - t
    const res = await fetch(url, {
      headers: {
        Range: 'bytes=0-65535',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
      }
    })
    const body = Buffer.from(await res.arrayBuffer())
    check(
      'Audio extraction',
      res.status === 206 && body.length > 1000,
      `${res.status} ${res.headers.get('content-type')} · ${body.length} bytes · ${resolvedIn} ms resolve`
    )
    check(
      'Seekable stream',
      (res.headers.get('accept-ranges') ?? '').includes('bytes'),
      res.headers.get('content-range') ?? 'no content-range'
    )
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  if (failed.length) process.exitCode = 1
}

main().catch((err) => {
  console.error('\nVerification crashed:', err)
  process.exitCode = 1
})
