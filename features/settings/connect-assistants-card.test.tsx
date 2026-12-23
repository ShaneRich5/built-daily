import { mcpServerUrl } from "./mcp-server-url";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import {
  ConnectAssistantsCard,
  type ConnectAssistantsCardProps,
} from "./connect-assistants-card";

function setup() {
  const props: ConnectAssistantsCardProps = {
    serverUrl: mcpServerUrl(new URL("https://built-daily-two.vercel.app")),
    tokens: [{ id: "one", label: "Laptop", createdAt: null, lastUsedAt: null }],
    loaded: true,
    busy: false,
    error: null,
    newToken: null,
    onGenerate: vi.fn(),
    onRevoke: vi.fn(),
    onDismissNewToken: vi.fn(),
  };
  const view = render(<ConnectAssistantsCard {...props} />);
  return { user: userEvent.setup(), props, ...view };
}

it("offers sign-in guides without opening token management", async () => {
  const { user, props } = setup();
  expect(props.serverUrl).toBe("https://builtdaily.devcorestudios.com/api/mcp");
  expect(screen.getByText(props.serverUrl)).toBeVisible();
  expect(screen.getByText("Generate token")).not.toBeVisible();
  for (const name of ["Claude", "ChatGPT", "Codex CLI", "Other MCP clients"]) {
    const summary = screen.getByText(name);
    await user.click(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
  }
  expect(
    screen.getByText("codex mcp add built-daily --url " + props.serverUrl),
  ).toBeVisible();
  expect(screen.getByText("codex mcp login built-daily")).toBeVisible();
  expect(props.onGenerate).not.toHaveBeenCalled();
});

it("keeps one-time copy, dismissal and confirmed revocation behind Developer Tools", async () => {
  const { user, props, rerender } = setup();
  screen.getByText("Developer Tools").focus();
  await user.keyboard("{Enter}");
  await user.type(screen.getByLabelText("Token name"), " Local CLI ");
  await user.click(screen.getByText("Generate token"));
  expect(props.onGenerate).toHaveBeenCalledWith("Local CLI");
  rerender(<ConnectAssistantsCard {...props} newToken="synthetic-secret" />);
  expect(screen.getByText("synthetic-secret")).toBeVisible();
  expect(screen.getByRole("button", { name: "Copy token" })).toBeVisible();
  await user.click(screen.getByText("I’ve copied it"));
  expect(props.onDismissNewToken).toHaveBeenCalledOnce();
  rerender(<ConnectAssistantsCard {...props} />);
  expect(screen.queryByText("synthetic-secret")).toBeNull();
  await user.click(screen.getByLabelText("Revoke Laptop"));
  expect(props.onRevoke).not.toHaveBeenCalled();
  await user.click(screen.getByText("Revoke"));
  expect(props.onRevoke).toHaveBeenCalledWith("one");
});

it.each([
  "http://localhost:3000",
  "http://127.0.0.1:4000",
  "http://[::1]:3001",
])("keeps the local MCP origin for %s", (origin) => {
  expect(mcpServerUrl(new URL(origin))).toBe(origin + "/api/mcp");
});

it("uses the production endpoint without a browser or on a hosted alias", () => {
  const url = "https://builtdaily.devcorestudios.com/api/mcp";
  expect(mcpServerUrl()).toBe(url);
  expect(mcpServerUrl(new URL("https://localhost.example.com"))).toBe(url);
  expect(mcpServerUrl(new URL(url))).toBe(url);
});
