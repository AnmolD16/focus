import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import { listBlockedHosts } from "./db";

const execFileAsync = promisify(execFile);

const MARK_START = "# FOCUS-BLOCK-BEGIN";
const MARK_END = "# FOCUS-BLOCK-END";
const HOSTS_PATH = "/etc/hosts";

let blockingActive = false;

export function isBlockingActive(): boolean {
  return blockingActive;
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
    // allow simple domains like x.com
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

export async function applyWebsiteBlocks(): Promise<{ ok: boolean; error?: string }> {
  const hosts = listBlockedHosts().map((r) => r.host);
  if (hosts.length === 0) {
    await clearWebsiteBlocks();
    return { ok: true };
  }

  try {
    const current = fs.readFileSync(HOSTS_PATH, "utf8");
    const cleaned = stripFocusBlock(current);
    const next = `${cleaned.trimEnd()}\n\n${buildBlockLines(hosts)}\n`;
    await writeHostsWithAdmin(next);
    blockingActive = true;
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
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}

export async function syncBlocksForPhase(kind: string | null): Promise<void> {
  if (kind === "work") {
    await applyWebsiteBlocks();
  } else {
    await clearWebsiteBlocks();
  }
}
