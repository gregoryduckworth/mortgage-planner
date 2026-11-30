# Mortgage planner

Compare mortgage repayment plans side by side: when each one leaves you mortgage-free, what it costs in interest, and how much overpaying saves. A mortgage can have any number of parts: for each, enter when its payments started, what you owe now and its rate, and the planner works out the rest from your settings.

Use it at **[gregoryduckworth.github.io/mortgage-planner](https://gregoryduckworth.github.io/mortgage-planner/)**. Your plans are saved in your own browser, and your figures never leave your device.

![The planner: the scenario editor on the left, on its Mortgage tab with the first part open, and on the right when each compared scenario is paid off, its key figures with the differences from the first plan, and the balance over time](docs/screenshots/overview.png)

<sub>All screenshots use made-up amounts.</sub>

## What it does

- **Scenarios you can compare.** Keep several versions of your plan, such as overpaying yearly or monthly, a different term, or a remortgage. Tick the ones to compare, and see their payoff dates, interest and balances side by side, with each figure that differs from the first plan's marked "£3,293 less" or "more". The chart's Difference view shows how much more or less each plan owes than the first, month by month.
- **Parts you enter in three figures.** For each part, enter when its payments started, what you owe now and its rate (or, for a part that starts later, what you'd borrow then, to see what it would cost and when it would be paid off). The planner works out the term left, when its deal ends and what the payment goes to then, and its early repayment charge, from the scenario's settings: the usual term (25 years to start with), how long deals last (5 years) and the charge (typical). A part that differs, such as a 2-year fix, a tracker or one with the charges from its mortgage offer, can change any of these for itself. One part is open at a time; the others sum themselves up in a sentence, including when each is paid off in your plan.
- **Deals that end.** A part's rate is fixed, a tracker (the Bank of England base rate plus a margin) or variable (a discount off the lender's standard variable rate). When a deal ends, the part either reverts to the SVR or you remortgage onto a new rate you enter, a setting for the whole scenario. Enter your lender's SVR and the base rate once, and add any base rate changes you expect: trackers follow them, and the SVR moves by as much. When a new rate would lower a payment, you keep paying the same, so you're mortgage-free sooner.
- **Overpayments.** Each overpayment is monthly, yearly in a month you choose, or a one-off. Choose whether they pay off the highest-rate part first, or every part in proportion to its balance or to its monthly payment (how some lenders split an overpayment you don't direct). With an early repayment charge, a fourth option pays the highest rate first but keeps each part within its yearly allowance, sending the rest to the next part.
- **Overpayment allowance and early repayment charges.** While a part's deal lasts, you're warned in any year your overpayments go over the allowance: 10% of what's owed on 1 January by default, counted for each part or the whole mortgage. The charge is the typical one (1% in the deal's final year and 1% more for each year before it, up to 5%) unless you give a part its own rate for each year, listed from its start as Year 1, Year 2 as mortgage offers list them, and the warning shows roughly what going over would cost. Below it, the ways to avoid the charge are ranked by what they'd cost with your figures: moving the extra to the other parts (worked out by running your plan that way, with the interest and mortgage-free date it would change, when to pay each part, and a button to do it), waiting until the charge ends, or paying it.
- **When to pay each part.** While a charge applies and overpayments are kept within the allowance, you're told what to ask your lender for: which part each overpayment goes to and when to switch, such as "Jan to May 2026: £750 a month to Part 3", then where it all goes once the charge ends.
- **When a part is paid off.** Its payment moves to the other parts, so your monthly total stays the same and they're paid off sooner.
- **A guided tour.** Start tour, at the top of the page, walks through setting up a plan step by step, from your mortgage's parts to comparing a what-if. Each step dims and greys out the rest of the page and marks one area in amber, with a note on what to do there. The marked area stays usable, so you can fill in your figures as you go. Back and Next (or the arrow keys) move between steps, and Escape ends the tour.
- **Results that update as you type.** On a wide screen the results stay in view beside the editor, so each change shows its effect straight away. The editor is split into three tabs (Mortgage, Overpayments and Settings), and the Overpayments tab is marked when a year goes over the allowance.
- **Year by year, then month by month.** Click a year in the table to see every monthly payment in it. Each part shows "Paid off" when it's cleared, and years that go over the overpayment allowance are marked.

| A part: when it started, what's owed and its rate, and what that comes to | Over the allowance, and the cheapest way round it |
| --- | --- |
| ![An open mortgage part: payments started January 2024, £40,000 owed now at 5.4%. Below, what that comes to: 23 years left at the first payment, fixed for 5 years until December 2028 and then the 7.49% SVR, and a typical early repayment charge of 5% falling to 1%. Below that, opened up, the part's own term, rate type, deal length and a charge for each year from Year 1](docs/screenshots/part.png) | ![The Overpayments tab: a yearly overpayment as a card, then a box showing three years over the allowance on Part 3 with each year's charge, and three ways to avoid it ranked by cost: paying the charge (the cheapest), waiting, or moving the extra to Part 1, with the extra interest and later mortgage-free date that would mean, how much to pay each part each December, and a Move it button](docs/screenshots/charges.png) |

| The Difference view, compared with the first plan | Each year opens up to show its monthly payments |
| --- | --- |
| ![The chart's Difference view: how much less a plan overpaying £750 a month owes than the current plan, month by month, until both are paid off](docs/screenshots/difference.png) | ![The year-by-year table with 2027 opened to show each month's interest, payment, overpayment and balances, and the years over the overpayment allowance marked](docs/screenshots/year-by-year.png) |

| The settings each part follows | The tour marks one area at a time |
| --- | --- |
| ![The Settings tab: the usual 25-year term and 5-year deal, reverting to the SVR when a deal ends, the typical early repayment charge, then the lender's SVR and base rate](docs/screenshots/settings.png) | ![The tour on its third step: the first mortgage part marked in amber and usable, the rest of the page dimmed and blurred, and a note below saying to enter when its payments started, what you owe now and its rate](docs/screenshots/tour.png) |

![The planner in dark mode](docs/screenshots/overview-dark.png)

It works on a phone, and follows your system's light or dark setting.

<img src="docs/screenshots/mobile.png" alt="The planner on a phone, with the results first" width="300">

## Where your plans are kept

Your plans are saved in your browser's local storage, so:

- nothing you enter is sent anywhere;
- they're there next time you open the planner in the same browser, but not in another browser or on another device;
- clearing the site's data in your browser deletes them.

**Save to a file**, at the top of the page, downloads them as `mortgage-plans.json`, for a backup or to move them to another browser, where **Open a file** loads them. Open a file also reads the `scenarios.json` the earlier, server-based version of the planner saved, converting it as it loads.

A workflow (`.github/workflows/pages.yml`) type-checks, tests and publishes the planner to GitHub Pages on every push to `main`. To publish your own copy, fork the repository and set **Settings → Pages → Source** to **GitHub Actions**.

## Develop

Needs Node 24 and pnpm.

```bash
pnpm install
pnpm dev          # the app on :5173 (Vite)
pnpm test         # Vitest: the engine, plans and their conversion, the allowance and saving
pnpm typecheck
pnpm build        # dist: the static site GitHub Pages publishes
pnpm preview      # serve dist locally
```

In development, plans are saved in that browser's local storage for `localhost:5173`.

## How the numbers are worked out

All of it is in `src/shared/simulate.ts`, a pure function with tests in `test/simulate.test.ts`; each month's rates are in `src/shared/rates.ts`, and the allowance check is in `src/shared/allowance.ts`. `src/shared/plan.ts` turns each part's start, amount, rate and settings into what they take.

- A part's term left is its term (the usual one, or its own) less the payments made between its start and the scenario's first payment. Its deal ends the usual number of years (or its own length) after its start.
- A part that starts after the scenario's first payment, such as a new mortgage or further borrowing you're weighing up, owes nothing until then. Its amount is borrowed in its first month and repaid over its whole term from then. While other parts still owe, the monthly total rises by its payment.

- Interest is charged monthly on each part's balance and rounded to the penny.
- Each part pays a level monthly payment over its term, and the last payment clears whatever is left. When its rate changes, the payment is recalculated over the term that's left.
- A part pays its deal rate until the deal ends: the fixed rate, the base rate plus a tracker's margin, or the SVR less a variable deal's discount. From the month after the deal ends it pays the SVR, or the new rate if the scenario remortgages. A base rate change moves trackers from its month, and moves the SVR by the same amount. When a part's payment is worked out again and would fall, it's kept the same; what's paid above the lender's figure counts as an overpayment, including against the allowance.
- Each overpayment is monthly (from one month to another), yearly (in a chosen month, from one year to another) or a one-off payment in a chosen month.
- Overpayments go to the highest-rate part first, or to every part in proportion to its balance or its monthly payment. A part never takes more than it owes; anything left goes to the others.
- The overpayment allowance is checked for each calendar year, against what was owed on 1 January (or at the start, in the first year). Only payments made to a part while its early repayment charge applies count, including payments moved from parts already paid off.
- An early repayment charge lasts as long as the deal. Its yearly rates are counted from the part's start: the first covers its first 12 months, and so on, so a deal that isn't whole years has a short final year. The typical charge is 1% in the final year, 2% the year before, and so on up to 5%. Once a year's overpayments pass the allowance, each further pound is charged at the rate for the month it's paid in.
- To compare ways of avoiding the charge, moving the extra to the other parts is worked out by running the plan again with each part kept within its allowance, and comparing the interest, charges and payoff date. Waiting is estimated as interest on what's over the allowance, at its part's rate, from when it was planned until the charge ends.
- When a part is paid off, its payment moves to the other parts, so you keep paying the same total from then on; a later rate change can raise that total but never lowers it.

The tests check level payments against the standard repayment formula, and pin an example three-part mortgage (made-up amounts) to its year-end balances, payoff date and the effect of each setting.

## Layout

```
src/shared   plans and their conversion (plan.ts), the engine, its schema (zod), first-run data.
src/client   React app: comparison, balance chart, scenario editor, year-by-year table, guided tour.
             storage.ts saves to the browser, and reads and writes plans files.
test         Vitest: the engine, rates, plans and their conversion, the overpayment allowance, saving,
             number formats and the tour's note placement.
docs         Screenshots for this README.
```
