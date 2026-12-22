// Run from YOUR backend, never in browser JavaScript. Use a new key for a new campaign,
// and the SAME key and identical data if your backend retries the same request.
export async function createCampaign({ baseUrl, serviceKey, idempotencyKey, campaign }) {
  const response = await fetch(`${baseUrl}/v1/campaigns`, {
    method: 'POST', headers: { Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(campaign), signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`Marketing service error: ${result.error}`);
  return result;
}
