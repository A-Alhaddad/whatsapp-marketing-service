# ربط واتساب / Connect WhatsApp

[العربية](#العربية) · [English](#english) · [README](../README.md)

## العربية

### 1. جهّز تطبيق Meta وحساب واتساب

1. افتح [Meta Developers](https://developers.facebook.com/apps/)، وأنشئ تطبيقًا أو اختر تطبيقك الموجود.
2. اختر حالة الاستخدام **Connect with customers through WhatsApp** واربط Business Portfolio الخاص بك.
3. ادخل **Customize use case → Connect on WhatsApp → API Setup**. قد تختلف أسماء القوائم حسب نسخة لوحة Meta.
4. اختر WhatsApp Business / Messaging account، وأضف رقم الإرسال أو رقم الاختبار.
5. انسخ **Phone Number ID** إلى `META_PHONE_NUMBER_ID` و**WhatsApp Business Account ID / Messaging account ID** إلى `META_WABA_ID`.

لرقم موجود على تطبيق WhatsApp Business وتريد إبقاءه على الجوال، تحتاج مسار **Coexistence** للحسابات المؤهلة. تسجيل الرقم بالطريقة التقليدية ليس بديلًا عنه. هذه الخدمة تتصل برقم جرى إعداده بالفعل، ولا تنفذ مسار Coexistence أو Embedded Signup بنفسها.

### 2. جهّز Access Token

للتجربة، زر **Generate access token** في API Setup يولد توكنًا مؤقتًا. للتشغيل المستمر لحسابك:

1. افتح [Business settings](https://business.facebook.com/settings/) ثم **Users → System users**.
2. أنشئ مستخدم نظام أو اختر الموجود، وأسنِد له التطبيق وأصول WhatsApp / Messaging account المطلوبة.
3. اختر **Generate token** وحدد التطبيق ومدة الصلاحية المناسبة.
4. فعّل الصلاحيات المطلوبة: `whatsapp_business_messaging` و`whatsapp_business_management` و`business_management` وفق إرشادات Meta لحسابك.
5. ضع التوكن في `META_ACCESS_TOKEN`، واختر `META_GRAPH_VERSION` المدعومة في تطبيقك.
6. من إعدادات تطبيق Meta انسخ **App Secret** إلى `META_APP_SECRET` للتحقق من إيصالات Webhook.

التوكن وApp Secret سريان؛ احتفظ بهما في `.env` على السيرفر فقط. تشغيل حسابات عملاء آخرين يحتاج صلاحيات واعتماد Meta المناسبين، وتوكنات onboarding الخاصة بكل عميل؛ توكن حسابك ليس إذنًا للوصول إلى حساباتهم.

### 3. اربط Webhook

1. شغّل الخدمة من تعليمات README واترك `DRY_RUN=true` أثناء الإعداد.
2. جهّز رابط HTTPS مثل `https://your-domain.example/webhooks/meta`، ووجّهه إلى مسار الخدمة نفسه. لا تنشر مجلد الخدمة أو `.env` عبر الويب.
3. من **WhatsApp → Configuration** أو **Use cases → Customize → Configuration** أدخل رابط Webhook وقيمة `WEBHOOK_VERIFY_TOKEN` المولّدة بملف `.env`.
4. نفّذ **Verify and save** واشترك بحقل **messages** للحساب الصحيح.
5. تأكد أن الـreverse proxy يمرر الجسم والتوقيع دون تعديل، وأن حد الجسم لا يزيد عن 1MB.

### 4. جهّز القالب

1. أرسل [examples/template.json](../examples/template.json) إلى `POST /v1/templates`، أو أنشئ قالبًا من [WhatsApp Manager](https://business.facebook.com/latest/whatsapp_manager/message_templates).
2. راجع الاسم واللغة والمتغيرات وصنف **MARKETING**، وانتظر موافقة Meta.
3. يمكن جلب الحالة بـ`GET /v1/templates`. القالب التجريبي في المستودع غير معتمد تلقائيًا لحسابك.
4. استخدم نفس عدد ونوع المعاملات في [examples/campaign.json](../examples/campaign.json). مثالنا فيه متغير نصي واحد وزر إلغاء الاشتراك.

إنشاء قالب في وضع المحاكاة لا يرسله إلى Meta. لإنشائه فعليًا أكمل الإعدادات ثم فعّل الوضع الحقيقي، أو أنشئه يدويًا في WhatsApp Manager.

### 5. فعّل الإرسال

أكمل وسيلة الدفع والتسجيل المطلوبة في Meta، ثم غيّر `DRY_RUN=false` وأعد تشغيل الخدمة. ابدأ بمستلم موافق على الاختبار. `accepted` يعني قبول الطلب لدى Meta؛ راقب Webhook حتى `delivered` أو `read`. الرسالة قد تُرفض حتى مع توكن صحيح بسبب قالب غير معتمد أو قيود الحساب أو المستلم أو الفوترة.

## English

### 1. Set up the Meta app and sending account

1. Open [Meta Developers](https://developers.facebook.com/apps/) and create or select your app.
2. Select **Connect with customers through WhatsApp** and connect your Business Portfolio.
3. Open **Customize use case → Connect on WhatsApp → API Setup**. Dashboard labels can vary.
4. Select a WhatsApp Business / Messaging account and register a sending number or test number.
5. Copy the **Phone Number ID** to `META_PHONE_NUMBER_ID` and **WhatsApp Business Account ID / Messaging account ID** to `META_WABA_ID`.

Keeping an existing WhatsApp Business app number active on a phone requires the eligible **Coexistence** onboarding flow. Traditional registration is different. This service connects to an already provisioned account; it does not implement Embedded Signup or Coexistence onboarding.

### 2. Generate an access token

For initial testing, **Generate access token** in API Setup produces a temporary token. For ongoing use with your own business:

1. Open [Business settings](https://business.facebook.com/settings/), then **Users → System users**.
2. Create or select a system user and assign the app and required WhatsApp / Messaging account assets.
3. Select **Generate token**, choose your app and an appropriate expiry.
4. Grant the required `whatsapp_business_messaging`, `whatsapp_business_management` and `business_management` permissions according to Meta's instructions for your account.
5. Save the token as `META_ACCESS_TOKEN` and choose a supported `META_GRAPH_VERSION` from your app dashboard.
6. Save the Meta app's **App Secret** as `META_APP_SECRET` to verify webhook signatures.

Keep tokens and app secrets only in the server environment. Customer accounts require the appropriate Meta app approvals and per-customer onboarding tokens; your own token does not authorize access to other businesses' accounts.

### 3. Configure the webhook

1. Start the service with `DRY_RUN=true` while setting up.
2. Route a public HTTPS URL such as `https://your-domain.example/webhooks/meta` to this service's webhook endpoint. Do not serve the project directory or `.env` as web files.
3. In **WhatsApp → Configuration** or **Use cases → Customize → Configuration**, enter the callback URL and the generated `WEBHOOK_VERIFY_TOKEN` from `.env`.
4. Choose **Verify and save** and subscribe to **messages** for the correct account.
5. Preserve the exact request bytes and signature through the reverse proxy; enforce a maximum body size of 1 MB.

### 4. Prepare an approved template

1. Submit [examples/template.json](../examples/template.json) to `POST /v1/templates`, or create the template in [WhatsApp Manager](https://business.facebook.com/latest/whatsapp_manager/message_templates).
2. Check its name, language, variables and **MARKETING** category, then wait for Meta approval.
3. Query `GET /v1/templates` to view its status. Repository examples are not pre-approved in your account.
4. Match its parameters in [examples/campaign.json](../examples/campaign.json). The example uses one body text parameter and an unsubscribe quick reply.

Creating a template in dry-run mode never sends it to Meta. Configure live mode before submitting a real template, or create it manually in WhatsApp Manager.

### 5. Enable real sending

Complete Meta's payment and number-registration requirements, set `DRY_RUN=false` and restart. Start with a recipient who agreed to receive the test. `accepted` means Meta accepted the API request; follow webhook receipts until `delivered` or `read`. A valid token alone does not ensure delivery: template status, account restrictions, recipient limits and billing also apply.

Official references: [Quick start](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started), [tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens), [webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview).
