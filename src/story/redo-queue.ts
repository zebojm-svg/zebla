export type RedoJob = {
  start: () => void
  run: () => Promise<void>
}

/** Ein Auftrag nach dem anderen. Der zweite wartet, bis der erste fertig ist. */
export function createRedoQueue() {
  const pending: RedoJob[] = []
  let active = false

  const pump = () => {
    if (active) return
    const next = pending.shift()
    if (!next) return
    active = true
    next.start()
    void next
      .run()
      .catch(() => undefined)
      .finally(() => {
        active = false
        pump()
      })
  }

  return {
    push(job: RedoJob): Promise<void> {
      return new Promise((resolve, reject) => {
        pending.push({
          start: job.start,
          run: async () => {
            try {
              await job.run()
              resolve()
            } catch (err) {
              reject(err)
            }
          },
        })
        pump()
      })
    },
  }
}
