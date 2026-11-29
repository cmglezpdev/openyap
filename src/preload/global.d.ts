import type { OpenYapApp } from '../shared/app-ipc'
import type { OpenYap } from '../shared/ipc'

declare global {
  interface Window {
    openyap: OpenYap
    openyapApp: OpenYapApp
  }
}
