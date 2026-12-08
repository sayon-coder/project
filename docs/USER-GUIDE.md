# SYNC LAB — User Guide

## 1. Start here

Open SYNC LAB. The first screen is **Learn**. It explains the Producer–Consumer problem before asking you to operate the simulator.

The main navigation has four areas:

- **Learn:** concepts and the five methods.
- **Experiment:** run one selected method and inspect its execution.
- **Compare:** run all methods against the same workload.
- **Reports:** export CSV and JSON results.

**Live workers** is a separate execution environment and requires browser shared-memory support.

## 2. Learn the problem

The Producer–Consumer problem has three parts:

1. A producer creates an item.
2. The item is placed in a bounded shared buffer.
3. A consumer removes an available item.

A race condition can occur when processes overlap while reading or changing shared data. The critical section is the part that accesses the shared buffer. Mutual exclusion ensures that only one process enters that protected section at a time.

## 3. Run an experiment

1. Open **Experiment**.
2. Select a synchronization method.
3. Set buffer capacity, producer count, consumer count and seed in Experiment setup.
4. Press **Run** to play the recorded timeline.
5. Use **Pause**, **Step one tick** and **Reset** to control playback.
6. Move the timeline slider to inspect a specific tick.
7. Enable **Technical details** to inspect internal state and the event trace.

The default method is Semaphore. Peterson's Algorithm is restricted to one producer and one consumer.

### Reading the workspace

- **Selected method explanation:** gives the central idea and its trade-off.
- **Experiment setup:** controls capacity, process counts and seed.
- **Run summary:** counts produced, consumed, lost and invalid items.
- **Live explanation:** explains the selected simulation frame.
- **Shared buffer:** shows occupied and empty slots.
- **Process cards:** show each process's state and current operation.
- **Correctness verifier:** checks five safety and consistency properties.
- **Technical details:** shows synchronization counters, owner/flags/queues and event trace where supported.

### Process states

| State | Meaning |
| --- | --- |
| THINK | Preparing the next operation |
| ENTRY | Trying to enter the protected area |
| SPIN | Repeatedly retrying a lock or condition |
| BLOCKED | Waiting for a resource or signal |
| CRITICAL | Accessing the shared buffer |
| EXIT | Releasing protection and finishing the turn |

## 4. Compare methods

Open **Compare**. The page runs each of the five deterministic strategies for 1,200 ticks using the current seed and workload settings. Peterson's is normalised to one producer and one consumer.

The comparison shows produced and consumed counts, lost and invalid items, busy-wait ticks, wait ticks and the number of checks passed across the recorded frames.

Do not interpret busy-wait ticks or wait ticks as real CPU milliseconds. They are measurements inside the virtual model.

## 5. Export reports

Open **Reports**:

- **Comparison CSV** exports one row per algorithm for the current comparison configuration.
- **Run report JSON** exports the selected mode, configuration, final displayed metrics, verification results and the most recent 250 trace events.

The exports describe the deterministic model. They do not merge live worker telemetry into virtual-scheduler results.

## 6. Live workers

Open **Live workers** from the header. This environment creates separate Web Workers that access shared memory and use Atomics for coordination.

The browser must be in a cross-origin-isolated context. Check this in Developer Tools Console:

```js
window.crossOriginIsolated
typeof SharedArrayBuffer
```

Expected output:

```text
true
"function"
```

If shared memory is unavailable, first inspect the document request in Developer Tools → Network → Headers and confirm that the response includes:

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
Permissions-Policy: cross-origin-isolated=(self)
```

Do not disable browser security features to work around this requirement.

## 7. Keyboard and accessibility

The interface uses semantic buttons, labels, headings and tables. Controls can be operated by keyboard. Browser zoom should remain available; the layout adapts to narrower screens.
