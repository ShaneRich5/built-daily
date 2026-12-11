import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Star toggle for one exercise. Sits next to a row's main button, never inside it. */
export function FavoriteButton({
  name,
  selected,
  onToggle,
  className,
}: {
  name: string;
  selected: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={`Favorite ${name}`}
      aria-pressed={selected}
      onClick={onToggle}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-lg",
        selected
          ? "text-amber-600 dark:text-amber-400"
          : "text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200",
        className,
      )}
    >
      <Star className={cn("size-5", selected && "fill-current")} aria-hidden />
    </button>
  );
}
