import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CalendarLegend } from "@/features/home/calendar-legend";

function openGuide() {
  render(<CalendarLegend />);
  fireEvent.click(screen.getByRole("button", { name: "Calendar guide" }));
  return screen.getByRole("dialog", { name: "Calendar guide" });
}

const expectClosed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

describe("CalendarLegend", () => {
  it("keeps plan statuses out of the page until the guide is open", () => {
    render(<CalendarLegend />);
    expect(screen.getByText("Goal hit")).toBeInTheDocument();
    for (const status of ["Planned", "In progress", "Missed"])
      expect(screen.queryByText(status)).not.toBeInTheDocument();
  });

  it("explains logged and planned symbols in the guide", () => {
    const guide = openGuide();
    for (const text of [
      "Did both on the same day",
      "Met your weekly goal",
      "Scheduled for later",
      "Started but not finished",
      "Planned day passed without a workout",
    ])
      expect(guide).toHaveTextContent(text);
  });

  it("closes with the X", async () => {
    openGuide();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await expectClosed();
  });

  it("closes with Escape", async () => {
    fireEvent.keyDown(openGuide(), { key: "Escape" });
    await expectClosed();
  });
});
