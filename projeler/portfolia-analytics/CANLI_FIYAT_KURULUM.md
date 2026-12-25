# Gerçek piyasa verisi

Portfolia farklı veri türlerini, kaynağı ve güncelleme zamanını ayrı tutar.

| Sınıf | Veri sağlayıcı | Gösterim | Durum |
|---|---|---|---|
| BTC, ETH, SOL | CoinGecko | API yenilemesi, genellikle birkaç dakikalık kaynak güncelliği | Anlık borsa emir defteri değildir |
| BIST | Twelve Data (anahtarlı) | Gün sonu (EOD) | Ticari lisans şartlarını kontrol edin |
| BIST | Yahoo Finance deneysel kaynak (yalnızca geliştirmede varsayılan) | Resmî olmayan gecikmeli veri | Garanti edilmez; ticari uygulamaya uygun değildir |
| Gram altın | Twelve Data XAU/USD × USD/TRY / 31,1034768 | Gram/spot **gösterge hesaplaması** | Banka/kuyumcu fiyatı değildir |
| Gram altın | Yahoo çaprazlarından deneme hesaplaması | Resmî olmayan gösterge | Sembol veya kaynak erişimi başarısız olabilir |

Tarayıcı uygulama açıkken 60 saniyede bir API'yi kontrol eder. API'de kısa sunucu önbelleği bulunur. **Her kontrol, her fiyatın son bir dakikaya ait olduğunu garanti etmez.** 

Kaynak kapalıysa veya veri çok eskiyse o varlık portföyün hesaplanmış toplamına katılmaz; “kısmi değerleme” uyarısı verilir. Eksik fiyat sıfır getiri ya da zarar olarak değerlendirilmez.

Üretime çıkmadan önce: Borsa İstanbul lisans ve yeniden dağıtım izinleri, sağlayıcı kota ve gizlilik kuralları, gerçek portföy işlem geçmişi, merkezi veri saklama ve yetkilendirme eklenmelidir.

Resmî kaynaklar:
- https://www.borsaistanbul.com/en/data/data-dissemination
- https://twelvedata.com/exchanges/XIST
- https://support.twelvedata.com/en/articles/12682324-end-of-day-eod-pricing-market-data
- https://legal.yahoo.com/us/en/yahoo/guidelines/ydn/index.html
