# Pontaj ture 12/24 și 12/48 — aplicație locală

Funcționează **fără internet** și **fără server**: datele rămân doar pe dispozitivul tău și nu se trimit nicăieri.
Pentru alt telefon/laptop sau schimbarea dispozitivului folosești **copia de rezervă** (o salvezi unde vrei, o restaurezi de unde vrei).

## Cum o folosești
- **Cel mai simplu:** `dist/pontaj-offline.html` — un singur fișier. Îl trimiți pe telefon/laptop și îl deschizi în Chrome/Safari.
  Deschide-l mereu din același loc (datele sunt legate de acel fișier).
- **Opțional, ca aplicație pe ecranul principal:** încarcă folderul `public/` pe orice găzduire statică (GitHub Pages, Netlify), deschide adresa
  o dată cu internet și alege „Adaugă pe ecranul principal”. După aceea rulează fără internet. Nu există niciun server de date.

## Copie de rezervă (meniul ⋮)
- **Salvează o copie…**: pe laptop (Chrome/Edge) alegi folderul și numele fișierului; pe telefon se deschide meniul „Salvează în Fișiere / Drive / Trimite”;
  altfel se descarcă fișierul `pontaj-copie-AAAA-LL-ZZ.json`.
- **Restaurează dintr-o copie…**: alegi fișierul din orice loc (Fișiere, Drive, card SD, USB). Înlocuiește datele de pe dispozitiv.
  Pe un dispozitiv nou, pe ecranul de start: „Am o copie de rezervă — o restaurez”, apoi te autentifici cu emailul și parola din copie.

## Reguli implementate
- Tură de zi 08–20, noapte 20–08, 12 ore automat (modificabile). Noaptea din ultima zi a lunii: inițial 4 h, diferența se adaugă automat pe 1 a lunii următoare.
- Ciclul turelor ancorat pe 01.01.2027 (T3 noapte 01 | T4 zi 01, noapte 02 | T1 zi 02, noapte 03 | T2 zi 03, noapte 04).
- **Zile libere: poți adăuga ore** (zi liberă → „Ore lucrate în zi liberă”); se adună la orele efectuate, iar în weekend/sărbători intră și la SDSL.
- Concedii/absențe care scad norma cu 8 h/zi lucrătoare: CO, COS, CM, CP, MIS, DEL, CPT, IP. **LS și NP nu scad norma** (doar se evidențiază).
- Pe perioadă, doar concediul paternal (CPT) sare peste sâmbete, duminici și sărbători legale.
- Norma = zile lucrătoare × 8 − 8 h × absențe; suplimentare = efectuate − normă; orele de reportat trec automat în luna următoare; „R” scade din orele reportate.
- Zilele de CO și COS încep de la zero în fiecare an (nu se adună de pe un an pe altul).
- Schimbarea turei în lună: zilele de dinainte rămân din tura anterioară, evidențiate cu altă culoare. „Revenire la programul inițial” se aplică separat pe fiecare lună.
- Calculele nu pot fi modificate; se modifică doar zilele din calendar (și tura, de la o dată aleasă).

## Teste
    node test/calc.test.js
    NODE_PATH=$(npm root -g) node test/e2e-local.js http   # și: file
    python3 build-single.py                                # regenerează dist/pontaj-offline.html
