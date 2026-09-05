export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function validateUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new AppError("Informe um endereço HTTP ou HTTPS válido.");
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password)
    throw new AppError(
      "Informe um endereço HTTP ou HTTPS sem autenticação embutida no domínio.",
    );
  return url;
}
export function playableUrl(input: string): URL {
  const url = validateUrl(input);
  if (
    typeof location !== "undefined" &&
    location.protocol === "https:" &&
    url.protocol === "http:"
  )
    throw new AppError(
      "Este provedor usa HTTP. Abra o Bitv por HTTP para conectar sua biblioteca.",
    );
  return url;
}
export async function directFetch(input: string, { timeout = 60000 } = {}) {
  const url = playableUrl(input);
  try {
    const response = await fetch(url.href, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new AppError(
        `O provedor respondeu HTTP ${response.status}. Confira o endereço e o acesso à sua conta.`,
        response.status,
      );
    }
    return { response, url: response.url || url.href };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (
      error instanceof Error &&
      ["TimeoutError", "AbortError"].includes(error.name)
    )
      throw new AppError(
        "O provedor demorou para responder. Tente novamente.",
        504,
      );
    throw new AppError(
      "O navegador não conseguiu acessar o provedor. Confira a conexão e se ele permite acesso direto por outros sites (CORS).",
      502,
    );
  }
}
export async function readLimited(
  response: Response,
  maxBytes = 128 * 1024 * 1024,
): Promise<string> {
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new AppError(
      "A resposta do provedor excedeu o tamanho permitido.",
      413,
    );
  }
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new AppError(
          "A resposta do provedor excedeu o tamanho permitido.",
          413,
        );
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    return chunks.join("") + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}
