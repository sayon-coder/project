import { runLiveWorker } from './workerCore'
import type { LiveWorkerConfig, LiveWorkerMessage } from './liveTypes'

interface WorkerScope {
  onmessage: ((event: MessageEvent<{ shared: SharedArrayBuffer; config: LiveWorkerConfig }>) => void) | null
  postMessage: (message: LiveWorkerMessage) => void
}

const workerScope = self as unknown as WorkerScope

workerScope.onmessage = (event) => {
  void runLiveWorker(event.data.shared, event.data.config, (message) => workerScope.postMessage(message))
}
