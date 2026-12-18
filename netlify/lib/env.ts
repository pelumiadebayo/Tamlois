type NetlifyEnvironment = {
  env: { get(name: string): string | undefined };
};

export class EnvironmentConfigurationError extends Error {
  constructor(public readonly variableName: string) {
    super(`Missing required server configuration: ${variableName}`);
    this.name = "EnvironmentConfigurationError";
  }
}

function netlifyRuntime() {
  return (globalThis as typeof globalThis & { Netlify?: NetlifyEnvironment })
    .Netlify;
}

export function readEnvironment(name: string) {
  return netlifyRuntime()?.env.get(name) ?? process.env[name];
}

export function requireEnvironment(name: string) {
  const value = readEnvironment(name)?.trim();
  if (!value) throw new EnvironmentConfigurationError(name);
  return value;
}

export function booleanEnvironment(name: string, fallback: boolean) {
  const value = readEnvironment(name)?.trim().toLowerCase();
  if (!value) return fallback;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`Invalid boolean server configuration: ${name}`);
}

export function allowedFrontendOrigins() {
  return requireEnvironment("ALLOWED_FRONTEND_ORIGINS")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

export function webhookSigningSecrets() {
  return (readEnvironment("PAYSTACK_WEBHOOK_SECRET") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}
