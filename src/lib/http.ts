export async function parseApiJson<T>(res: Response): Promise<T & { error?: string }> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const rawText = await res.text().catch(() => '');
    if (res.status === 404) {
      throw new Error(
        'Backend API (/api) returned 404 Not Found. On Render or other hosts, deploy as a Node Web Service running server.ts rather than a Static Site.'
      );
    }
    throw new Error(rawText.slice(0, 140) || `Server responded with HTTP ${res.status}`);
  }
  return (await res.json()) as T & { error?: string };
}
