# SYNC LAB — Classroom Demonstration Guide

## Opening (30–45 seconds)

"Good morning, Sir. My project is SYNC LAB, an interactive Process Synchronization Laboratory based on the Producer–Consumer or Bounded Buffer problem. It demonstrates why multiple processes need coordination when they access a shared resource. I will first show the problem without protection, then apply synchronization methods and compare their behaviour."

## Recommended demonstration order

### 1. Learn
Show the producer, shared buffer and consumer. Explain that the buffer is a limited shared resource.

Say: "The producer adds items, the consumer removes them, and both use the same buffer. If they update shared information without coordination, their operations can interfere."

### 2. No Protection
Open Experiment and select No Protection. Run the deterministic timeline. Point to an overlap or verifier failure when it occurs.

Say: "There is no lock or coordination here. The virtual scheduler interleaves individual operations, so one process can interfere with another between reading and updating shared state. The result can be an overwritten item, an invalid read or an inconsistent count."

Note: a race is schedule-dependent. Do not claim every seed/configuration must fail at the same tick.

### 3. Test-and-Set
Select Test-and-Set.

Say: "A lock is acquired atomically. Only the process that acquires it enters the critical section. Other processes keep retrying, which is called busy waiting."

### 4. Peterson's Algorithm
Select Peterson's.

Say: "This classic two-process algorithm uses intent flags and a turn variable. It is restricted to one producer and one consumer in this application."

### 5. Semaphore
Select Semaphore.

Say: "The empty counter tracks free slots, the full counter tracks available items, and the mutex protects the buffer update. A process waits when the resource it needs is unavailable."

### 6. Monitor
Select Monitor.

Say: "A monitor provides controlled entry and condition-based waiting. A producer waits when the buffer is full, and a consumer waits when it is empty."

### 7. Compare and Reports
Show Compare with the same seed and workload. Explain that the comparison measures the selected deterministic run, not real CPU performance. Open Reports and export the CSV or JSON file.

### 8. Live workers (only after browser verification)
Open Live workers only after checking that the page reports `window.crossOriginIsolated === true` and `typeof SharedArrayBuffer === "function"`. Explain that browser Web Workers are concurrent execution agents, not OS processes.

## Core concepts to know

| Question | Essential answer |
| --- | --- |
| What is a race condition? | A result that depends on the order of overlapping operations on shared data. |
| What is a critical section? | Code that accesses or modifies shared data. |
| What is mutual exclusion? | Only one process is allowed in a protected critical section at a time. |
| What is busy waiting? | Repeatedly checking until a resource becomes available. |
| What is blocking? | Waiting without continuously retrying until another process signals or enables progress. |
| Why are empty and full needed? | They track free buffer slots and available items. |
| Why is a mutex needed with semaphores? | It protects the shared buffer and related state from simultaneous modification. |
| Why is Peterson restricted to two? | The classic algorithm is specifically designed for two processes. |

## Be precise about implementation

The Experiment and Compare pages use a deterministic virtual scheduler. They simulate process interleavings and allow replay. They do not create native OS threads.

The Live workers page uses independent browser Web Workers and shared memory with Atomics. Web Workers are not separate OS processes. Do not claim native POSIX/Windows thread primitives are used.
