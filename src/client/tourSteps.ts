import type { EditorTab } from "./components/ScenarioEditor.js";

export interface TourStep {
  /** The `data-tour` value of the area to highlight. Steps whose area isn't on the page are skipped. */
  target: string;
  /** The editor tab the area is on, opened before the step is shown. */
  tab?: EditorTab;
  title: string;
  body: string;
}

/** The setup tour, in the order someone would fill in their plan. */
export const TOUR_STEPS: TourStep[] = [
  {
    target: "scenarios",
    title: "Your scenarios",
    body: "Each scenario is a version of your plan. Select a name to edit it, and tick the box beside it to include it in the comparison.",
  },
  {
    target: "basics",
    tab: "mortgage",
    title: "Name and first payment",
    body: "Give this scenario a name, and set the month of its first payment. Every date in the plan counts from here.",
  },
  {
    target: "part",
    tab: "mortgage",
    title: "Your mortgage",
    body: "Enter what you owe at the first payment and the years and months left on the term. If your mortgage is split into parts on different deals, enter each one: Add part adds another, and selecting a closed part opens it.",
  },
  {
    target: "part-extras",
    tab: "mortgage",
    title: "Its rate, and when the deal ends",
    body: "Choose fixed, a tracker (the base rate plus a margin) or variable (a discount off the SVR), and enter the rate. Then choose what happens at the end of the deal: it reverts to your lender's standard variable rate (SVR) from the month after the date you enter, and you'll see what the payment goes to. If overpaying too much before then costs a charge, add an early repayment charge at the bottom of the part.",
  },
  {
    target: "lender-rates",
    tab: "mortgage",
    title: "The SVR and base rate",
    body: "Enter your lender's SVR and the Bank of England base rate. Add any base rate changes you expect: trackers follow them, and the SVR moves by as much.",
  },
  {
    target: "overpayments",
    tab: "overpayments",
    title: "Overpayments",
    body: "Add any extra payments: every month, once a year, or one-off. Your results show how much sooner you're mortgage-free and how much interest you save.",
  },
  {
    target: "payment-choices",
    tab: "settings",
    title: "How payments work",
    body: "Choose which parts your overpayments pay off, and what happens to a part's payment once it's paid off. Each option says what it does.",
  },
  {
    target: "results",
    title: "Your results",
    body: "These update as you type: when you'll be mortgage-free, the interest you'll pay, and what overpaying saves. A second scenario shows how it differs from the first.",
  },
  {
    target: "chart",
    title: "Over time",
    body: "The chart shows what's left to pay each month. With two or more scenarios ticked, Difference shows how far ahead or behind each is.",
  },
  {
    target: "years",
    title: "Year by year",
    body: "Each year's interest, payments and balances, and when each part is paid off. Select a year to see every month in it.",
  },
  {
    target: "duplicate",
    title: "Try a what-if",
    body: "Duplicate this scenario, change one thing, such as the overpayment or a new rate, and compare the two side by side. Everything saves as you go.",
  },
];
