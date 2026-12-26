import { finish } from './letters.ts'
import type { Answered, Asked } from './scribe.ts'

onmessage = ({ data }: MessageEvent<Asked>) => postMessage({ key: data.key, letters: finish(data.sketch) } satisfies Answered)
