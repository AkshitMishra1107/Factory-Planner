import { solveMeasurements } from '../core/solver'
import type { Corner, Measurement } from '../core/model'
self.onmessage = (event: MessageEvent<{ corners: Corner[]; measurements: Measurement[] }>) => {
  try { self.postMessage({ result: solveMeasurements(event.data.corners, event.data.measurements) }) }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : 'Measurement calculation failed.' }) }
}
