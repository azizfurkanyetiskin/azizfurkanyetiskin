# Portfolia — Portföy Yönetim ve Analiz Platformu v5.1

**Teknolojiler:** Next.js 16, React 19, TypeScript, REST API, OpenAI Responses API veya yerel Ollama.

Tam kurulum: [BASLANGIC.md](./BASLANGIC.md). Veri kaynakları: [CANLI_FIYAT_KURULUM.md](./CANLI_FIYAT_KURULUM.md).

İşlevler: varlık ekleme/düzenleme/silme, takip listesi, piyasa radarı, son fiyat değişimi, gerçek veri geldiğinde grafik, kâr-zarar, risk analizi, stres testi, iki varlığı karşılaştırma, fiyat hedefi, CSV/JSON yedekleme ve analiz asistanı.

Tüm kullanıcıya görünen temel metinler Türkçe. İnternete açılan projede finansal veri ve model kullanım hakları ayrıca doğrulanmalıdır.

## Hızlı başlat

```powershell
$env:Path += ";C:\Program Files\nodejs"
npm.cmd install
npm.cmd run dev
```

API/AI anahtarları için `.env.example` dosyasını `.env.local` olarak kopyalayın. `.env.local` Git'e dahil edilmez.

**Kısıtlar:** Ücretli API anahtarı olmadan lisanslı BIST akışı garanti edilmez. Yahoo deneme kaynağı sadece yerel geliştirmede kullanılmalıdır. OpenAI anahtarı veya yerel Ollama modeli olmadan chatbot kural bazlı çalışır. Giriş, abonelik, çok kiracılı veritabanı henüz kapsam dışındadır.

## Hesaplamaları doğrulama

Node.js 22 veya 24 ile bağımlılıkları kurduktan sonra `npm test` komutu hesaplama ve API senaryolarını, `npm run test:extended` ek veri kaynağı senaryolarını çalıştırır. `npm run check` ayrıca tip kontrolünü ve üretim derlemesini içerir.

Portföy hesaplamaları `lib/analytics.ts`, veri sağlayıcıları `lib/live.ts`, sunucu uçları `app/api` altında yer alır.
