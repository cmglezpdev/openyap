import type { OpenYap } from '../shared/ipc'

declare global {
  interface Window {
    openyap: OpenYap
  }
}
