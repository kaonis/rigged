# Counting visits

What the page counts, and what it never sends. The totals are on a private dashboard, [stats.kaonis.com](https://stats.kaonis.com/#site=rigged.kaonis.com&days=28).

## The questions it answers

1. How do people arrive? From a link somebody sent, the portfolio, a search, another site, or by typing the address. When, and on what device.
2. What did they open? The game, a name, a message, or a New Year card.
3. Did it work on them? Loaded, smashed something, saw it land, saw all of a message or card.
4. Do they send one on? The forms they opened, and the links and cards they copied or shared.
5. Where does it go wrong? Slow loading, no 3D, blocks that don't load, letters the blocks can't spell.

## The rules it keeps

- **Never a name or a message.** They are behind the `#` of a link and stay in the browser. The page sends words from the list below and nothing else, and the counter drops any word it doesn't know.
- **Only totals.** "4 people opened a card today", never "this person did". No cookie, visitor number, IP address or browser signature is kept.
- **Nothing is written on the device to count.** So the page can't tell somebody who comes back from somebody new. The numbers an ad network puts in a link (`fbclid`) are never read.
- **It can be turned off**, under How it works or in the form for a card. That choice is the only thing kept on the device. Browsers that ask not to be tracked (Do Not Track, Global Privacy Control) are not counted at all.
- **It never gets in the way.** If the counter is slow, blocked or down, the page doesn't notice.

## What is sent

`web/src/count.ts` sends one small message per event to `https://stats.kaonis.com/e`. All of them say where the visit came from.

For opening, milestone and failure messages (`arrive`, `step`, `trouble`), `d` is the broad device class (phone, tablet or computer) and `lang` is the opening interface language (Greek or English). Switching the card language navigates without a new arrival, so that page contributes no new device or language breakdown or timed thresholds. Neither field contains browser language settings or a user agent.

A refusal stops timers in open tabs. Every delivery rechecks the current preference to cover delayed tab notifications. If the browser blocks access to that preference, the counter stays silent. The next counted opening starts a new engagement clock.

Openings and `stay` messages with `active: 1` use a new clock. It counts visible time for up to 30 seconds after opening, returning to the tab, a press, a key or a wheel action. Input details are never recorded. These thresholds estimate engagement and cannot establish attention. Keep older visible-time counts separate when comparing engagement.

| Event | Label | Sent |
|---|---|---|
| `arrive` | | Once per visit, as soon as the script runs, with the kind of device, the app it opened in, the language, and what was opened: `plain` `name` `message` `greeting` `card-close` `card-work` `form` `broken`. The counter adds the hour and the country |
| `step` | `loaded` `smashed` `landed` `finished` `wrote` `shared` | The first time each happens. A link with one name throws it by itself, so that is `finished` and not `smashed` |
| `reveal` | `automatic` `manual` | First completed reveal in this opening, split by whether the visitor smashed anything before it. |
| `journey` | `editor` `sent` `copied` `shared` | After a completed reveal, the editor opened, then a link was successfully copied or shared from that editor. Each label counts once per opening. The union is `sent`. No recipient or delivery information is collected. |
| `smashes` | `2` `3` `5` `10` `20` | When somebody has smashed that often |
| `stay` | `10s` `30s` `1m` `3m` `10m` `30m` | Once per threshold of active time in the foreground |
| `use` | `time` `honest` `how` `glass` `wood` `colour` `theme` `quiet` `language` `aim` `replay` | The first time |
| `made` | `name-copied` `message-copied` `message-shared` `card-copied` `card-shared` | For every different link or card |
| `load` | `2s` `4s` `8s` `slow` | How long until the first throw could start |
| `trouble` | `no-3d` `load` `script` `letters` | The first time, unless the visitor was just leaving |

Not counted: loading the page again, "See it first" (those links carry `?by=look`), other addresses, automated browsers, and the small build inside other pages. Going to the other language is the same visit (`?by=switch`).

## Links of your own

Labels keep them apart on the dashboard. They go before the `#`, and leave the address once read, so nobody passes them on:

```
https://rigged.kaonis.com/?utm_source=newsletter
https://rigged.kaonis.com/2027?utm_source=instagram&utm_medium=story
```

## Changing it

An event needs its name in two places: `web/src/count.ts`, and `src/games.js` of the counter (a Cloudflare Worker in a private repository). Publish the counter first. `node checks/visits.mjs` plays whole visits and catches every message before it leaves the computer.
