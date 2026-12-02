import type { WavezzApi } from '../../shared/types'

declare global {
  interface Window {
    wavezz: WavezzApi
  }
}

export {}
