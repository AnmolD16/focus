import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import { listBlockedHosts } from "./db";

const execFileAsync = promisify(execFile);

const MARK_START = "# FOCUS-BLOCK-BEGIN";
const MARK_END = "# FOCUS-BLOCK-END";
const HOSTS_PATH = "/etc/hosts";

let blockingActive = false;
/** True after we've successfully applied blocks this app launch (or adopted leftovers). */
let appliedThisLaunch = false;

export function isBlockingActive(): boolean {
  return blockingActive;
}

export function hostsHasFocusBlock(): boolean {
  try {
    return fs.readFileSync(HOSTS_PATH, "utf8").includes(MARK_START);
  } catch {
    return false;
  }
}

export function normalizeHost(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (!value) return null;

  value = value.replace(/^https?:\/\//, "");
  value = value.split("/")[0] ?? "";
  value = value.split("?")[0] ?? "";
  value = value.replace(/^www\./, "");
  value = value.replace(/:\d+$/, "");

  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) && value !== "localhost") {
    if (!/^[a-z0-9.-]+$/i.test(value) || !value.includes(".")) {
      return null;
    }
  }

  return value;
}

function buildBlockLines(hosts: string[]): string {
  const lines: string[] = [MARK_START];
  for (const host of hosts) {
    lines.push(`127.0.0.1 ${host}`);
    lines.push(`127.0.0.1 www.${host}`);
    lines.push(`::1 ${host}`);
    lines.push(`::1 www.${host}`);
  }
  lines.push(MARK_END);
  return lines.join("\n");
}

function stripFocusBlock(content: string): string {
  const start = content.indexOf(MARK_START);
  const end = content.indexOf(MARK_END);
  if (start === -1 || end === -1 || end < start) {
    return content.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
  }
  const before = content.slice(0, start).trimEnd();
  const after = content.slice(end + MARK_END.length).trimStart();
  return `${before}\n${after}`.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

function desiredHostsContent(current: string, hosts: string[]): string {
  const cleaned = stripFocusBlock(current);
  return `${cleaned.trimEnd()}\n\n${buildBlockLines(hosts)}\n`;
}

async function writeHostsWithAdmin(nextContent: string): Promise<void> {
  const tmpPath = `/tmp/focus-hosts-${process.pid}.txt`;
  fs.writeFileSync(tmpPath, nextContent, "utf8");

  const script = `
set src to POSIX file "${tmpPath}"
do shell script "cp " & quoted form of POSIX path of src & " ${HOSTS_PATH} && dscacheutil -flushcache && killall -HUP mDNSResponder" with administrator privileges
`;

  try {
    await execFileAsync("osascript", ["-e", script]);
  } finally {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
  }
}

/** On startup: notice leftover Focus blocks without rewriting /etc/hosts. */
export function adoptExistingBlocks(): void {
  try {
    const current = fs.readFileSync(HOSTS_PATH, "utf8");
    if (current.includes(MARK_START)) {
      blockingActive = true;
      appliedThisLaunch = true;
    }
  } catch {
    blockingActive = false;
  }
}

/**
 * Apply blocks. Skips the admin prompt if hosts already match.
 * Pass force=true when the block list changed while already active.
 */
export async function applyWebsiteBlocks(
  options: { force?: boolean } = {}
): Promise<{ ok: boolean; error?: string }> {
  const hosts = listBlockedHosts().map((r) => r.host);

  if (hosts.length === 0) {
    // Nothing to block — only clear if we currently have Focus entries.
    return clearWebsiteBlocks();
  }

  try {
    const current = fs.readFileSync(HOSTS_PATH, "utf8");
    const next = desiredHostsContent(current, hosts);

    if (!options.force && current === next) {
      blockingActive = true;
      appliedThisLaunch = true;
      return { ok: true };
    }

    // Already applied this launch and content unchanged enough — skip re-prompt.
    if (!options.force && appliedThisLaunch && blockingActive && current.includes(MARK_START)) {
      return { ok: true };
    }

    await writeHostsWithAdmin(next);
    blockingActive = true;
    appliedThisLaunch = true;
    return { ok: true };
  } catch (err) {
    blockingActive = false;
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}

export async function clearWebsiteBlocks(): Promise<{ ok: boolean; error?: string }> {
  try {
    const current = fs.readFileSync(HOSTS_PATH, "utf8");
    if (!current.includes(MARK_START)) {
      blockingActive = false;
      return { ok: true };
    }
    const next = stripFocusBlock(current);
    await writeHostsWithAdmin(next);
    blockingActive = false;
    appliedThisLaunch = false;
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}

/**
 * - work: apply blocks (password if hosts need updating)
 * - break / idle: clear blocks so you can browse/read (e.g. Safari)
 * - quit: also clears via main before-quit
 */
export async function syncBlocksForPhase(kind: string | null): Promise<void> {
  if (kind === "work") {
    await applyWebsiteBlocks();
    return;
  }
  // Breaks and abandoned sessions: unblock so Safari/reading works.
  await clearWebsiteBlocks();
}
