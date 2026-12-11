# Lokal modellmiljö och Docker-resurs

## i18n/PWA-modellen

`/home/oscar/projects/matrik-i18n-pwa/.local/nllb-model/model.bin` är
619 704 329 byte med SHA-256
`2dd4860e679616ff223f46b7d8262d816996a7f25aea0adc39836131b1ef8558`.
Hugging Face-cachens metadata pekar på revision
`9e63a771e9ec358ef812d2ea149d97e16d5f8cee` av
[`mydubber-org/nllb-200-distilled-600M-ct2-int8`](https://huggingface.co/mydubber-org/nllb-200-distilled-600M-ct2-int8).
En HEAD-begäran till den pinade `model.bin`-adressen gav samma revisions-ID
och filhash. Modellägaren anger att detta är en CTranslate2 INT8-konvertering
av [`facebook/nllb-200-distilled-600M`](https://huggingface.co/facebook/nllb-200-distilled-600M)
vid källrevision `f8d333a098d19b4fd9a8b18f94170487ad3f821d`, utan ny träning.
Licensen är **CC BY-NC 4.0** och tillåter inte kommersiellt bruk. Den aktuella
modellen används inte av Matriks aktiva produktion eller beständiga
utvecklingsmiljö. Den privata Restic-kopian bevarar exakt den lokala
modellfilen, medan den pinade Hugging Face-revisionen gör den nedladdningsbar
så länge källan finns kvar. Återskapa vid behov med `hf download
mydubber-org/nllb-200-distilled-600M-ct2-int8 --revision
9e63a771e9ec358ef812d2ea149d97e16d5f8cee --local-dir nllb-model` och
verifiera SHA-256 efter nedladdning.

`/home/oscar/projects/matrik-i18n-pwa/.local/llama.cpp` är en ren Git-klon av
[`ggml-org/llama.cpp`](https://github.com/ggml-org/llama.cpp/commit/99cb213525c26d45af20d7706aa5ccd144365145)
vid `99cb213525c26d45af20d7706aa5ccd144365145`, med MIT-licens.
Den lokala binären rapporterar `1.1.1-dev (build 1, commit 99cb213)`, byggd
med GNU 13.3.0 på Linux x86_64. CMake använde `Release`, `GGML_NATIVE=ON`,
`GGML_CUDA=OFF` och `GGML_VULKAN=OFF`. Reproduktion: klona GitHub-repositoryt,
checka ut exakt commit, kör `cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
-DGGML_NATIVE=ON -DGGML_CUDA=OFF -DGGML_VULKAN=OFF` och sedan
`cmake --build build -j`.

Pythonmiljön låg i `.local/nllb-venv`, skapad med Python 3.12.3.
Huvudpaketen är `ctranslate2==4.9.2`, `sentencepiece==0.2.3`,
`numpy==2.5.5` och `huggingface_hub==2.6.0`. Övriga direkta installationer
och transitive beroenden kan återskapas från den privata Restic-kopian av
miljön; skapa annars en ny miljö med `python3.12 -m venv nllb-venv` och
`nllb-venv/bin/python -m pip install ctranslate2==4.9.2
sentencepiece==0.2.3 numpy==2.5.5 huggingface_hub==2.6.0`.

## Separat D-testdatabas

Den körande containern `matrik-d-test-pg` har en anonym Docker-volym
`3c81ed0d29964e890f157958e27809a0a120b520612a5227de598816373886e5`
för PostgreSQL-data. Volymen upptar cirka 145 224 KiB i containerns `du`
och innehåller **elva** databaser, bland annat testdata från andra
Matrik-arbetskopior. `matrik_d_test` är cirka 10 057 395 byte enligt
`pg_database_size` och innehöll vid inventeringen 413 konton, 220 hushåll,
373 medlemskap och 220 hushållsplaner. Det skiljer sig från de tre äldre
arkivens 13/57/57 konton. En konsistent `pg_dump -Fc` skapades i privat
temporär katalog och återlästes i en separat tillfällig databas med 413
konton. Dumpens SHA-256 är
`93110a5bb95af88089b0556d5865214cbe5ae1944b9cca8c971c5cc89435f757`.
Den migreras till båda krypterade repositoryn innan den lokala temporära
filen tas bort.

**Varken containern eller Docker-volymen ingår i raderingsgodkännandet.**
De har inga bind-mounts till de två aktuella arbetskopiorna och lämnas
kvar, liksom de övriga databaserna. Ingen generell Docker-prune körs.
