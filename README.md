# Rigged

Type a name. A ball smashes the blocks, and they land as that name: [rigged.kaonis.com](https://rigged.kaonis.com)

**The ending is rigged. The physics isn't.** Every hop is a recording of a real throw, made on an empty table without a name in mind. When you press Smash, the page picks recordings that together end in your name.

## Rules

Automatic tests hold the code to these.

- A recording may be turned, mirrored and given a start time and place. It is never bent, blended, or played at another speed than the rest: slow motion slows everything at once, the ball included.
- Blocks may touch only if they were recorded touching. All others have to miss each other, checked between frames too.
- Every block is painted alike, one colour per side, and keeps its paint. The colour you ask for lands on top because the page only picks recordings that roll the block that way. A block from outside is turned before it comes into view.
- The ball is the cue. It doesn't push the blocks into place, and no block passes through it.
- "Same throw, no cheating" is live physics: every block gets a random kick and can hit any other.

## How a throw is made

1. `web/src/letters.ts` turns the name into places for blocks.
2. Up to six workers each make plans in Rust for 0.4 seconds (`crates/core/src/planner.rs`), and the best one wins.
3. A plan sends spare blocks away, lets the others hop to a letter, and fills what is left from outside the picture, by pairs that crash in mid-air where it can.
4. `web/src/stage` plays the chosen recordings with three.js.

Several words can be sent in one link, and whoever opens it smashes them one by one. The link holds the words and colours after the `#` (`web/src/message.ts`), so they never reach a server.

Visits are counted as anonymous daily totals, which visitors can turn off. [ANALYTICS.md](ANALYTICS.md) lists everything that is sent.

The blocks can be wood or glass (`web/src/stage/looks.ts` and `knock.ts`). That changes the look and the sound. The recordings stay the same.

After a throw you can drag across the table to turn back time. The page is light or dark, like the device, or as you choose.

[/2027](https://rigged.kaonis.com/2027) and [/kalixronia](https://rigged.kaonis.com/kalixronia) are New Year greetings in English and Greek (`web/src/Greeting.tsx`, `wishes.ts`). Each smash says more, with fireworks (`stage/effects.ts`, `sparks.ts`), and `#send` opens a form that writes a card for somebody. `?for=brikolino` shows the greeting in a company's colours, here an invented one (`companies.ts`).

## Folders

| Folder | What it is |
|---|---|
| `crates/core` | Cubes, recordings, choosing, the honest throw, and the tests of the rules |
| `crates/recorder` | Records the hops and crashes into `web/public/hops.pack` |
| `crates/trial` | Many throws in a row, every one checked |
| `crates/wasm` | The library for the browser |
| `web` | The page: React, TypeScript, three.js |
| `web/src/embed` | A small Rigged for other pages. It opens with two saved throws (`web/saved`) and fetches the engine when somebody throws a name |
| `web/checks` | Drives the page in Chromium, Firefox and WebKit |

## Commands

```
./cargo.sh test                              # Rust tests
./cargo.sh run -p trial -- 1000 400 28       # 1,000 throws, about a minute
./cargo.sh run -p recorder                   # record again: same seed, same file
./build-wasm.sh                              # after changing Rust code
cd web && npm install && npm test && npm run build
npm run preview -- --port 8794               # then, in another window:
node checks/use.mjs                          # RIGGED=<address> tests another address
node checks/message.mjs webkit 390 760       # writes a message and opens its link
node checks/whole.mjs webkit 390x844         # reads a finished message on a small screen
node checks/language.mjs webkit 390 760      # Greek and English, and links that carry the language
node checks/maker.mjs webkit 390 760         # says who made it, clear of the buttons
node checks/materials.mjs firefox 800 600    # switches between wood and glass
node checks/time.mjs                         # drags time, switches light and dark
node checks/greeting.mjs webkit 390 760      # writes a New Year card and opens it
node checks/visits.mjs webkit                # plays visits and reads what goes to the counter. Needs only the build
node checks/throw.mjs webkit 390 844 Maria
npm run build:embed && node checks/embed.mjs  # the small build, in web/dist-embed
node record.mjs                              # records its two throws again
node licences.mjs                            # after changing a dependency
npx wrangler@4 deploy                        # publish
```
