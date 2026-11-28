import { plan } from './engine.mjs'

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ proposal: plan(data.snapshot, data.now, { leadMinutes: 5 }), revision: data.snapshot.revision })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
