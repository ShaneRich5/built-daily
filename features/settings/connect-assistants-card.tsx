"use client";

import { ChevronDown, KeyRound, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import type { McpTokenSummary } from "@/lib/mcp-token-repository";
import {
  CopyField,
  ErrorLine,
  SettingsSection,
  primaryButton,
  secondaryButton,
} from "@/features/settings/settings-ui";

export type ConnectAssistantsCardProps = {
  loaded: boolean;
  tokens: McpTokenSummary[];
  busy: boolean;
  error: string | null;
  /** The address a remote MCP client points at. */
  serverUrl: string;
  /** A token that was just made: shown once, then gone. */
  newToken: string | null;
  onGenerate: (label: string) => void;
  onRevoke: (id: string) => void;
  onDismissNewToken: () => void;
};

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function tokenMeta(t: McpTokenSummary): string {
  const created = formatDate(t.createdAt);
  const used = formatDate(t.lastUsedAt);
  return [
    created ? `Created ${created}` : null,
    used ? `Last used ${used}` : "Never used",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ConnectAssistantsCard(props: ConnectAssistantsCardProps) {
  const [developerOpen, setDeveloperOpen] = useState(Boolean(props.newToken));
  const [label, setLabel] = useState("");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    props.onGenerate(label.trim() || "Local testing");
    setLabel("");
  }

  return (
    <SettingsSection id="connect-heading" title="Connect AI assistants">
      <div className="flex flex-col gap-3 p-4 text-sm text-zinc-700 dark:text-zinc-300">
        <p>
          Choose your assistant below and sign in to Built Daily when prompted.
          You can connect without generating a token.
        </p>
        <CopyField label="MCP server URL" value={props.serverUrl} wrap />
        <p className="text-xs">
          Only connect assistants you trust. They can read training data, edit
          workouts, cancel plans and delete activities.
        </p>
      </div>
      <Guide name="Claude">
        <li>
          Open Connectors in Claude on the web or desktop. Choose + Add → Add
          custom connector.
        </li>
        <li>
          Paste the server URL above and select Continue. Check the name is
          Built Daily.
        </li>
        <li>Choose OAuth and Automatic registration (DCR), then select Add.</li>
        <li>
          Select Connect, review access and authorize Built Daily. Enable the
          connector in your chat.
        </li>
      </Guide>
      <Guide name="ChatGPT">
        <li>
          Open{" "}
          <a
            className="underline"
            href="https://chatgpt.com/plugins"
            target="_blank"
            rel="noopener noreferrer"
          >
            ChatGPT Plugins
          </a>{" "}
          and choose + → Add custom MCP server.
        </li>
        <li>
          Name it Built Daily, paste the server URL above, choose OAuth and
          select Create as a plugin.
        </li>
        <li>
          Review access and sign in. If tools are missing later, open the
          connection, select Refresh and start a new chat.
        </li>
      </Guide>
      <Guide name="Codex CLI">
        <li>
          Run this command in your terminal.
          <CopyField
            label="Add server"
            value={`codex mcp add built-daily --url ${props.serverUrl}`}
            wrap
          />
        </li>
        <li>
          Follow the browser prompts. If sign-in doesn’t open, run the login
          command.
          <CopyField label="Sign in" value="codex mcp login built-daily" wrap />
        </li>
        <li>
          Open Codex and use <code>/mcp</code> to check the connection.
        </li>
      </Guide>
      <Guide name="Other MCP clients">
        <li>
          Add a remote MCP server using Streamable HTTP and paste the server URL
          above.
        </li>
        <li>
          Choose OAuth with dynamic client registration, then sign in and review
          access. Your client or workspace must support custom servers.
        </li>
      </Guide>
      <div className="border-t border-zinc-200 p-4 text-sm dark:border-zinc-800">
        <p className="font-medium">Check the connection</p>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Ask “What workouts do I have planned this week in Built Daily? Don’t
          change anything.”
        </p>
      </div>
      <button
        type="button"
        className={
          summaryClass + " border-t border-zinc-200 dark:border-zinc-800"
        }
        aria-expanded={developerOpen}
        aria-controls="developer-tools"
        onClick={() => {
          setDeveloperOpen(!developerOpen);
          setConfirmingId(null);
        }}
      >
        Developer Tools
        <ChevronDown
          aria-hidden
          className={developerOpen ? "size-4 rotate-180" : "size-4"}
        />
      </button>
      <div id="developer-tools" hidden={!developerOpen}>
        <div className="flex flex-col gap-3 px-4 pb-4">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            For local testing, use a personal access token as a bearer token
            with the server URL above. Anyone with the token can read and change
            your data until you revoke it. Keep it out of chats, screenshots and
            source control.
          </p>
          {props.newToken ? (
            <div className="flex flex-col gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
              <p className="text-[13px] font-medium text-amber-900 dark:text-amber-200">
                Copy it now. You won’t see this token again.
              </p>
              <CopyField label="Token" value={props.newToken} wrap />
              <button
                type="button"
                onClick={props.onDismissNewToken}
                className={`${secondaryButton} self-start`}
              >
                I’ve copied it
              </button>
            </div>
          ) : (
            <form
              onSubmit={onSubmit}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <label htmlFor="token-label" className="sr-only">
                Token name
              </label>
              <input
                id="token-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Name it, e.g. Local testing"
                maxLength={80}
                disabled={!props.loaded || props.busy}
                className="h-11 w-full min-w-0 rounded-[10px] sm:flex-1 border border-zinc-200 bg-white px-3 text-[15px] text-zinc-900 placeholder:text-zinc-400 focus-visible:border-zinc-900 focus-visible:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:border-zinc-100"
              />
              <button
                type="submit"
                disabled={!props.loaded || props.busy}
                className={primaryButton}
              >
                <KeyRound className="size-4" aria-hidden />
                Generate token
              </button>
            </form>
          )}
          <ErrorLine message={props.error} />
        </div>

        <div className="border-t border-zinc-100 px-4 pt-3 pb-1 dark:border-zinc-800">
          <h3 className="text-[13px] font-medium text-zinc-900 dark:text-zinc-50">
            Your tokens
          </h3>
          {!props.loaded ? (
            <p className="py-3 text-[13px] text-zinc-500">Loading…</p>
          ) : props.tokens.length === 0 ? (
            <p className="py-3 text-[13px] text-zinc-500">
              None yet. Tokens you make show up here.
            </p>
          ) : (
            <ul className="flex flex-col">
              {props.tokens.map((t) => {
                const name = t.label || "Untitled token";
                return (
                  <li
                    key={t.id}
                    className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-t border-zinc-100 py-2.5 first:border-t-0 dark:border-zinc-800"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-zinc-900 dark:text-zinc-50">
                        {name}
                      </span>
                      <span className="block text-xs text-zinc-500">
                        {tokenMeta(t)}
                      </span>
                    </span>
                    {confirmingId === t.id ? (
                      <span className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmingId(null)}
                          className={secondaryButton}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={props.busy}
                          onClick={() => {
                            setConfirmingId(null);
                            props.onRevoke(t.id);
                          }}
                          className="inline-flex h-10 items-center rounded-[10px] bg-red-600 px-3 text-[13px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          Revoke
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={props.busy}
                        onClick={() => setConfirmingId(t.id)}
                        aria-label={`Revoke ${name}`}
                        className="inline-flex size-10 items-center justify-center rounded-[10px] text-zinc-500 hover:bg-zinc-100 hover:text-red-600 disabled:opacity-50 dark:hover:bg-zinc-900"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </SettingsSection>
  );
}

const summaryClass =
  "flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-medium text-zinc-900 dark:text-zinc-50 [&::-webkit-details-marker]:hidden";

function Guide({ name, children }: { name: string; children: ReactNode }) {
  return (
    <details className="group border-t border-zinc-200 dark:border-zinc-800">
      <summary className={summaryClass}>
        {name}
        <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
      </summary>
      <ol className="list-decimal space-y-2 pr-4 pb-4 pl-9 text-sm text-zinc-600 dark:text-zinc-400">
        {children}
      </ol>
    </details>
  );
}
