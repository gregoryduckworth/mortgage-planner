# Mortgage planner

Compare mortgage repayment plans side by side: when each one leaves you mortgage-free, what it costs in interest, and how much overpaying saves. A mortgage can have any number of parts, each with its own amount, rate, term and later rate changes.

Use it online at **[gregoryduckworth.github.io/mortgage-planner](https://gregoryduckworth.github.io/mortgage-planner/)**, where your plans are saved in your own browser, or run it on your own machine or home server, where they're saved to a JSON file. Either way, your figures never leave your device.

![The planner: the scenario editor on the left, on its Mortgage tab with the first part open, and on the right when each compared scenario is paid off, its key figures with the differences from the first plan, and the balance over time](docs/screenshots/overview.png)

<sub>All screenshots use made-up amounts.</sub>

## What it does

- **Scenarios you can compare.** Keep several versions of your plan, such as overpaying yearly or monthly, a different term, or a remortgage. Tick the ones to compare, and see their payoff dates, interest and balances side by side, with each figure that differs from the first plan's marked "£3,293 less" or "more". The chart's Difference view shows how much more or less each plan owes than the first, month by month.
- **Mortgages with several parts.** Each part has its own amount, rate and term (in years and months, or worked out from when a mortgage taken out a while ago started and its original term), plus rate changes, for example for a new deal when you remortgage. One part is open at a time; the others sum themselves up in a sentence, including when each is paid off in your plan.
- **Fixed, tracker and variable deals that revert to the SVR.** A part's rate is fixed, a tracker (the Bank of England base rate plus a margin) or variable (a discount off the lender's standard variable rate). Choose whether it reverts to the SVR at the end of the deal, and when, and you'll see the rate and payment it goes to from the month after. Enter your lender's SVR and the base rate once for the scenario, and add any base rate changes you expect: trackers follow them, and the SVR moves by as much. When a rate change or a deal ending would lower a payment (say, because you've overpaid), choose whether to keep paying the same, so you're mortgage-free sooner, or pay the lender's lower amount.
- **Overpayments.** Each overpayment is monthly, yearly in a month you choose, or a one-off. Choose whether they pay off the highest-rate part first, or every part in proportion to its balance or to its monthly payment (how some lenders split an overpayment you don't direct). With an early repayment charge, a fourth option pays the highest rate first but keeps each part within its yearly allowance, sending the rest to the next part.
- **Overpayment allowance and early repayment charges.** Give a part an early repayment charge, which ends with its deal unless you give it another date, and you're warned in any year your overpayments go over the allowance: 10% of what's owed on 1 January by default, counted for each part or the whole mortgage. The charge's rate starts as the typical one (1% in the deal's final year and 1% more for each year before it, up to 5%), worked out from the time left on the deal. Change it to one rate throughout or your own rate for each year, and the warning shows roughly what going over would cost. Below it, the ways to avoid the charge are ranked by what they'd cost with your figures: moving the extra to the other parts (worked out by running your plan that way, with the interest and mortgage-free date it would change, when to pay each part, and a button to do it), waiting until the charge ends, or paying it.
- **When to pay each part.** While a charge applies and overpayments are kept within the allowance, you're told what to ask your lender for: which part each overpayment goes to and when to switch, such as "Jan to May 2026: £750 a month to Part 3", then where it all goes once the charge ends.
- **When a part is paid off.** Either move its payment to the other parts, keeping your monthly total the same, or let the payment stop. Each option says what it does, and the figures below show when each part is paid off in your plan.
- **A guided tour.** Start tour, at the top of the page, walks through setting up a plan step by step, from your mortgage's parts to comparing a what-if. Each step dims and greys out the rest of the page and marks one area in amber, with a note on what to do there. The marked area stays usable, so you can fill in your figures as you go. Back and Next (or the arrow keys) move between steps, and Escape ends the tour.
- **Results that update as you type.** On a wide screen the results stay in view beside the editor, so each change shows its effect straight away. The editor is split into three tabs (Mortgage, Overpayments and Payment settings), and the Overpayments tab is marked when a year goes over the allowance.
- **Year by year, then month by month.** Click a year in the table to see every monthly payment in it. Each part shows "Paid off" when it's cleared, and years that go over the overpayment allowance are marked.

| A part's rate, and what happens when its deal ends | Over the allowance, and the cheapest way round it |
| --- | --- |
| ![An open mortgage part: its amount and term, then its rate (fixed at 5.4% until December 2028, when it reverts to the 7.49% SVR, with the payment it goes to), then its early repayment charge, which ends with the fixed rate at the typical 3%, 2% and 1% for the years left](docs/screenshots/part.png) | ![The Overpayments tab: a yearly overpayment as a card, then a box showing three years over the allowance on Part 3 with each year's charge, and three ways to avoid it ranked by cost: paying the charge (the cheapest), waiting, or moving the extra to Part 1, with the extra interest and later mortgage-free date that would mean, how much to pay each part each December, and a Move it button](docs/screenshots/charges.png) |

| The Difference view, compared with the first plan | Each year opens up to show its monthly payments |
| --- | --- |
| ![The chart's Difference view: how much less a plan overpaying £750 a month owes than the current plan, month by month, until both are paid off](docs/screenshots/difference.png) | ![The year-by-year table with 2027 opened to show each month's interest, payment, overpayment and balances, the years over the overpayment allowance marked, and Part 3 paid off in 2031](docs/screenshots/year-by-year.png) |

| The settings explained with your own figures | The tour marks one area at a time |
| --- | --- |
| ![The "When a part is paid off" options, each with a line on what it does, and below them when each part is paid off in this plan and where its payment goes](docs/screenshots/explanation.png) | ![The tour on its third step: the first mortgage part marked in amber and usable, the rest of the page dimmed and blurred, and a note below saying what to enter](docs/screenshots/tour.png) |

![The planner in dark mode](docs/screenshots/overview-dark.png)

It works on a phone, and follows your system's light or dark setting.

<img src="docs/screenshots/mobile.png" alt="The planner on a phone, with the results first" width="300">

## Use it online

The GitHub Pages version is the same planner without the server. Your scenarios are saved in your browser's local storage, so:

- nothing you enter is sent anywhere;
- they're there next time you open it in the same browser, but not in another browser or on another device;
- clearing the site's data in your browser deletes them.

A workflow (`.github/workflows/pages.yml`) type-checks, tests and publishes it on every push to `main`. To publish your own copy, fork the repository and set **Settings → Pages → Source** to **GitHub Actions**.

## Run it yourself

```bash
docker compose up -d --build     # http://localhost:3000
```

One Node container serves the app and a small API. Scenarios are saved to `scenarios.json` in the `mortgage-data` volume. On first run you get an example mortgage to edit or replace; Start tour walks you through putting in your own.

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
pnpm test         # Vitest: the engine, allowance, saving and the API
pnpm typecheck
pnpm build        # dist/client + dist/server
pnpm build:pages  # dist/pages: the static GitHub Pages version, saving in the browser
```

In development, scenarios are saved to `data/scenarios.json`, which git ignores.

## How the numbers are worked out

All of it is in `src/shared/simulate.ts`, a pure function with tests in `test/simulate.test.ts`; each month's rates are in `src/shared/rates.ts`, and the allowance check is in `src/shared/allowance.ts`.

- Interest is charged monthly on each part's balance and rounded to the penny.
- Each part pays a level monthly payment over its term, and the last payment clears whatever is left. When its rate changes, the payment is recalculated over the term that's left.
- A part pays its deal rate until the deal ends: the fixed rate, the base rate plus a tracker's margin, or the SVR less a variable deal's discount. From the month after the deal ends it pays the SVR. A base rate change moves trackers from its month, and moves the SVR by the same amount. A rate change replaces all of these from its month on. When a part's payment is worked out again, it can be kept the same if it would fall; what's paid above the lender's figure then counts as an overpayment, including against the allowance.
- Each overpayment is monthly (from one month to another), yearly (in a chosen month, from one year to another) or a one-off payment in a chosen month.
- Overpayments go to the highest-rate part first, or to every part in proportion to its balance or its monthly payment. A part never takes more than it owes; anything left goes to the others.
- The overpayment allowance is checked for each calendar year, against what was owed on 1 January (or at the start, in the first year). Only payments made to a part while its early repayment charge applies count, including payments moved from parts already paid off.
- An early repayment charge's yearly rates are counted back from when it ends: the last rate covers the final 12 months, the one before it the 12 months before that. The typical charge is 1% in the final year, 2% the year before, and so on up to 5%. Once a year's overpayments pass the allowance, each further pound is charged at the rate for the month it's paid in.
- To compare ways of avoiding the charge, moving the extra to the other parts is worked out by running the plan again with each part kept within its allowance, and comparing the interest, charges and payoff date. Waiting is estimated as interest on what's over the allowance, at its part's rate, from when it was planned until the charge ends.
- When a part is paid off, its payment either moves to the other parts or stops. Moving it means you keep paying the same total from then on; a later rate change can raise that total but never lowers it.

The tests check level payments against the standard repayment formula, and pin an example three-part mortgage (made-up amounts) to its year-end balances, payoff date and the effect of each setting.

## Layout

```
src/shared   schema (zod), the engine, first-run data. Used by both client and server.
src/server   Fastify: GET/PUT /api/scenarios, /healthz, serves the built app.
src/client   React app: comparison, balance chart, scenario editor, year-by-year table, guided tour.
             storage.ts saves to the server, or to the browser in the GitHub Pages build.
test         Vitest: the engine, rates, the overpayment allowance, saved-file upgrades, the store and API,
             saving (to the server and the browser), number formats and the tour's note placement.
docs         Screenshots for this README.
```
