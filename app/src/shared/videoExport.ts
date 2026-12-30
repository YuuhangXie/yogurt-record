export type VideoTrack = 'screen' | 'me' | 'them'
export type VideoJob = { token: string; sizes: { screen: number; me?: number; them?: number } }
export type VideoExportApi = {
  start(id: string, tracks: Array<'me' | 'them'>): Promise<VideoJob | null>
  read(token: string, track: VideoTrack, position: number, size: number): Promise<Uint8Array>
  write(token: string, position: number, data: Uint8Array): Promise<void>
  finish(token: string, save: boolean): Promise<void>
}
