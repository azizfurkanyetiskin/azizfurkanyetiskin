# Portfolia v5 — Windows kurulumu ve doğrulama

## 1. Önceki sunucuyu durdur

Eski v4 terminalinde **Ctrl + C**. Yeni ZIP'i başka bir klasöre çıkart ve VS Code'da bu klasörü aç.

## 2. Çalıştır

VS Code > Terminal > Yeni Terminal:

```powershell
$env:Path += ";C:\Program Files\nodejs"
npm.cmd install
npm.cmd run dev
```

Tarayıcı: http://localhost:3000

## 3. Kontrol et

Önce çalışan geliştirme sunucusunu **Ctrl + C** ile durdur; sonra aynı terminalde:

```powershell
$env:Path += ";C:\Program Files\nodejs"
npm.cmd run check
```

`check` TypeScript tip kontrolü, temel testler, yeni entegrasyon testleri ve üretim derlemesini sırayla çalıştırır. İşlem bitince tekrar `npm.cmd run dev` komutunu çalıştır.

## 4. BIST fiyatları

- v5 **yerel geliştirme ortamında** (`npm run dev`) lisans gerektirmeyen *deneme erişiminde* Yahoo Finance'in **resmî olmayan** gecikmeli fiyatını çekmeyi dener. Bu kaynak anlık BIST akışı değildir; engellenebilir, hız sınırlanabilir ve ticari sunumda izinsiz kullanılamaz.
- Veriler gelmezse `Veri yok` görünür; uygulama fiyat uydurmaz.
- Üretim için Borsa İstanbul'un lisanslı veri sağlayıcısını kullan. Twelve Data'nın sağladığı BIST verileri gün sonudur ve plan/izin gerekir.
- `.env.local` dosyasına `TWELVEDATA_API_KEY` ekle, sonraki `npm run dev` başlatmasında anahtar okunur.
- Geçerli sağlayıcı, verinin kaynağı ve zamanını **Piyasa Radarı** bölümünde fiyat etiketinin üzerinde görürsün.

## 5. Yapay zekâ — iki gerçek seçenek

**Seçenek A: OpenAI API**

```powershell
Copy-Item .env.example .env.local
notepad .env.local
```

`OPENAI_API_KEY=` satırına kendi OpenAI API anahtarını yaz. Kaydet. Sunucuyu **Ctrl+C** ile durdurup yeniden `npm.cmd run dev` başlat. Bu ücretli API tüketebilir; ChatGPT aboneliği API kullanım kredisi anlamına gelmez. Anahtarı burada sohbetle paylaşma veya GitHub'a ekleme.

**Seçenek B: Bilgisayarda yerel yapay zekâ — Ollama**

1. https://ollama.com/download/windows adresinden Ollama'yı kur.
2. Windows terminalinde `ollama pull qwen2.5:7b` (yaklaşık 4,7 GB model) komutunu çalıştır.
3. `.env.local` dosyasındaki `OLLAMA_ENABLED=true` ve `OLLAMA_MODEL=qwen2.5:7b` satırlarını ayarla. `OPENAI_API_KEY` boş kalmalı.
4. Next.js sunucusunu durdurup yeniden başlat.
5. **Akıllı Analist** ekranında `Yerel model` ve yeşil bağlantı durumu görünmeli. Yanıt etiketinde `Model destekli yanıt` yazmalı.

Bağlantı kapalıysa **Kurallı analiz** açıkça gösterilir; gerçek yapay zekâ gibi taklit edilmez. Yayımlanan sunucuda yetkisiz model kullanımını önlemek için `AI_DEMO_TOKEN` belirlemeniz gerekir. Üretim ortamı için ayrıca kullanıcı kimliği, kota ve rate-limit eklenmelidir.

## 6. Son kontrol

- **Genel Bakış:** değerler ve kâr-zarar güncel piyasa kaynaklarından geliyorsa görünür.
- **Piyasa Radarı:** BIST, kripto, altın kaynağı ve tarih etiketleri; 7/30/90 günlük grafikler.
- **Risk ve Analiz:** dağılım ve stres senaryoları.
- **Akıllı Analist:** kural bazlı veya gerçek model ile bağlama duyarlı sohbet.
- **Ayarlar ve Veriler:** JSON/CSV yedek, geri yükleme, pozisyon düzenleme.
- **REST API:** `/api/market`, `/api/health`, `/api/analyze`, `/api/history`, `/api/insights`.

Bu sürüm yatırım tavsiyesi vermez ve banka/borsa hesabına bağlanmaz. Veriler tarayıcıda saklanır; aynı cihazın farklı tarayıcısında otomatik görünmez.
