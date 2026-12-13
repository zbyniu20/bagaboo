// ==========================================
// MODELE KOSMETYKÓW Z PLIKÓW GLB: CZYSTA TABELA (które przedmioty mają plik i gdzie leży). Bez THREE: testy w tests/logic.mjs.
// Plik: assets/cosmetics/<slot>_<id>.glb (w paczce z Vite: cosmetics/<slot>_<id>.glb). Ładowaniem i podmianą zajmuje się core/cosmeticmodel.js.
// Przedmiot bez wpisu tutaj (np. dreamhouse, starface) zostaje przy modelu budowanym w kodzie (core/cosmetics.js, core/avatar.js).
// ==========================================
export const GLB_ITEMS = {
    hat: [
        'cap', 'beanie', 'tophat', 'cowboy', 'horns', 'crown', 'ushanka', 'halo', 'eyeball', 'miner', 'santa', 'pumpkin', 'witch', 'bunny', 'party',
        'wizard', 'cone', 'headphones', 'laurel', 'nursecap', 'bellhop', 'teddyears', 'prisoncap', 'palmhat', 'bosscrown', 'detectivehat',
        'campaignhat', 'minerhelmet', 'krampushorns', 'metrolamp', 'skullcrown', 'lanternhat', 'viking', 'chef', 'pirate', 'sprout', 'ufo', 'foil',
        'earmuffs', 'batcap', 'bolts', 'spiderhat', 'crowhat', 'wormhead', 'candlecrown', 'eyestalks', 'knifehalo', 'noosehat', 'rodhead',
        'maggothat', 'ribcrown', 'bleedhalo', 'reaperhood', 'sirenhat', 'lootbag', 'rotorhat', 'wantedhat', 'conductor', 'workhelmet', 'streetlamp',
        'metrosign', 'elfhat', 'reindeer', 'hollywreath', 'snowflakehat', 'nicholasmitre', 'catears', 'flowercrown', 'donut', 'unicorn', 'knifehead',
        'axehead', 'brainhat', 'nailcrown', 'antlers'
    ],
    glasses: [
        'round', 'sunglasses', 'eyepatch', 'weld', 'visor', 'thirdeye', 'goldshades', 'neonshades', 'labgoggles', 'stuntgoggles', 'monocle', 'heart',
        'shutter', 'night', '3d', 'aviator', 'hippie', 'steampunk', 'catseye', 'pixel', 'stitchedeyes', 'manyeyes', 'bloodshot', 'wormeyes',
        'nailedeyes', 'cyclops', 'nightvision', 'laserscope', 'neongoggles', 'tunnelvisor', 'gingerglasses', 'starglasses', 'buttoneyes',
        'bleedingeyes'
    ],
    skinx: ['cape', 'tail_furas', 'bunnytail'],
    tool: [
        'kick', 'ban', 'gooby'
    ],
    mask: [
        'hockey', 'gas', 'doll', 'plague', 'skull', 'blind', 'jack', 'snowman', 'clown', 'oni', 'stitched', 'luchador', 'ninja', 'robot', 'cat',
        'screamer', 'zipperface', 'grin', 'burned', 'pigmask', 'melted', 'crackeddoll', 'heistmask', 'bandit', 'copzombie', 'gasmask', 'ticketmask',
        'santabeard', 'krampus', 'flayed', 'sewn', 'faceless', 'furascat'
    ],
    badge: [
        'early', 'skull', 'bone', 'eye', 'moon', 'flame', 'crown', 'owner', 'ultimate', 'coadmin', 'admin', 'mod', 'goldfish', 'furas', 'pumpkin',
        'snow', 'sun', 'nm', 'ghost', 'banana', 'flag', 'daily', 'present', 'heart', 'bolt', 'clover', 'paw'
    ]
};
// Dodatki skórek modelowane w układzie tułowia: punkt zaczepienia ogona (pivot merdania w avatar.js); model dostaje przesunięcie o minus tę wartość
export const GLB_ANCHOR = { skinx: { tail_furas: [0, -0.23, 0.12], bunnytail: [0, -0.2, 0.16] } };
export const hasGlb = (slot, id) => !!GLB_ITEMS[slot] && GLB_ITEMS[slot].includes(id);
export const glbFile = (slot, id) => hasGlb(slot, id) ? slot + '_' + id + '.glb' : null;
// Adresy do sprawdzenia po kolei: w paczce z Vite pliki z assets/ leżą w korzeniu, w repozytorium pod assets/
export const glbUrls = (slot, id, bundled) => { const f = glbFile(slot, id); return f ? (bundled ? ['cosmetics/' + f, 'assets/cosmetics/' + f] : ['assets/cosmetics/' + f, 'cosmetics/' + f]) : []; };
