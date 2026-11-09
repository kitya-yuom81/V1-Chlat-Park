import { headers } from "next/headers";

/**
 * The rider's own address, passed on to the API as `X-Forwarded-For`.
 *
 * Riders never call the API themselves: their phone calls this web server,
 * and this server calls the API. Without this header the API would see one
 * address — this server's — for everyone, and its per-address limits (guest
 * recovery, pay by plate, sign-in) would be shared by every rider at once.
 *
 * The address is the **last** entry of the incoming `X-Forwarded-For`: the one
 * the proxy in front of the web app (Traefik under Coolify) added itself. An
 * entry a client wrote is further left and is ignored, so it cannot be faked.
 * The API trusts exactly one hop (`trust proxy` 1): this web server.
 *
 * Outside a request (a build, a test) there is no address and no header.
 */
export async function forwardedFor(): Promise<Record<string, string>> {
  try {
    const incoming = await headers();
    const chain = incoming.get("x-forwarded-for");
    const ip = chain
      ? chain
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean)
          .at(-1)
      : incoming.get("x-real-ip");
    if (ip && /^[0-9A-Fa-f:.]{2,45}$/.test(ip)) return { "X-Forwarded-For": ip };
  } catch {
    // Not inside a request.
  }
  return {};
}
