export interface Env {
  API_BASE_URL: string;
  CRON_SECRET: string;
}

interface ProcessResponse {
  success?: boolean;
  data?: {
    processed?: number;
    sent?: number;
    failed?: number;
  };
}

export default {
  async scheduled(
    _event: unknown,
    env: Env,
    _ctx: { waitUntil(promise: Promise<unknown>): void }
  ): Promise<void> {
    if (!env.CRON_SECRET || !env.API_BASE_URL) {
      console.error(
        JSON.stringify({
          ok: false,
          category: "MISSING_CONFIGURATION",
        })
      );
      return;
    }

    const baseUrl = env.API_BASE_URL.replace(/\/+$/, "");
    const endpoint = `${baseUrl}/api/v1/internal/admissions/notifications/process`;

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.CRON_SECRET}`,
          "Content-Type": "application/json",
        },
      });

      if (!res.ok) {
        console.error(
          JSON.stringify({
            ok: false,
            category: "HTTP_ERROR",
            status: res.status,
          })
        );
        return;
      }

      const payload = (await res.json().catch(() => null)) as ProcessResponse | null;
      console.log(
        JSON.stringify({
          ok: true,
          status: res.status,
          processed: payload?.data?.processed ?? null,
          sent: payload?.data?.sent ?? null,
          failed: payload?.data?.failed ?? null,
        })
      );
    } catch {
      console.error(
        JSON.stringify({
          ok: false,
          category: "NETWORK_ERROR",
        })
      );
    }
  },
};
