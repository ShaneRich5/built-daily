import type { DriveStep } from "driver.js";

/**
 * Every step of the first-run tour, in order. Edit copy and order here.
 *
 * Steps point at `data-tour="…"` attributes rather than class names, so
 * restyling a card can't silently break the tour. A step whose element isn't
 * on the page (e.g. no recent workouts yet) is skipped, not shown floating.
 */
export const HOME_TOUR_STEPS: DriveStep[] = [
  {
    popover: {
      title: "Welcome to Built Daily",
      description:
        "A quick look around. It takes about 30 seconds, and you can skip anytime.",
    },
  },
  {
    element: '[data-tour="home-start"]',
    popover: {
      title: "Start here",
      description:
        "Start today’s planned workout, pick a template, or log any activity in a few taps.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: '[data-tour="home-week"]',
    popover: {
      title: "Your week at a glance",
      description:
        "Each day you show up fills in. Hitting your weekly goal keeps your streak going.",
      side: "top",
      align: "start",
    },
  },
  {
    element: '[data-tour="home-recent"]',
    popover: {
      title: "Recent workouts",
      description: "Tap any past workout to see it again or repeat it.",
      side: "top",
      align: "start",
    },
  },
  {
    element: '[data-tour="tab-planner"]',
    popover: {
      title: "Plan ahead",
      description: "Drop workouts onto the days you want to train.",
      side: "top",
      align: "center",
    },
  },
  {
    element: '[data-tour="tab-groups"]',
    popover: {
      title: "Train together",
      description:
        "Invite a friend or two and see when you both showed up. Totally optional.",
      side: "top",
      align: "center",
    },
  },
  {
    element: '[data-tour="tab-progress"]',
    popover: {
      title: "See your progress",
      description: "Body weight, goals and your history, all in one place.",
      side: "top",
      align: "center",
    },
  },
  {
    element: '[data-tour="account-menu"]',
    popover: {
      title: "That’s it",
      description:
        "Settings and history live here. You can replay this tour anytime under Help.",
      side: "bottom",
      align: "end",
    },
  },
];
