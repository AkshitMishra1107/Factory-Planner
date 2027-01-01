export {}
declare global {
  interface Window {
    desktop?: {
      open(): Promise<{ bytes: number[]; path: string } | null>
      save(bytes: number[], name: string, saveAs: boolean): Promise<string | null>
      autosave(bytes: number[]): Promise<void>
      recovery(): Promise<number[] | null>
      discardRecovery(): Promise<void>
      dirty(value: boolean): void
    }
  }
}
