import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export async function checkAccess(env, JwtApiAuth, request = fetch) {
  const apiKey = env.WEB_EXT_API_KEY?.trim();
  const apiSecret = env.WEB_EXT_API_SECRET?.trim();
  if (!apiKey || !apiSecret) return { error: "Missing Mozilla signing credentials." };
  if (!/^user:\d+:\d+$/.test(apiKey) || /\s/.test(apiSecret)) {
    return { error: "Invalid Mozilla credential format. Copy both fields from the same API key." };
  }
  try {
    const auth = new JwtApiAuth({ apiKey, apiSecret });
    const response = await request("https://addons.mozilla.org/api/v5/accounts/profile/", {
      headers: { Authorization: await auth.getAuthHeader() },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    await response.body?.cancel();
    if (response.status !== 200) return { error: `Mozilla authentication returned HTTP ${response.status}.` };
    return { apiKey, apiSecret };
  } catch {
    return { error: "Could not complete the Mozilla authentication check." };
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const modules = join(process.env.RUNNER_TEMP, "amo", "node_modules");
  // Use the exact JWT implementation of the pinned signer for both requests.
  const { JwtApiAuth } = await import(join(modules, "web-ext/lib/util/submit-addon.js"));
  const result = await checkAccess(process.env, JwtApiAuth);
  const status = result.error || "Mozilla authentication accepted.";
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, status + "\n");
  if (result.error) {
    console.error("::error::" + status);
    process.exitCode = 1;
  } else if (process.argv[2] === "sign") {
    const child = spawnSync(join(modules, ".bin/web-ext"), process.argv.slice(2), {
      stdio: "inherit",
      env: { ...process.env, WEB_EXT_API_KEY: result.apiKey, WEB_EXT_API_SECRET: result.apiSecret },
    });
    process.exitCode = child.status ?? 1;
  } else {
    console.log(status);
  }
}
