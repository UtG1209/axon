import type { AxonApi } from './index'

declare global {
  interface Window {
    axon: AxonApi
  }
}
