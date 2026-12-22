<?php
// Laravel example: keep SERVICE_API_KEY in your server's env, not in frontend code.
use Illuminate\Support\Facades\Http;

function createWhatsAppCampaign(array $campaign, string $idempotencyKey): array
{
    return Http::withToken(config('services.whatsapp_marketing.key'))
        ->withHeaders(['Idempotency-Key' => $idempotencyKey])
        ->timeout(20)
        ->post(rtrim(config('services.whatsapp_marketing.url'), '/').'/v1/campaigns', $campaign)
        ->throw()->json();
}

// Add to your Laravel config/services.php:
// 'whatsapp_marketing' => [
//     'url' => env('WHATSAPP_MARKETING_URL', 'http://127.0.0.1:3190'),
//     'key' => env('WHATSAPP_MARKETING_SERVICE_KEY'),
// ],
