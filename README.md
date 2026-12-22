# WhatsApp Marketing Service

[العربية](#العربية) · [English](#english) · [ربط واتساب / WhatsApp setup](docs/WHATSAPP_SETUP.md)

## العربية

خدمة HTTP مستقلة يمكن دمجها من Laravel أو Node.js أو Flutter عبر الباك إند أو أي مشروع آخر. تستخدم **Meta WhatsApp Cloud API** للإرسال إلى الأفراد؛ نشر قناة واتساب بالـQR مسار منفصل.

## ما الموجود؟

- إعداد بيانات Meta من `.env`، دون أسرار مضمّنة في الكود.
- جلب القوالب وإنشاء قالب تسويقي وإرسال قالب معتمد: نصوص، صورة وروابط وأزرار عبر `components` الرسمية.
- حملات من 1 إلى 500 مستلم، مع بيانات موافقتهم ومتغيرات مختلفة لكل مستلم.
- طابور محفوظ على القرص، إرسال متسلسل، إلغاء بقية الحملة، ومنع تكرار الطلب بـ`Idempotency-Key`.
- متابعة قبول Meta والإرسال والتسليم والقراءة والفشل عبر Webhook موقّع.
- إلغاء الاشتراك بالكلمات `STOP` و`UNSUBSCRIBE` و`إيقاف` و`إلغاء`، أو quick reply يحمل `STOP_MARKETING`.
- وضع محاكاة افتراضي لا يتصل بـMeta ولا يرسل رسائل فعلية، واختبارات ببيانات وهمية فقط.
- لا تعتمد الخدمة على قاعدة بيانات المزاد أو مستخدميه أو Laravel أو مزوّد مدفوع إضافي.

## التشغيل السريع

المطلوب Node.js حديث؛ يفضّل إصدار LTS الحالي. الحد الأدنى التقني 20.19. لا توجد حزم تشغيل خارجية.

```sh
npm run setup
# عدّل .env محليًا؛ لا ترفعه إلى GitHub
npm start
```

أو Docker:

```sh
npm run setup
docker compose up -d --build
```

الخدمة تبدأ على `http://127.0.0.1:3190`، و`DRY_RUN=true` افتراضيًا. يقوم setup بإنشاء مفتاح داخلي وتوكن تحقق عشوائيين داخل ملف خاص بصلاحية 600، ولا يطبعهما.

## مكان إضافة بيانات API

افتح `.env` وأدخل:

| الحقل | وظيفته |
|---|---|
| `META_ACCESS_TOKEN` | Access Token لحساب Meta، ويفضل System User token للتشغيل المستمر |
| `META_PHONE_NUMBER_ID` | معرّف رقم الإرسال، وليس رقم الهاتف نفسه |
| `META_WABA_ID` | معرّف حساب WhatsApp Business / Messaging account |
| `META_GRAPH_VERSION` | نسخة Graph API المدعومة في تطبيقك بصيغة `vXX.0` |
| `META_APP_SECRET` | App Secret للتحقق من توقيع Webhook |
| `WEBHOOK_VERIFY_TOKEN` | قيمة تحقق تنسخها من هذا الملف إلى إعدادات Webhook في Meta |
| `SERVICE_API_KEY` | مفتاح خاص بين مشروعك وهذه الخدمة؛ **ليس** توكن Meta |

اختر نسخة Graph الحالية من لوحة Meta؛ لم نثبت نسخة افتراضية قد تصبح قديمة. بيانات رقم اختبار Meta تُضاف بنفس الحقول. استخدام رقم حقيقي يحتاج وسيلة دفع وقوالب تسويق معتمدة وموافقة المستلمين.

للتشغيل الفعلي، أكمل جميع الحقول ثم غيّر `DRY_RUN=false` وأعد تشغيل الخدمة. حملات المحاكاة القديمة لا تُرسل عند تفعيل الوضع الفعلي، والحملات الفعلية تبقى متوقفة إذا شغّلت وضع المحاكاة.

## دمجها في أي مشروع

يرسل باك إند مشروعك الطلبات مع:

```http
Authorization: Bearer YOUR_SERVICE_API_KEY
Content-Type: application/json
Idempotency-Key: campaign-2026-001
```

لا تضع المفتاح داخل تطبيق Flutter أو JavaScript على المتصفح. استدع الخدمة من الباك إند الخاص بمشروعك. الخدمة ترفض طلبات API التي تحمل `Origin` ولا تفعّل CORS.

### إرسال رسالة أو حملة

أرسل `POST /v1/campaigns` بمحتوى [examples/campaign.json](examples/campaign.json). للرسالة الواحدة ضع مستلمًا واحدًا. غيّر الرقم والتاريخ والموافقة الفعلية قبل الإرسال الحقيقي. القالب `weekly_offer` مثال، ولا يأتي معتمدًا في حسابك.

```json
{
  "template": { "name": "weekly_offer", "language": "ar", "components": [] },
  "recipients": [
    { "to": "+966500000000", "consent": {
      "granted": true, "source": "account-marketing-checkbox", "at": "2026-01-01T00:00:00Z"
    } }
  ]
}
```

يمكن لكل مستلم إضافة `components` خاصة به؛ وعند غيابها تستخدم `template.components`. في مثال القالب ذي المتغير استخدم معاملات المثال الكامل، ولا تترك المصفوفة فارغة. صور الهيدر تمرر كمعامل `image` برابط HTTPS عام أو بمعرّف وسائط Meta؛ رفع الوسائط نفسه يتم من مشروعك أو Meta.

الرد `202` يعني **تسجيل الحملة**. حالة `accepted` تعني قبول Meta، **ولا تعني التسليم**. احفظ `campaign.id` ثم اطلب `GET /v1/campaigns/{id}` لمعرفة النتائج. مثال العميل: [JavaScript](examples/client.mjs) و[Laravel/PHP](examples/client.php).

استخدم نفس مفتاح idempotency ونفس المحتوى عند إعادة محاولة نفس الطلب. تغيير المحتوى بنفس المفتاح يرجع `409`. لا تنشئ حملة جديدة لتعويض حالة `unknown` قبل التأكد من حساب Meta، فقد تكون الرسالة وصلت.

### الواجهات

| الطلب | المسار | الوصف |
|---|---|---|
| GET | `/health` | فحص الحياة دون مفتاح؛ لا يعرض إعدادات |
| GET | `/v1/status` | وضع التجربة واكتمال الإعدادات دون كشف أسرار |
| GET | `/v1/templates?after=...` | القوالب مع cursor للصفحة التالية |
| POST | `/v1/templates` | إنشاء قالب `MARKETING`؛ مثال [template.json](examples/template.json) |
| POST | `/v1/campaigns` | تسجيل حملة، مع `Idempotency-Key` |
| GET | `/v1/campaigns/{id}` | النتائج لكل مستلم |
| POST | `/v1/campaigns/{id}/cancel` | إلغاء ما لم يبدأ إرساله؛ body يساوي `{}` |
| POST | `/v1/suppressions` | منع إرسال جديد لرقم: `{"to":"+966500000000"}` |
| GET/POST | `/webhooks/meta` | تحقق Meta وإيصالاتها؛ توقيع App Secret بدل المفتاح الداخلي |

إنشاء القالب لا يعني اعتماده. في الوضع الفعلي، تتحقق الخدمة أن القالب `APPROVED` ومن فئة `MARKETING` وبنفس اللغة قبل تسجيل الحملة؛ وقد ترفض Meta الإرسال لاحقًا إذا تغير القالب أو كانت هناك قيود.

أضف Quick Reply للقالب ثم مرّر معامل الزر عند الإرسال ليكون إلغاء الاشتراك قابلًا للتعرّف:

```json
{ "type": "button", "sub_type": "quick_reply", "index": "0",
  "parameters": [{ "type": "payload", "payload": "STOP_MARKETING" }] }
```

## إعداد Webhook

وجّه مسار HTTPS عامًا، مثل `https://your-domain.example/webhooks/meta`، من reverse proxy إلى `/webhooks/meta` في الخدمة. اترك `/v1/*` على شبكة الباك إند فقط. في Meta أدخل `WEBHOOK_VERIFY_TOKEN` واشترك بحقل **messages** للحساب الصحيح. الخدمة تتحقق من توقيع `X-Hub-Signature-256` على البايتات الأصلية، وتطابق الحساب ورقم الإرسال قبل أي تعديل.

المحادثات العادية لا تُخزّن؛ تُقرأ كلمات إلغاء الاشتراك فقط. دعم المستلمين هنا مبني على أرقام E.164؛ لا تدعم هذه النسخة حملات BSUID أو أسماء المستخدمين التي لا تحتوي رقم هاتف.

## حالات الرسالة والاستعادة

- `queued` / `sending`: في الطابور / بدأت المحاولة.
- `simulated`: تجربة فقط، لا يوجد إرسال أو تكلفة Meta.
- `accepted`: Meta أعطت معرّف رسالة؛ ننتظر الإيصال.
- `sent` / `delivered` / `read`: حالات Webhook.
- `failed`: رفض مؤكد أو فشل تسليم؛ `error` يعرض كودًا دون محتوى خاص.
- `unknown`: انقطع الاتصال أو تعطلت العملية أثناء الإرسال. **لا توجد إعادة إرسال تلقائية** لهذه الحالة.
- `suppressed` / `cancelled`: لم يُرسل بسبب إلغاء الاشتراك أو إلغاء الحملة.

`processing=finished` يعني انتهاء معالجة الطابور، وليس أن جميع الرسائل وصلت؛ اقرأ `counts` وحالات المستلمين. إلغاء الحملة لا يسحب رسالة سبق إرسالها.

## التخزين والتشغيل

- ملف JSON محلي، كتابة ذرية مع fsync، وملف قفل يمنع تشغيل نسختين على نفس المجلد.
- شغّل **عملية واحدة فقط**، وعلى قرص محلي؛ هذه النسخة ليست لخوادم متعددة أو قرص شبكي. للحجم الكبير استبدل Store بقاعدة بيانات وطابور موزعين.
- التخزين يحتوي أرقام المستلمين وإثبات الموافقة والإيصالات. احمه ونسخه الاحتياطية؛ ليس مشفّرًا على القرص تلقائيًا. بيانات Meta تبقى في البيئة فقط.
- عند توقف مفاجئ قد يبقى `data/service.lock`. تأكد أن **لا عملية تستخدم نفس DATA_DIR** قبل إزالة ملف القفل وحده ثم إعادة التشغيل؛ الإرسال المعلّق يتحول إلى `unknown`.
- Docker يحتاج نفس الإجراء داخل volume إذا حصل crash قبل إزالة القفل. لا تحذف `state.json` لاستعادة الخدمة.
- حد الدفعة 500 وحد الحملات المحفوظة 10,000. قبل الوصول إليه، أوقف الخدمة وأرشف البيانات وفق سياسة الاحتفاظ، مع الاحتفاظ بسجل منع التكرار وإلغاء الاشتراك.
- `SEND_INTERVAL_MS` افتراضيًا 1000؛ هذا تنظيم سرعة فقط، وليس بديلًا لحد Meta اليومي أو حد التسويق لكل مستلم. أخطاء المزود لا تعاد تلقائيًا.
- شغّل خلف HTTPS عند الربط عبر شبكة، وحدد حجم الجسم عند reverse proxy بـ1MB. لا تنشر ملفات `.env` أو `data`.

هذه نسخة **حساب Meta واحد لكل تثبيت**. لتشغيل كل عضو بتوكنه، شغّل تثبيتًا منفصلًا لكل حساب، أو أضف لاحقًا طبقة multi-tenant وتسجيل دخول وعزل بيانات. Embedded Signup وCoexistence واعتماد تطبيق Tech Provider ليست مفعّلة بمجرد تثبيت هذا المشروع.

## الاختبار

```sh
npm test
npm run check
```

الاختبارات تستخدم حسابات وهمية وMock لـMeta ولا ترسل إلى أي رقم حقيقي. لا يلزم Access Token لتشغيلها. الإرسال الفعلي والعودة بإيصالاته يحتاجان اختبارًا بحسابك بعد إضافة المفاتيح.

## مراجع Meta

- [بدء Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
- [Access Tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens)
- [القوالب](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview)
- [Webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview)

لا يحتوي المستودع أي مفاتيح أو بيانات مستلمين من المزاد الحر. رسوم Meta والقوالب المعتمدة والموافقة على التسويق مسؤولية الحساب الذي ستربطه.

---

## English

A standalone HTTP service for **Meta WhatsApp Cloud API marketing messages**. Connect it to Laravel, Node.js or any other backend without importing the marketplace application or its database. Phone and Flutter clients call your backend; they must not contain the service key or Meta token.

### Features

- Send approved marketing templates with text, media headers, URLs and buttons using Meta's `components` format.
- Create and list templates; queue campaigns with 1–500 recipients and per-recipient parameters.
- Persist campaigns, consent records, idempotency keys, suppressions and delivery receipts on local disk.
- Track Meta acceptance separately from sent, delivered, read, failed and unknown outcomes.
- Verify Meta webhook signatures and scope events to the configured account and sending number.
- Honor STOP/unsubscribe messages and a `STOP_MARKETING` quick reply; allow cancellation of unsent recipients.
- Default to dry-run simulation. No production credentials or actual customer data are included.
- Zero runtime npm dependencies; run directly with Node.js or use the included Docker Compose file.

### Quick start

Use a supported Node.js LTS release. The technical minimum is Node.js 20.19.

```sh
git clone https://github.com/A-Alhaddad/whatsapp-marketing-service.git
cd whatsapp-marketing-service
npm run setup
# Edit .env locally before enabling live sending.
npm start
```

`setup` creates a private `.env` with random internal API and webhook verification keys. It never prints secrets. The service listens on `127.0.0.1:3190` and starts with `DRY_RUN=true`.

For Docker:

```sh
npm run setup
docker compose up -d --build
```

### Connect your WhatsApp account

Follow the [Arabic and English setup guide](docs/WHATSAPP_SETUP.md) to create or select a Meta app, connect your WhatsApp account, generate a system-user token, register the webhook and submit your marketing template.

Fill these values in `.env`:

| Variable | Purpose |
|---|---|
| `META_ACCESS_TOKEN` | Your Meta access token, preferably a system-user token for ongoing operation |
| `META_PHONE_NUMBER_ID` | Sending phone number ID, not the actual phone number |
| `META_WABA_ID` | WhatsApp Business / Messaging account ID |
| `META_GRAPH_VERSION` | A currently supported Graph API version for your app, e.g. `vXX.0` |
| `META_APP_SECRET` | Meta app secret used to validate webhook signatures |
| `WEBHOOK_VERIFY_TOKEN` | Verification string you also enter in Meta's webhook settings |
| `SERVICE_API_KEY` | Internal bearer key used by your backend to call this service |

The Graph version deliberately has no default; choose a supported version from your Meta app dashboard. Test-account credentials use the same fields. Live sending requires a registered number, an eligible account, a payment method where applicable, an approved marketing template and recipient consent. Once configured, set `DRY_RUN=false` and restart.

### Integrate with your project

Every `/v1/*` endpoint requires:

```http
Authorization: Bearer YOUR_SERVICE_API_KEY
```

For a new campaign, call `POST /v1/campaigns` with JSON and a stable `Idempotency-Key` header of 8–128 characters. Use [examples/campaign.json](examples/campaign.json) as the payload. One recipient creates a single-message campaign. The example number is a placeholder; replace it and supply actual consent evidence before live sending.

```json
{
  "template": { "name": "your_approved_template", "language": "ar", "components": [] },
  "recipients": [{
    "to": "+966500000000",
    "consent": { "granted": true, "source": "marketing-opt-in-checkbox", "at": "2026-01-01T00:00:00Z" }
  }]
}
```

Supply the exact components required by your approved template. `recipients[].components` overrides the shared template parameters for that recipient. Image headers can use a public HTTPS image URL or an existing Meta media ID; media upload is handled by your project or Meta, not by this service.

The response includes `campaign.id`. Poll `GET /v1/campaigns/{id}` for progress. `202` means queued; `accepted` means Meta assigned a message ID, **not** that the message was delivered. `processing=finished` means the queue was processed; inspect recipient statuses for delivery outcomes.

Reuse the same idempotency key and identical payload if your backend retries a request. A changed payload with the same key returns `409`. Do not create a new campaign to resend `unknown` outcomes before checking Meta; the original message may already have been accepted.

Integration examples: [JavaScript backend client](examples/client.mjs), [Laravel/PHP client](examples/client.php), [template creation](examples/template.json).

### HTTP endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Minimal public liveness response |
| GET | `/v1/status` | Simulation mode and configuration flags, without secrets |
| GET | `/v1/templates?after=...` | List templates with optional pagination cursor |
| POST | `/v1/templates` | Create a MARKETING template; approval is handled by Meta |
| POST | `/v1/campaigns` | Queue a campaign; requires `Idempotency-Key` |
| GET | `/v1/campaigns/{id}` | Get recipient-level outcomes |
| POST | `/v1/campaigns/{id}/cancel` | Cancel recipients not yet started; send `{}` |
| POST | `/v1/suppressions` | Suppress a recipient using `{"to":"+966500000000"}` |
| GET/POST | `/webhooks/meta` | Meta challenge verification and signed events |

### Webhooks and unsubscribe

Expose only `/webhooks/meta` over HTTPS through your reverse proxy, for example `https://your-domain.example/webhooks/meta`. Keep `/v1/*` on your backend network. Enter `WEBHOOK_VERIFY_TOKEN` in Meta's configuration and subscribe to the **messages** field for the correct account.

The service validates `X-Hub-Signature-256` over the unmodified request bytes before reading events. Receipt updates cannot move a read message backwards to delivered/sent. A matching STOP message or quick reply suppresses future queued sends. The sample campaign passes the `STOP_MARKETING` payload for the sample template's unsubscribe button.

### Persistence, safety and scope

- One configured Meta account per installation, one process per data directory, local disk only. Multi-tenant login, per-member credentials, Embedded Signup and Coexistence onboarding are separate integrations.
- The atomic JSON store is suitable for modest workloads. Use a database and distributed queue before scaling across processes or hosts.
- The data directory contains recipient numbers, consent records and receipts. Protect it and its backups; at-rest encryption is not built in. Meta secrets remain in environment variables and are never returned through the API.
- A lock prevents two writers. After a crash, confirm that no process uses the directory before removing **only** `service.lock`. Keep `state.json`. Interrupted sends recover as `unknown` and are never automatically resent.
- Dry-run campaigns never turn into live sends when configuration changes. Live campaigns pause when the service runs in dry-run mode.
- `SEND_INTERVAL_MS=1000` throttles execution, but does not override Meta's account limits, per-user marketing restrictions or charges. Failed and uncertain messages are not automatically retried.
- A campaign supports at most 500 recipients; the store holds at most 10,000 campaigns. Archive while stopped under your retention policy, preserving suppressions and idempotency history.
- Phone-based E.164 recipients are supported. BSUID/username-only targeting is outside this version's scope.
- Use HTTPS for cross-network deployment. The service rejects browser-origin API requests, does not enable CORS and caps request bodies at 1 MB.

### Tests and verification

```sh
npm test
npm run check
```

Tests use mock Meta responses and fictional numbers. They cover idempotency, consent, delivery ordering, account isolation, signed webhooks, crash recovery, cancellation and suppression without actual WhatsApp sends. A live account test still requires your credentials and an approved template. Docker deployment files are included; Docker runtime must be available to build them.

### Meta documentation

- [Cloud API quick start](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
- [Access tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens)
- [Templates](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview)
- [Webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview)
