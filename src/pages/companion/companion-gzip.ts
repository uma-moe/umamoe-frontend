export interface GzipPayloadResult {
  body: Uint8Array | string;
  compressed: boolean;
}

export async function gzipJsonPayload(payload: unknown): Promise<GzipPayloadResult> {
  const json = JSON.stringify(payload);
  if (typeof CompressionStream !== 'function' || typeof TextEncoder !== 'function') {
    return { body: json, compressed: false };
  }

  try {
    const inputBytes = new TextEncoder().encode(json);
    const stream = new CompressionStream('gzip');
    const writer = stream.writable.getWriter();
    const bufferPromise = new Response(stream.readable).arrayBuffer();
    await writer.write(inputBytes);
    await writer.close();
    const buffer = await bufferPromise;
    return {
      body: new Uint8Array(buffer),
      compressed: true
    };
  } catch {
    return { body: json, compressed: false };
  }
}
