# Modele potworów (GLB)

Wrzuć tu plik `monster.glb`, a potwór-bot w Become the Monster użyje go zamiast proceduralnego manekina (brak pliku = manekin).

Wymagania (patrz `core/glblogic.js`):
- format glTF binarny (`.glb`), do 6 MB i do 40 000 trójkątów (budżet Quest 3S), najlepiej jeden materiał;
- model patrzy w +Z (przód), skala dowolna: gra dopasowuje wysokość do 2,3 m i stawia model na podłodze;
- (opcjonalnie) jednorazowe klipy `scream`, `listen` i `attack`: gra odtwarza je sama (patrz `shotStep` w `core/glblogic.js`), brak klipu = bez tej animacji;
- animacje po nazwach (wielkość liter bez znaczenia, wystarczy fragment): `idle`/`stand`, `walk`/`creep`, `run`/`sprint`/`chase`; brak klipu = najbliższy zamiennik albo pierwszy klip;
- inna wysokość lub obrót: `MONSTERS` w `core/glblogic.js` (`height`, `yaw`).

Pakiet z Vite kopiuje ten katalog do `dist/monsters/`.

## Manekin (`mannequin.glb`)
Drewniany, przegubowy manekin z uśmiechem i pazurami na przedramionach (model dostarczony przez autora gry). Oryginał miał 19 sztywnych siatek (19 wywołań rysowania); `tools/glb_rigid_to_skin.py` zamienia go w jedną siatkę ze szkieletem (3 materiały, 3 wywołania, animacje bez zmian) i dopisuje klip `Run` (Stalk_Walk 1,8x szybciej): `python3 tools/glb_rigid_to_skin.py wejście.glb assets/monsters/mannequin.glb --run 1.8 --extras`. Klipy: `Idle_Creepy`, `Stalk_Walk`, `Run`, `Claw_Attack` oraz dopisane `Scream` i `Listen`.
