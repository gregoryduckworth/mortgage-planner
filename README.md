# Mortgage planner

Compare mortgage repayment plans side by side: when each one leaves you mortgage-free, what it costs in interest, and how much overpaying saves. A mortgage can have any number of parts, each with its own amount, rate, term and later rate changes.

It runs on your own machine or home server. Your figures are saved to a JSON file there and never leave it.

![The planner: the scenario editor on the left, and on the right when each compared scenario is paid off, its key figures and the balance over time](docs/screenshots/overview.png)

<sub>All screenshots use made-up amounts.</sub>

## What it does

- **Scenarios you can compare.** Keep several versions of your plan, such as overpaying yearly or monthly, a different term, or a remortgage. Tick the ones to compare, and see their payoff dates, interest and balances side by side.
- **Mortgages with several parts.** Each part has its own amount, rate and term, plus rate changes, for example when a fixed rate ends.
- **Overpayments.** Each overpayment is monthly, yearly in a month you choose, or a one-off. Choose whether they pay off the highest-rate part first or every part in proportion to its balance.
- **When a part is paid off.** Either move its payment to the other parts, keeping your monthly total the same, or let the payment stop. "What does this mean?" explains the choice with your own figures.
- **Results that update as you type.** On a wide screen the results stay in view beside the editor, so each change shows its effect straight away.
- **Year by year, then month by month.** Click a year in the table to see every monthly payment in it.

| Each year opens up to show its monthly payments | The settings explained with your own figures |
| --- | --- |
| ![The year-by-year table with 2027 opened to show each month's interest, payment, overpayment and balances](docs/screenshots/year-by-year.png) | ![The explanation of the "When a part is paid off" setting, listing when each part is paid off and where its payment goes](docs/screenshots/explanation.png) |

It works on a phone, and follows your system's light or dark setting.

| On a phone | Dark mode |
| --- | --- |
| <img src="docs/screenshots/mobile.png" alt="The planner on a phone, with the results first" width="300"> | ![The planner in dark mode](docs/screenshots/overview-dark.png) |

## Run it

```bash
docker compose up -d --build     # http://localhost:3000
```

One Node container serves the app and a small API. Scenarios are saved to `scenarios.json` in the `mortgage-data` volume. On first run you get an example mortgage to edit or replace.

To put it behind Traefik instead of publishing a port, drop `ports` and add your usual router labels pointing at port 3000.

There's no login. Keep it on your home network, or put authentication in front of it (for example Traefik forward auth) before exposing it.

To keep the container up to date while you change the code, leave this running in a terminal. It rebuilds the image (tests included) and restarts the container whenever `src/`, `test/` or the build config changes, which takes about 20 seconds:

```bash
docker compose watch
```

## Develop

Needs Node 24 and pnpm.

```bash
pnpm install
pnpm dev          # API on :3000 (tsx watch) and the app on :5173 (Vite, proxies /api)
pnpm test         # Vitest: the repayment engine and the store
pnpm typecheck
pnpm build        # dist/client + dist/server
```

In development, scenarios are saved to `data/scenarios.json`, which git ignores.

## How the numbers are worked out

All of it is in `src/shared/simulate.ts`, a pure function with tests in `test/simulate.test.ts`.

- Interest is charged monthly on each part's balance and rounded to the penny.
- Each part pays a level monthly payment over its term, and the last payment clears whatever is left. When its rate changes, the payment is recalculated over the term that's left.
- Each overpayment is monthly (from one month to another), yearly (in a chosen month, from one year to another) or a one-off payment in a chosen month.
- Overpayments go to the highest-rate part first, or to every part in proportion to its balance.
- When a part is paid off, its payment either moves to the other parts or stops. Moving it means you keep paying the same total from then on; a later rate change can raise that total but never lowers it.

The tests check level payments against the standard repayment formula, and pin an example three-part mortgage (made-up amounts) to its year-end balances, payoff date and the effect of each setting.

## Layout

```
src/shared   schema (zod), the engine, first-run data. Used by both client and server.
src/server   Fastify: GET/PUT /api/scenarios, /healthz, serves the built app.
src/client   React app: comparison, balance chart, scenario editor, year-by-year table.
test         Vitest: the engine, saved-file upgrades and the store.
docs         Screenshots for this README.
```
