export type Frame = { width: number; height: number; bytes: Uint8Array };
export function readFrame(url: string, width?: number): Promise<Frame>;
export function fillTexture(gl: WebGL2RenderingContext, frame: Frame): void;
