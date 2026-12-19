<div align="center">

# 🛡️ UyumNet

### Kurumsal Sürdürülebilirlik, Uygunluk ve İzlenebilirlik Platformu

*ESG & Uyum Takip Sistemi: Beyan → Kanıt → Onay → Değiştirilemez Denetim İzi*

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-PGlite-4169E1?logo=postgresql&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)

</div>

---

## 📌 İçindekiler

1. [Proje Nedir?](#-proje-nedir)
2. [Neden Bu Projeyi Yaptım?](#-neden-bu-projeyi-yaptım)
3. [Kimler İçin?](#-kimler-için)
4. [Temel Özellikler](#-temel-özellikler)
5. [Kullanıcı Rolleri](#-kullanıcı-rolleri)
6. [Bir Beyanın Yaşam Döngüsü](#-bir-beyanın-yaşam-döngüsü)
7. [Kullanılan Diller ve Teknolojiler](#-kullanılan-diller-ve-teknolojiler)
8. [Mimari](#️-mimari)
9. [Güvenlik ve Değiştirilemezlik](#-güvenlik-ve-değiştirilemezlik)
10. [Uyum Skoru Nasıl Hesaplanır?](#-uyum-skoru-nasıl-hesaplanır)
11. [Kurulum ve Çalıştırma](#-kurulum-ve-çalıştırma)
12. [Demo Hesapları ve Senaryolar](#-demo-hesapları-ve-senaryolar)
13. [Proje Yapısı](#-proje-yapısı)
14. [API Özeti](#-api-özeti)
15. [Geliştirme Yol Haritası](#️-geliştirme-yol-haritası)

---

## 🎯 Proje Nedir?

**UyumNet**, kurumların her ay raporlamak zorunda olduğu **enerji, su ve atık** verilerini tek bir yerde toplayan web tabanlı bir platformdur. Bu verilerin her birini bir **kanıt belgesine** bağlar, bir **onay sürecinden** geçirir ve yapılan her işlemi **sonradan değiştirilemeyen bir denetim izine** kaydeder.

Kısacası sistem şu soruların her zaman ispatlanabilir bir cevabı olmasını sağlar:

> *"Bu rakamı **kim** girdi? **Ne zaman** girdi? **Hangi belgeye** dayanıyor? **Kim** onayladı? Belge **sonradan değişti mi?**"*

Platform ayrıca birimlerin ve tedarikçilerin uyum durumunu **0–100 arası bir skorla** ölçer. Riskli alanları yöneticiye panelde gösterir ve denetime hazır **resmi raporlar** üretir.

---

## 💡 Neden Bu Projeyi Yaptım?

Sürdürülebilirlik (ESG) raporlaması artık kurumlar için bir tercih değil, bir yükümlülük. Avrupa Yeşil Mutabakatı, Sınırda Karbon Düzenleme Mekanizması (SKDM/CBAM) ve ulusal atık mevzuatı gibi düzenlemeler, kurumların çevresel verilerini **doğru, düzenli ve kanıtlanabilir** biçimde raporlamasını istiyor.

Gerçek hayatta ise bu süreç çoğunlukla şöyle yürüyor:

- 📊 Veriler birimlerin elindeki **dağınık Excel dosyalarında** tutuluyor.
- 📧 Faturalar ve tutanaklar **e-posta eklerinde** kayboluyor.
- ✏️ Bir rakam değiştirildiğinde **kimin, neden değiştirdiği bilinmiyor**.
- 🔍 Denetim geldiğinde kanıt toplamak **haftalar sürüyor**.
- 🚚 Tedarikçilerin lisans ve sertifikalarının **süresinin dolduğu fark edilmiyor**.

Bu projeyi, bu dağınıklığı ortadan kaldıran ve **güveni teknik olarak garanti eden** bir sistemin nasıl kurulabileceğini göstermek için geliştirdim. Amacım sadece veri giren bir form uygulaması yapmak değildi. Şu üç ilkeyi gerçekten uygulayan bir sistem yapmak istedim:

1. **Kanıtsız veri yoktur.** Kanıt belgesi yüklenmeden hiçbir beyan onaya gönderilemez.
2. **Görevler ayrılığı:** Veriyi giren kişi aynı veriyi onaylayamaz.
3. **Geçmiş değiştirilemez.** Denetim kayıtları kriptografik olarak birbirine zincirlenir. Veritabanına doğrudan erişen biri bile kaydı sessizce silemez ya da değiştiremez.

Proje bir **hackathon** fikri olarak başladı. Ancak gerçek bir kurumda kullanılabilecek ciddiyette tasarlandı: rol tabanlı yetkilendirme, güvenli oturum yönetimi, sürüm takibi ve resmi raporlama içeriyor.

---

## 🏢 Kimler İçin?

| Kurum Türü | Kullanım Örneği |
|---|---|
| **Belediyeler** | Arıtma tesisi enerji tüketimi, katı atık miktarları |
| **Organize Sanayi Bölgeleri** | Ortak tesislerin su/enerji/atık beyanları, atık firması lisans takibi |
| **Üniversiteler** | Kampüs karbon ayak izi, laboratuvar tehlikeli atıkları |
| **Üretim Tesisleri** | ISO 14001 / ISO 50001 kanıt yönetimi, tedarik zinciri uyumu |
| **Hastaneler** | Tıbbi atık takibi ve lisanslı taşıyıcı doğrulaması |

---

## ✨ Temel Özellikler

### 1. 🏛️ Kurum ve Birim Yönetimi
- Rol tabanlı erişim kontrolü (RBAC) ve dört ayrı rol
- Her birim için tanımlı **beyan yükümlülükleri** ve **eşik değerleri**
- Veri giriş sorumlusu **yalnızca kendi biriminin** verisini görür (sunucu tarafında zorunlu)

### 2. 📝 Beyan ve Kanıt Yönetimi
- **Enerji** (elektrik, doğal gaz, motorin, yenilenebilir), **Su** (şebeke, kuyu, geri kazanım), **Atık** (evsel, geri dönüşüm, tehlikeli) formları
- Otomatik hesaplamalar: **CO₂e emisyonu**, yenilenebilir enerji payı, geri dönüşüm oranı
- PDF, görsel ve Excel kanıt yükleme
- Her dosyanın **SHA-256 parmak izi**: tek tıkla "bu dosya hâlâ orijinal mi?" doğrulaması
- Belge türü bazında **sürümleme**: yeni yüklenen belge eskisini silmez, v2, v3 olarak eklenir
- Zorunlu belge kontrolü (örneğin atık beyanında *Ulusal Atık Taşıma Formu*)

### 3. ✅ Onay Süreci ve Denetim İzi
- `Taslak → Onay Bekliyor → Onaylandı / Reddedildi → Revizyon` durum makinesi
- Ret için **gerekçe kodu ve açıklama zorunlu**
- Her işlem **hash zincirli**, **kesintisiz sıra numaralı**, **değiştirilemez** denetim izine yazılır
- Her kaydın "önce / sonra" farkı (diff) görüntülenebilir
- **"Zincir bütünlüğünü doğrula"** butonu: tüm kayıt geçmişini kriptografik olarak kontrol eder

### 4. 📊 Risk ve Uyum Skoru Paneli
- Kurum geneli ve birim bazında **0–100 uyum skoru**
- Geciken beyan, eksik kanıt, eşik aşımı ve tedarikçi belge uyarıları
- Aylık emisyon eğilim grafiği
- **Yazdırılabilir A4 resmi rapor** (PDF olarak kaydedilebilir)
- **CSV dışa aktarma** (Excel'de Türkçe karakterler bozulmadan açılır)

### 5. 🔗 Dış Paydaş / Tedarikçi Doğrulama
- Tedarikçinin sisteme hesap açmasına gerek yoktur
- **Süreli, iptal edilebilir, tek kullanımlık** bağlantılar
- Belge geçerlilik takibi: 🟢 Geçerli · 🟡 Süresi yaklaşıyor (30 günden az) · 🔴 Süresi dolmuş · ⚪ Eksik
- Bağlantı token'ı yalnızca bir kez gösterilir, veritabanında yalnızca özeti saklanır

---

## 👥 Kullanıcı Rolleri

| Rol | Yetkiler |
|---|---|
| 🧑‍💼 **Veri Giriş Sorumlusu** | Kendi biriminin beyanını oluşturur, kanıt yükler, onaya gönderir, reddedilen beyanı revize eder |
| ✔️ **Onaycı** | Onay kuyruğundaki beyanları inceler, onaylar veya gerekçeli reddeder |
| 🔎 **İç Denetçi** | Tüm veriyi **salt-okunur** görür, denetim izini ve zincir doğrulamasını inceler, rapor alır |
| ⚙️ **Sistem Yöneticisi** | Kullanıcı, birim ve tedarikçi yönetimi, dış bağlantı oluşturma |

---

## 🔄 Bir Beyanın Yaşam Döngüsü

```mermaid
stateDiagram-v2
    [*] --> Taslak: Veri girişçi oluşturur
    Taslak --> OnayBekliyor: Kanıt yüklendi ve gönderildi
    OnayBekliyor --> Onaylandı: Onaycı onaylar
    OnayBekliyor --> Reddedildi: Onaycı gerekçeli reddeder
    Reddedildi --> Taslak: Revizyon açılır (yeni sürüm)
    Onaylandı --> [*]: Beyan kilitlenir
```

Her geçiş denetim izine yazılır. Hiçbir sürüm silinmez.

---

## 🧰 Kullanılan Diller ve Teknolojiler

### Programlama Dilleri

| Dil | Nerede Kullanıldı | Neden |
|---|---|---|
| **TypeScript** | Ön yüz (React bileşenleri, API istemcisi, tipler) | Tip güvenliği. API'den gelen veri yapıları derleme anında kontrol edilir ve hatalar kullanıcıya ulaşmadan yakalanır. |
| **JavaScript (ES Modules)** | Arka uç (Node.js sunucusu, iş kuralları, seed) | Node.js ekosisteminin doğal dili. Ön yüz ile aynı dil ailesi olduğu için geliştirme hızlıdır. |
| **SQL** | Veritabanı şeması (`schema.sql`), sorgular | İlişkisel veri modeli, yabancı anahtarlar, kısıtlar ve indeksler |
| **PL/pgSQL** | Denetim tablosu tetikleyicisi | `UPDATE` / `DELETE` işlemlerini **veritabanı seviyesinde** engellemek için |
| **CSS** | Kurumsal arayüz teması | Harici bir UI kütüphanesine bağımlı olmadan resmi, sade, lacivert-beyaz kurumsal görünüm ve yazdırma (A4) stilleri |
| **HTML** | Giriş sayfası, SVG logo | — |

### Arka Uç (Backend)

| Teknoloji | Görevi |
|---|---|
| **Node.js 22+** | Sunucu çalışma ortamı |
| **Express 5** | HTTP sunucusu ve yönlendirme |
| **PostgreSQL / PGlite** | Veritabanı. PGlite, kurulum gerektirmeden proje içinde çalışan gerçek bir PostgreSQL'dir. `DATABASE_URL` verilirse normal bir PostgreSQL sunucusuna bağlanır. |
| **Zod** | Gelen her isteğin şema ile doğrulanması |
| **JSON Web Token (JWT)** | Kısa ömürlü erişim token'ı (15 dk) ve dönen yenileme token'ı |
| **bcrypt** | Parola özetleme |
| **Multer** | Dosya yükleme (15 MB sınır, tür kontrolü) |
| **Helmet** | Güvenlik HTTP başlıkları |
| **Node `crypto`** | SHA-256 dosya özetleri, hash zinciri, güvenli token üretimi |

### Ön Yüz (Frontend)

| Teknoloji | Görevi |
|---|---|
| **React 19** | Kullanıcı arayüzü |
| **Vite 8** | Geliştirme sunucusu ve derleme |
| **React Router** | Sayfa yönlendirme ve rol bazlı rota koruması |
| **Lucide React** | İkon seti |

> Projede yaklaşık **5.500 satır** kaynak kod bulunur.

---

## 🏗️ Mimari

```
┌──────────────────────────┐        ┌──────────────────────────────┐        ┌──────────────────────┐
│   React + TypeScript     │  /api  │   Node.js + Express 5        │        │   PostgreSQL         │
│   (Vite)                 │ ─────► │                              │ ─────► │   (PGlite / pg)      │
│                          │  JWT   │  • Kimlik doğrulama (JWT)    │  SQL   │                      │
│  • Panel / Skorlar       │        │  • Rol kontrolü (RBAC)       │        │  • 11 tablo          │
│  • Beyan formları        │        │  • Zod doğrulama             │        │  • Değiştirilemez    │
│  • Onay kuyruğu          │        │  • Audit middleware          │        │    audit tetikleyici │
│  • Denetim izi           │        │  • Skor hesaplama            │        └──────────────────────┘
│  • Tedarikçi portalı     │        │  • Dosya deposu (SHA-256)    │ ─────► 📁 storage/ab/abcd…
└──────────────────────────┘        └──────────────────────────────┘
```

- **İş verisi ve denetim kaydı aynı veritabanı işleminde (transaction)** yazılır. Biri başarısız olursa ikisi de geri alınır, yani kayıtsız işlem olamaz.
- Dosyalar **içerik adresli** saklanır: dosya adı kendi SHA-256 özetidir. Aynı dosya iki kez yüklenirse yer kaplamaz ve dosyanın değiştirilmesi anında fark edilir.
- Üretim modunda sunucu derlenmiş arayüzü de sunar. Böylece tüm uygulama **tek porttan** (`4000`) çalışır.

### Veritabanı Tabloları

`organizations` · `units` · `users` · `refresh_tokens` · `obligations` · `submissions` · `evidence_files` · `approvals` · `suppliers` · `supplier_links` · `audit_logs`

---

## 🔐 Güvenlik ve Değiştirilemezlik

### Denetim izi neden değiştirilemez?

1. **Hash zinciri:** Her kayıt, bir önceki kaydın özetini (`prev_hash`) içerir. Kendi özeti (`hash`) ise sıra numarası, zaman, kullanıcı, işlem ve değişiklik verisinden oluşan kanonik JSON'un **SHA-256** özetidir. Aradaki tek bir kayıt değişirse zincirin geri kalanı kırılır.
2. **Kesintisiz sıra numarası:** Kayıt numaraları kilit altında boşluksuz atanır. Bir kaydın silinmesi numara atlamasıyla tespit edilir.
3. **Veritabanı tetikleyicisi:** `audit_logs` tablosunda `UPDATE` ve `DELETE` komutları PL/pgSQL tetikleyicisiyle reddedilir. Uygulamayı atlatıp veritabanına doğrudan bağlanan biri bile kaydı değiştiremez.

```sql
-- Denemek isterseniz:
UPDATE audit_logs SET action = 'X' WHERE id = 1;
-- HATA: tetikleyici işlemi reddeder, kayıt değişmez
```

### Diğer güvenlik önlemleri

- 🔑 Parolalar **bcrypt** ile özetlenir, düz metin olarak saklanmaz
- ⏱️ Erişim token'ı **15 dakika** geçerlidir. Yenileme token'ı **her kullanımda değişir** ve veritabanında yalnızca özeti tutulur
- 🚫 Kaba kuvvet koruması: **15 dakikada 5 hatalı giriş** sonrası geçici kilit
- 👤 Pasifleştirilen kullanıcının tüm oturumları anında iptal edilir
- 🧱 Görevler ayrılığı ve birim kapsamı **sunucu tarafında** uygulanır. Arayüzü atlatmak işe yaramaz.
- 📎 Dosya türü ve boyut kısıtları, Helmet güvenlik başlıkları, CORS kısıtlaması

---

## 📈 Uyum Skoru Nasıl Hesaplanır?

Her birim için **son 3 dönemin** verisine bakılır ve skor **100**'den başlar:

| Durum | Puan |
|---|---|
| Süresi geçmiş (geciken) beyan | **−15** |
| Eşik değer aşımı | **−8** |
| Eksik zorunlu kanıt belgesi | **−10** |
| Reddedilmiş beyan | **−5** |

**Kurum genel skoru = %70 iç uyum + %30 tedarikçi uyumu**

Beyanların son teslim tarihi, ilgili dönemi izleyen ayın **15'i** olarak hesaplanır.

**Emisyon katsayıları** (gösterim amaçlı, `backend/src/domain.js` dosyasından değiştirilebilir):

| Kaynak | Katsayı |
|---|---|
| Elektrik | 0,442 kg CO₂e / kWh |
| Doğal gaz | 2,15 kg CO₂e / Sm³ |
| Motorin | 2,68 kg CO₂e / L |

---

## 🚀 Kurulum ve Çalıştırma

**Gereksinim:** yalnızca **Node.js 22+**. PostgreSQL kurmanıza gerek yoktur.

```bash
# 1. Depoyu klonlayın
git clone <bu-deponun-adresi>
cd uyumnet

# 2. Ortam değişkenlerini hazırlayın
cp backend/.env.example backend/.env
# backend/.env içindeki JWT_SECRET değerini uzun ve rastgele bir değerle değiştirin

# 3. Bağımlılıkları kurun
npm run setup

# 4. Demo verisini yükleyin
npm run seed

# 5. Uygulamayı başlatın
npm start
```

Tarayıcıda **http://localhost:4000** adresini açın.

### Geliştirme modu (anlık yenileme)

İki ayrı terminalde çalıştırın:

```bash
npm run api    # API     → http://localhost:4000
npm run web    # Arayüz  → http://localhost:5173
```

### Gerçek PostgreSQL ile çalıştırma

`backend/.env` dosyasına şu satırı ekleyin, uygulama otomatik olarak bu veritabanını kullanır:

```
DATABASE_URL=postgres://kullanici:sifre@localhost:5432/uyumnet
```

> ⚠️ `npm run seed` veritabanını ve dosya deposunu **sıfırlar**. Gömülü veritabanı tek süreçle çalıştığı için seed öncesinde sunucuyu durdurun.

---

## 🎬 Demo Hesapları ve Senaryolar

Tüm hesapların parolası: **`Demo2026!`**. Giriş ekranında her hesap için **tek tıkla giriş** düğmesi vardır.

| Rol | E-posta | Kapsam |
|---|---|---|
| Veri Giriş Sorumlusu | `veri.atik@uyumnet.demo` | Atık Yönetim Merkezi |
| Veri Giriş Sorumlusu | `veri.aritma@uyumnet.demo` | Atıksu Arıtma Tesisi |
| Onaycı | `onayci@uyumnet.demo` | Tüm birimler |
| İç Denetçi | `denetci@uyumnet.demo` | Salt-okunur ve denetim izi |
| Sistem Yöneticisi | `yonetici@uyumnet.demo` | Kullanıcı ve birim yönetimi |

> Demo verisindeki kurum (*Yeşilvadi OSB Müdürlüğü*), kişiler ve firmalar tamamen **kurgusaldır**. Seed 11 aylık gerçekçi veri üretir: 141 beyan, 209 kanıt belgesi ve 654 denetim kaydı.

### ▶️ Senaryo 1: Normal Onay
1. **Onaycı** ile giriş yapın → **Onay Kuyruğu** → `UYN-2026-ENR-00130` (Atıksu Arıtma Tesisi, Enerji).
2. Değerler eşik altında ve faturalar yüklü. Kanıtı **Doğrula** ile kontrol edin → **Onayla**.
3. Beyan kilitlenir ve onay kaydı denetim izinde görünür.

### ▶️ Senaryo 2: Hatalı / Eksik Veri Nedeniyle Ret
1. Onay kuyruğunda `UYN-2026-ATK-00141` (Atık Yönetim Merkezi) beyanını açın.
2. Sistem iki uyarı gösterir: tehlikeli atık **9.450 kg** ile eşiği (**8.000 kg**) aşmış ve gerekçe yok; zorunlu *Ulusal Atık Taşıma Formu* eksik.
3. **Reddet** → gerekçe: *Eksik veya uyumsuz kanıt belgesi* → açıklamayı yazın.
4. `veri.atik@uyumnet.demo` ile giriş yapın → **Revizyon aç** → gerekçeyi yazın, formu yükleyin → **Onaya gönder**.
5. **Denetim İzi → Zincir bütünlüğünü doğrula**: tüm kayıtların SHA-256 zinciri doğrulanır.

### ▶️ Senaryo 3: Tedarikçi Doğrulama
1. **Yönetici** ile giriş yapın → **Tedarikçi Uyumu** → *Demirhan Endüstriyel Atık* (lisansının süresi dolmuş).
2. **Tek seferlik yükleme bağlantısı** oluşturun ve bağlantıyı açın.
3. Belgeyi yükleyin: tedarikçi skoru **67 → 100** olur.
4. Bağlantıyı tekrar açmayı deneyin: **kullanılmış** olduğu için reddedilir.

---

## 📁 Proje Yapısı

```
uyumnet/
├── package.json                 # Kök komutlar (setup, seed, start, api, web)
├── backend/
│   ├── schema.sql               # Tablolar + değiştirilemez audit tetikleyicisi
│   ├── .env.example             # Örnek ortam değişkenleri
│   └── src/
│       ├── server.js            # Express uygulaması, güvenlik, hata yönetimi
│       ├── db.js                # PostgreSQL / PGlite bağlantısı, transaction
│       ├── domain.js            # Kategoriler, emisyon katsayıları, eşikler, kurallar
│       ├── seed.js              # Gerçekçi demo verisi üretimi
│       ├── middleware/
│       │   └── auth.js          # JWT doğrulama, rol kontrolü, Zod doğrulama
│       ├── services/
│       │   ├── audit.js         # Hash zinciri, kayıt yazma, zincir doğrulama
│       │   ├── storage.js       # İçerik adresli dosya deposu
│       │   ├── submissions.js   # Referans no, kapsam filtresi
│       │   ├── compliance.js    # Uyum skoru ve panel hesapları
│       │   └── csv.js           # Excel uyumlu CSV üretimi
│       └── routes/              # auth, submissions, evidence, audit,
│                                # suppliers, admin, reports
└── frontend/
    ├── index.html
    ├── vite.config.ts
    └── src/
        ├── main.tsx             # Rotalar ve rol korumaları
        ├── api.ts               # Otomatik token yenilemeli API istemcisi
        ├── auth.tsx             # Oturum yönetimi
        ├── types.ts             # Ortak tipler
        ├── styles.css           # Kurumsal tema + yazdırma stilleri
        ├── components/          # Layout, UI bileşenleri, denetim zaman çizelgesi
        └── pages/               # Dashboard, Submissions, SubmissionDetail,
                                 # NewSubmission, AuditLog, Suppliers,
                                 # ExternalPortal, Reports, Admin, Login
```

---

## 🔌 API Özeti

| Uç Nokta | Açıklama |
|---|---|
| `POST /api/auth/login` · `refresh` · `logout` · `GET me` | Oturum yönetimi |
| `GET/POST /api/submissions`, `PUT /:id` | Beyan listeleme, oluşturma, taslak güncelleme |
| `POST /api/submissions/:id/submit` · `approve` · `reject` · `revise` | Durum makinesi |
| `POST /api/submissions/:id/evidence` | Kanıt yükleme (multipart) |
| `GET /api/evidence/:id/download` · `verify` | Belge indirme ve bütünlük doğrulama |
| `GET /api/dashboard` | Skorlar, uyarılar, eğilimler |
| `GET /api/audit-logs` · `/verify` · `/export.csv` | Denetim izi |
| `GET /api/reports/summary` · `/submissions.csv` | Raporlama |
| `GET/POST /api/suppliers`, `/:id/links` | Tedarikçi uyumu ve dış bağlantılar |
| `GET /api/public/links/:token`, `POST …/upload` | Dış paydaş portalı (token ile, oturumsuz) |
| `GET/POST /api/users`, `/api/units` | Yönetim |

---

## 🗺️ Geliştirme Yol Haritası

- [ ] E-posta bildirimleri (onay bekleyen beyan, süresi yaklaşan tedarikçi belgesi)
- [ ] S3 uyumlu nesne deposu desteği (`storage.js` modülü buna hazır)
- [ ] Denetim zinciri özetinin periyodik olarak harici bir zaman damgası servisine kaydedilmesi
- [ ] Kapsam 3 (tedarik zinciri) emisyon hesapları
- [ ] Çoklu kurum (multi-tenant) yönetimi
- [ ] İngilizce arayüz desteği

---

<div align="center">

**UyumNet**: *Verinin kim tarafından, ne zaman, hangi kanıtla girildiği ve kim tarafından onaylandığı her zaman ispatlanabilir.*

</div>
