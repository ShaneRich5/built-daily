import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { PlannedWorkoutEditor } from "@/features/planner/planned-workout-editor";

/** Saving is a no-op in Storybook (no signed-in user). */
const meta = {
  title: "Planner/Edit planned workout",
  component: PlannedWorkoutEditor,
  // The editor navigates with next/navigation's app router.
  parameters: { nextjs: { appDirectory: true } },
} satisfies Meta<typeof PlannedWorkoutEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FromTemplate: Story = {
  args: {
    entryId: "entry",
    when: "Tomorrow · Sat, Jan 2",
    initialLabel: "Back & Arms",
    templateName: "Back & Arms",
    initialLines: [
      {
        lineId: "1",
        exerciseId: "seated-row-machine",
        nameSnapshot: "Seated row machine",
        metric: "weight_reps",
        targetSets: 3,
      },
      {
        lineId: "2",
        exerciseId: "lat-pulldown",
        nameSnapshot: "Lat pulldown",
        metric: "weight_reps",
        targetSets: 3,
      },
    ],
  },
};
