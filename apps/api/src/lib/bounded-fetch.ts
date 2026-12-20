/** Fixed provider URLs, no retries, bounded response bodies and one deadline for the entire batch. */
export function boundedFetch(fetcher: typeof fetch, deadline: AbortSignal, maxBytes = 2_000_000): typeof fetch {
  return async (url, init) => {
    const response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.any([deadline, init?.signal ?? AbortSignal.timeout(8000)]) });
    if (!response.ok || !response.body) return response;
    const length = Number(response.headers.get("content-length"));
    if (length > maxBytes) { await response.body.cancel(); throw new Error("provider_response_too_large"); }
    const chunks: Uint8Array[] = [], reader = response.body.getReader(); let bytes = 0;
    try { while (true) { const result = await reader.read(); if (result.done) break; bytes += result.value.byteLength;
      if (bytes > maxBytes) throw new Error("provider_response_too_large"); chunks.push(result.value); } }
    catch (error) { await reader.cancel().catch(() => {}); throw error; }
    return new Response(Buffer.concat(chunks), { status: response.status, headers: response.headers });
  };
}
