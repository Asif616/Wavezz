import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ListPlus, Plus, X } from 'lucide-react'
import { usePlaylistStore, type PlaylistDialogState } from '../store/playlistStore'
import { useUiStore } from '../store/uiStore'
import { friendlyMessage } from '../lib/errors'
import { PlaylistCover } from './PlaylistCover'

export function PlaylistDialog() {
  const dialog = usePlaylistStore((s) => s.dialog)
  return dialog ? <PlaylistDialogContent key={dialog.mode} dialog={dialog} /> : null
}

function PlaylistDialogContent({ dialog }: { dialog: PlaylistDialogState }) {
  const modal = useRef<HTMLDialogElement>(null)
  const items = usePlaylistStore((s) => s.items)
  const loadError = usePlaylistStore((s) => s.error)
  const setDialog = usePlaylistStore((s) => s.setDialog)
  const changed = usePlaylistStore((s) => s.changed)
  const go = useUiStore((s) => s.go)
  const toast = useUiStore((s) => s.toast)
  const [name, setName] = useState(dialog.mode === 'rename' ? dialog.name : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const element = modal.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const close = (): void => setDialog(null)
  const action = async (run: () => Promise<void>): Promise<void> => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await run()
      changed()
      close()
    } catch (err) {
      setError(friendlyMessage(err))
      setBusy(false)
    }
  }

  const submit = (event: FormEvent): void => {
    event.preventDefault()
    const api = window.wavezz.playlists
    void action(async () => {
      if (dialog.mode === 'create') {
        const playlist = await api.create(name, dialog.track)
        if (!dialog.track) go({ name: 'playlist', id: playlist.id })
        toast(dialog.track ? `Added to ${playlist.name}` : 'Playlist created', 'success')
      } else if (dialog.mode === 'rename') {
        await api.rename(dialog.id, name)
        toast('Playlist renamed', 'success')
      } else if (dialog.mode === 'delete') {
        await api.delete(dialog.id)
        go({ name: 'playlists' })
        toast('Playlist deleted')
      }
    })
  }

  const title = { create: 'New playlist', pick: 'Add to playlist', rename: 'Rename playlist', delete: 'Delete playlist?' }[dialog.mode]
  return (
    <dialog
      ref={modal}
      aria-labelledby="playlist-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) close() }}
      className="fixed inset-0 m-auto max-h-[80vh] w-[min(420px,90vw)] rounded-2xl border border-white/10 bg-[#15121d] p-5 text-ink shadow-2xl backdrop:bg-black/65"
    >
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 id="playlist-dialog-title" className="font-display text-xl font-semibold">{title}</h2>
        <button type="button" onClick={close} disabled={busy} className="icon-btn h-8 w-8" aria-label="Close playlist dialog"><X size={16} /></button>
      </header>
      {dialog.mode === 'pick' ? (
        <>
          <p className="mb-3 truncate text-sm text-white/55" title={dialog.track.title}>{dialog.track.title}</p>
          {loadError && <p role="alert" className="mb-3 text-sm text-red-200">{loadError}</p>}
          <div className="app-scroll max-h-64 space-y-1 overflow-y-auto">
            {items.map((item) => (
              <button key={item.id} type="button" disabled={busy} onClick={() => void action(async () => {
                const added = await window.wavezz.playlists.add(item.id, dialog.track)
                toast(added ? `Added to ${item.name}` : `Already in ${item.name}`, added ? 'success' : 'info')
              })} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5">
                <PlaylistCover thumbnails={item.thumbnails} className="h-8 w-8 rounded-md" />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <ListPlus size={16} className="shrink-0 text-primary" />
              </button>
            ))}
          </div>
          <button type="button" disabled={busy} onClick={() => setDialog({ mode: 'create', track: dialog.track })} className="btn-ghost mt-4">
            <Plus size={15} /> New playlist
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          {dialog.mode === 'delete' ? (
            <p className="break-words text-sm text-white/65">Delete “{dialog.name}”? This won’t change the current queue.</p>
          ) : (
            <label className="block text-sm text-white/70">
              Playlist name
              <input autoFocus value={name} onChange={(event) => setName(event.target.value)} required maxLength={80}
                className="mt-2 block w-full rounded-lg border border-white/12 bg-black/20 px-3 py-2 text-ink" />
            </label>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={close} disabled={busy} className="btn-ghost" autoFocus={dialog.mode === 'delete'}>Cancel</button>
            <button type="submit" disabled={busy || (dialog.mode !== 'delete' && !name.trim())} className="btn-primary">
              {dialog.mode === 'delete' ? 'Delete playlist' : dialog.mode === 'rename' ? 'Save name' : 'Create playlist'}
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>}
    </dialog>
  )
}
