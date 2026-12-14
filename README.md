# Pontaj ture — varianta fără internet

Toate datele rămân **pe telefon**; aplicația nu trimite nimic pe internet și nu are nevoie de server.
Funcții: calendar vertical Luni–Duminică, ture 08–20 / 20–08 cu 12 ore automat, ore modificabile, concedii pe zi/perioadă,
reportarea automată a orelor între luni, evidența concediilor, schimbare de tură în lună (culoare separată),
revenire la programul inițial pe lună, copie de rezervă.

## Cum o pui pe telefon (alege una)
**A. Un singur fișier — cel mai simplu:** trimite `pontaj-offline.html` pe telefon (email, WhatsApp, cablu) și deschide-l în Chrome.
Merge fără internet. Deschide-l mereu din același loc, pentru că datele sunt legate de acel fișier/adresă.

**B. Aplicație instalată (recomandat, rămâne pe ecranul principal):** încarcă folderul acesta pe orice găzduire statică gratuită
(GitHub Pages, Netlify Drop, Cloudflare Pages). Deschide adresa o singură dată pe telefon, cu internet, apoi:
Android/Chrome: ⋮ → „Instalează aplicația”; iPhone/Safari: Partajare → „Adaugă pe ecranul principal”.
După aceea rulează complet fără internet.

## Important
- Datele sunt doar pe telefon: din meniu (⋮) fă din când în când **„Salvează copie de rezervă”**; pe un telefon nou folosești „Restaurează”.
- Contul se creează o singură dată; după aceea rămâi conectat. Parola uitată: „Am uitat parola” șterge datele (restaurezi din copie).
- Dacă ștergi datele browserului, se șterg și datele aplicației.

## Teste
    node test/calc.test.js
    NODE_PATH=$(npm root -g) node test/e2e.js http    # și: file
    python3 build-single.py                            # regenerează pontaj-offline.html
