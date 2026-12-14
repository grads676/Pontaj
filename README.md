# Pontaj ture 12/24 și 12/48

Aplicație pentru telefon (APK / PWA) și laptop. Funcționează **fără internet**; când ai internet, datele se **sincronizează**
între dispozitive (același email + parolă) și rămân salvate pe server.

## Conținut
- `public/` — aplicația (HTML/JS), folosită și de server, și de APK
- `server.js` — serverul de conturi și sincronizare (Node 18+, fără dependențe)
- `dist/pontaj-offline.html` — aplicația într-un singur fișier (rulează local, fără server)
- `.github/workflows/android.yml` + `capacitor.config.json` + `scripts/` — construiesc APK-ul automat

## 1) Serverul de sincronizare (o singură dată)
Are nevoie de HTTPS și de disc persistent (datele sunt în `DATA_DIR/db.json`). Exemplu Render.com / Railway / Fly.io:
Start: `node server.js`; disc montat la `/data`; variabile: `DATA_DIR=/data`, `TRUST_PROXY=1`, `INVITE_CODE=<cod ales de voi>` (opțional).
Aplicația se poate deschide și direct din browser la adresa serverului (se instalează ca aplicație: „Adaugă pe ecranul principal”).
Parolă uitată: `node server.js reset-password email@exemplu.ro parola-noua`
Copie de siguranță a serverului: copiază periodic fișierul `db.json`.

## 2) APK Android (se construiește în cloud, gratuit)
1. Creează un depozit GitHub și încarcă tot acest folder.
2. (Opțional) Settings → Secrets and variables → Actions → **Variables** → `PONTAJ_SERVER` = adresa serverului (https://…).
3. Tab-ul **Actions** → „Construiește APK” → *Run workflow*. După ~5–8 minute descarci `Pontaj-APK` → `app-debug.apk`.
4. Pe telefon: deschide APK-ul și permite „instalare din surse necunoscute”. Actualizările se instalează peste versiunea veche (aceeași cheie de semnare).

## 3) Primul start în aplicație
- **Cont nou**: nume, email, parolă, tura, prima lună, ore reportate la început. Dacă este setat serverul, contul se creează și acolo.
- **Alt dispozitiv / telefon nou / laptop**: „Am deja cont” → același email și parolă → toate datele apar automat.
- Fără server: aplicația merge doar local; serverul se poate conecta oricând din meniu → Sincronizare (datele existente se îmbină, nu se pierd).

## Cum se sincronizează
Modificările se salvează instant pe dispozitiv și se trimit în fundal. Offline poți lucra normal; la reconectare se îmbină.
Pe fiecare zi câștigă **ultima modificare**; ștergerile și schimbarea turei se propagă și ele. Pe lângă server, din meniu poți salva o copie de rezervă (fișier).

## Reguli implementate
- Tură de zi 08–20, noapte 20–08, 12 ore automat (modificabile). Noaptea din ultima zi a lunii: inițial 4 h, diferența se adaugă automat pe 1 a lunii următoare.
- Ciclul turelor ancorat pe 01.01.2027 (T3 noapte 01 | T4 zi 01, noapte 02 | T1 zi 02, noapte 03 | T2 zi 03, noapte 04).
- Concedii/absențe (CO, COS, CM, CP, MIS, DEL, CPT, IP, **LS**, **NP**) scad norma cu 8 h pe zi lucrătoare. Doar concediul paternal (CPT) sare peste sâmbete, duminici și sărbători legale când se pune pe perioadă.
- Norma = zile lucrătoare × 8 − 8 h × absențe; suplimentare = efectuate − normă; orele de reportat trec automat în luna următoare (inclusiv între ani); „R” scade din orele reportate.
- **Zilele de CO și COS încep de la zero în fiecare an** (cumulat doar pe an); celelalte tipuri au și total de la începutul evidenței.
- Calculele nu pot fi modificate; se modifică doar zilele din calendar (și tura, de la o dată aleasă).

## Teste
    node test/calc.test.js
    NODE_PATH=$(npm root -g) node test/e2e-sync.js       # server real, două dispozitive, offline
    NODE_PATH=$(npm root -g) node test/e2e-local.js http # doar local, fără server (și: file)
    python3 build-single.py                              # regenerează dist/pontaj-offline.html
