export type Limit = { kind: string; percentUsed: number; resetsAt?: string }
export type Snapshot = { limits: Limit[]; contextPercent?: number; costUsd?: number }

declare module 'claude-code' {
  interface PluginState {
    'buget-tokeni': { snap: Snapshot | null; warned: number }
  }
}
