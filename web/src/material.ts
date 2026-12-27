/** What the blocks are made of. It changes the look and the sound, never the recordings. */
export const MATERIALS = ['wood', 'glass'] as const
export type Material = (typeof MATERIALS)[number]
