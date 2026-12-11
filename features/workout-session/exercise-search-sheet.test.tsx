import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ExerciseSearchSheet } from "@/features/workout-session/exercise-search-sheet";

const onAdd = vi.fn();

function Sheet({ initial }: { initial: string[] | null }) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set(initial ?? []));
  return (
    <ExerciseSearchSheet
      open
      onOpenChange={() => {}}
      mode={{ kind: "add", afterName: null, room: 40 }}
      suggested={[]}
      recent={[]}
      favorites={
        initial
          ? {
              ids,
              error: null,
              toggle: (id) =>
                setIds((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(id)) next.add(id);
                  return next;
                }),
            }
          : null
      }
      onAdd={onAdd}
      onReplace={() => {}}
    />
  );
}

const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("ExerciseSearchSheet favorites", () => {
  it("stars an exercise without picking it, then lists it under Favorites", () => {
    render(<Sheet initial={[]} />);
    click("Favorite Barbell bench press");
    expect(
      screen.getByRole("button", { name: "Pick exercises to add" }),
    ).toBeDisabled();
    click("Favorites");
    expect(screen.getAllByRole("button", { name: /^Favorite / })).toHaveLength(
      1,
    );
  });

  it("explains an empty list and leads back to all exercises", () => {
    render(<Sheet initial={["bench"]} />);
    click("Favorites");
    click("Favorite Barbell bench press");
    expect(screen.getByText(/No favorites yet/)).toBeInTheDocument();
    click("Browse all exercises");
    expect(
      screen.getAllByRole("button", { name: /^Favorite / }).length,
    ).toBeGreaterThan(50);
  });

  it("still searches the whole catalog while Favorites is selected", () => {
    render(<Sheet initial={["bench"]} />);
    click("Favorites");
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "deadlift" },
    });
    expect(
      screen.getAllByRole("button", { name: /^Favorite .*deadlift/i }).length,
    ).toBeGreaterThan(0);
  });

  it("hides stars when signed out", () => {
    render(<Sheet initial={null} />);
    expect(screen.queryByRole("button", { name: /^Favorite/ })).toBeNull();
  });
});
