/**
 * OCR providers. The image bytes are only ever held in memory for the length
 * of one request; nothing here writes them to disk or a database.
 */

export interface OcrProvider {
  readonly name: string;
  /** Returns the plain text found in the document. */
  readText(bytes: Uint8Array, contentType: string): Promise<string>;
}

export class OcrQuotaError extends Error {}
export class OcrFailedError extends Error {}

const API_VERSION = '2024-11-30';
const MODEL = 'prebuilt-read';

interface AnalyzeResultResponse {
  status: string;
  analyzeResult?: { content?: string };
  error?: { message?: string };
}

/**
 * Azure Document Intelligence, REST API 2024-11-30.
 * POST .../documentModels/prebuilt-read:analyze with { base64Source }, then
 * poll the Operation-Location header until status is "succeeded" or "failed".
 * The F0 (free) tier reads at most the first 2 pages and 4 MB per file.
 */
export class AzureOcrProvider implements OcrProvider {
  readonly name = 'azure-document-intelligence';

  constructor(
    private readonly endpoint: string,
    private readonly key: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  async readText(bytes: Uint8Array): Promise<string> {
    const base = this.endpoint.replace(/\/+$/, '');
    const url = `${base}/documentintelligence/documentModels/${MODEL}:analyze?_overload=analyzeDocument&api-version=${API_VERSION}&pages=1-2`;
    const start = await this.fetchImpl(url, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': this.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ base64Source: Buffer.from(bytes).toString('base64') }),
    });
    if (start.status === 429) throw new OcrQuotaError('The free OCR quota is used up for now.');
    if (start.status !== 202) throw new OcrFailedError(`OCR request failed with HTTP ${start.status}`);
    const operationUrl = start.headers.get('operation-location');
    if (!operationUrl) throw new OcrFailedError('OCR response had no Operation-Location header');

    // Typical read time is a few seconds; give up after ~20 s so the API request can't hang.
    for (let attempt = 0; attempt < 20; attempt++) {
      const retryAfter = Number(start.headers.get('retry-after')) || 1;
      await this.sleep(Math.min(retryAfter, 2) * 1000);
      const poll = await this.fetchImpl(operationUrl, { headers: { 'Ocp-Apim-Subscription-Key': this.key } });
      if (poll.status === 429) throw new OcrQuotaError('The free OCR quota is used up for now.');
      if (!poll.ok) throw new OcrFailedError(`OCR polling failed with HTTP ${poll.status}`);
      const body = (await poll.json()) as AnalyzeResultResponse;
      if (body.status === 'succeeded') return body.analyzeResult?.content ?? '';
      if (body.status === 'failed') throw new OcrFailedError(body.error?.message ?? 'OCR failed');
    }
    throw new OcrFailedError('OCR took too long');
  }
}

/**
 * Used only when no Azure key is configured (local development and tests).
 * It does not pretend to read the image: it returns text the developer
 * supplies, and the API marks results from it as coming from the dev provider.
 */
export class DevOcrProvider implements OcrProvider {
  readonly name = 'dev';
  constructor(private readonly text = 'Date of Issue: 10/12/2024\nExpiry Date: 09/12/2026') {}
  async readText(): Promise<string> {
    return this.text;
  }
}
