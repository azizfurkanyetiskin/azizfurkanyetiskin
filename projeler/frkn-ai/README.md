# FRKN AI

Türkçe ve İngilizce sohbet arayüzü, model yanıtlarını Server-Sent Events (SSE) üzerinden parça parça gösterir. Node.js sunucusu OpenRouter veya OpenAI ile iletişim kurar. Tarayıcı API anahtarını almaz.

## Yerel kurulum

Node.js 22.9+ ile PowerShell'de çalıştırın.

```powershell
Copy-Item .env.example .env
npm run dev
```

[Uygulamayı açın](http://localhost:3000). Gerçek yanıt almak için sunucuyu başlatmadan önce .env içindeki OPENROUTER_API_KEY alanını doldurun. Alternatif olarak AI_PROVIDER değerini openai yapıp OPENAI_API_KEY tanımlayın. Sağlayıcı ücret ve kota uygulayabilir.

## Kod ve testler

- `lib/ai.mjs` istekleri doğrular, kullanım sınırlarını uygular ve model yanıtını aktarır.
- `server.mjs` yerel sunucuyu çalıştırır. Vercel işlevleri `api/` altında aynı mantığı kullanır.
- `npm run check` söz dizimini kontrol eder. `npm test` yerel test sunucularıyla hata, akış ve doğrulama senaryolarını çalıştırır.

Canlıya almadan önce erişim kodunu ve kullanım sınırlarını yapılandırın. Gizli değerleri Git'e eklemeyin.
