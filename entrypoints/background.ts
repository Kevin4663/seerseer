type InspectListingMessage = {
  type: 'INSPECT_LISTING';
  payload: {
    title: string;
    price: number;
    rawText: string;
  };
};

type ListingVerdict = {
  pass: boolean;
  summary: string;
};

type InspectionResponse =
  | { success: true; verdict: ListingVerdict }
  | { success: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isInspectListingMessage(message: unknown): message is InspectListingMessage {
  if (!isRecord(message) || message.type !== 'INSPECT_LISTING' || !isRecord(message.payload)) {
    return false;
  }

  const { title, price, rawText } = message.payload;
  return (
    typeof title === 'string' &&
    typeof price === 'number' &&
    Number.isFinite(price) &&
    typeof rawText === 'string'
  );
}

function isListingVerdict(value: unknown): value is ListingVerdict {
  return (
    isRecord(value) &&
    typeof value.pass === 'boolean' &&
    typeof value.summary === 'string'
  );
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unexpected inspection error';
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener(
    async (message: unknown): Promise<InspectionResponse | undefined> => {
      if (!isInspectListingMessage(message)) {
        return undefined;
      }

      const { title, price, rawText } = message.payload;
      const prompt = `
You are a car listing safety analyzer.
Analyze this listing: "${title}" priced at $${price}.
Text snippet: "${rawText}"

Evaluate for:
1. Salvage/rebuilt titles or parts only
2. Severe mechanical faults (blown head gasket, rod knock, transmission slipping)
3. Obvious scams (deposit requests, out of town seller)

Return ONLY a raw JSON object with this exact schema:
{
  "pass": boolean,
  "summary": string
}
`;

      try {
        const response = await fetch('http://localhost:11434/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'qwen2.5:1.5b',
            prompt,
            format: 'json',
            stream: false,
          }),
        });

        if (!response.ok) {
          throw new Error(`Local analyzer returned HTTP ${response.status}`);
        }

        const data: unknown = await response.json();
        if (!isRecord(data) || typeof data.response !== 'string') {
          throw new Error('Local analyzer returned an invalid response');
        }

        let verdict: unknown;
        try {
          verdict = JSON.parse(data.response);
        } catch {
          throw new Error('Local analyzer returned invalid JSON');
        }

        if (!isListingVerdict(verdict)) {
          throw new Error('Local analyzer returned an invalid verdict');
        }

        return { success: true, verdict };
      } catch (error) {
        return { success: false, error: getErrorMessage(error) };
      }
    },
  );
});
