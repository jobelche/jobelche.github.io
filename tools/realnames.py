#!/usr/bin/env python3
"""Makes data/realnames.json: the words no invented name may be (js/gen/tongue.js).

A people's language is invented from sounds, and sounds will now and then make a real
word: a city, a surname, a god somebody worships, a common word of a living language. This
gathers such words and packs them into a filter small enough to send with the page (a
Bloom filter: it never misses a word it was given, and now and then refuses one it was not,
which costs only another throw of the dice).

Needs: pip install geonamescache pycountry faker names wordfreq better_profanity
Run:   python3 tools/realnames.py
"""
import base64, json, re, unicodedata, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
MIN, MAX = 3, 11          # invented names are no shorter or longer than this
BITS_PER_WORD, HASHES = 9.6, 6

def norm(s):
    s = unicodedata.normalize('NFD', str(s))
    s = ''.join(c for c in s if not unicodedata.combining(c)).lower()
    return s if re.fullmatch(r"[a-z]+", s) and MIN <= len(s) <= MAX else None

# Gods and figures of living and dead religions, and names out of legend.
SACRED = """allah yahweh jehovah elohim adonai buddha gautama amitabha maitreya guanyin guanyu guandi mazu tianhou nezha
wukong laozi confucius shiva vishnu brahma krishna rama ganesha ganesh hanuman durga kali parvati lakshmi saraswati indra agni varuna
surya vayu yama soma rudra ushas skanda murugan ayyappa jagannath tengri tengeri umay erlik kayra ulgen amaterasu susanoo tsukuyomi
inari hachiman ebisu daikoku benten bishamon raijin fujin izanagi izanami odin wotan thor tyr loki freya freyja frey baldur balder
frigg heimdall hel njord bragi idun ymir fenrir sigurd zeus hera poseidon hades demeter athena apollo artemis ares hermes aphrodite
hephaestus dionysus hestia persephone kore cronus kronos rhea gaia uranus eros nike pan hecate helios selene eos jupiter juno neptune
pluto ceres minerva diana mars mercury venus vulcan bacchus vesta janus saturn cupid sol luna ra amun aten osiris isis horus set seth
anubis thoth ptah hathor sekhmet bastet bast sobek khnum maat neith nut geb shu tefnut bes khonsu apep apophis marduk ishtar inanna
enlil enki anu ea shamash sin nergal ereshkigal tiamat ashur dagon baal astarte asherah el moloch melqart tanit ahura mazda ahriman
mithra mithras anahita zarathustra zoroaster verethragna atar mani perun veles volos svarog dazhbog mokosh stribog lada jarilo morana
triglav lugh brigid brigit danu dagda morrigan nuada ogma cernunnos taranis epona belenus arawn rhiannon bran manannan aengus
quetzalcoatl tezcatlipoca tlaloc huitzilopochtli mictlantecuhtli xipe totec xochiquetzal coatlicue tonatiuh chalchiuhtlicue centeotl
kukulkan itzamna ixchel chaac inti viracocha wiracocha pachamama illapa killa supay olorun olodumare obatala shango ogun oshun yemoja
yemaya eshu elegba orunmila oya nyame anansi asase mawu lisa legba damballa erzulie nommo amma faro pemba mumbo ngai mulungu unkulunkulu
pele maui tane tangaroa rongo hina papa rangi tiki bunjil baiame wakan manitou gitche coyote kokopelli sedna nanook raven muhammad
mohammed isa issa musa moses jesus christ mary maria joseph david solomon abraham ibrahim ishmael isaac jacob noah adam eve satan
lucifer gabriel michael raphael ali hussein hasan fatima krishna sita radha arjuna karna bhima draupadi ravana lakshmana gilgamesh
enkidu arthur merlin lancelot guinevere beowulf hercules achilles hector ajax ulysses odysseus theseus perseus jason medea orpheus
sauron gandalf frodo aragorn legolas gondor mordor rohan shire hogwarts westeros essos cthulhu narnia aslan drizzt waterdeep faerun
eberron greyhawk azeroth""".split()
# Peoples, tongues, titles and realms.
PEOPLES = """tsar czar shah sultan emir amir sheikh khan khagan shogun daimyo samurai jarl thane rajah raja rani maharaja caliph imam
pharaoh satrap archon consul caesar kaiser doge boyar voivode mandarin mansa oba negus inca sapa tlatoani viking norse saxon celt gaul
goth hun mongol tatar turk uzbek kazakh kirghiz uighur manchu tibetan han zhou tang song ming qing yuan liang wei jin sui qin shu wu
maya aztec mexica olmec toltec zapotec mixtec inca quechua aymara mapuche guarani tupi iroquois mohawk cherokee navajo apache sioux
lakota cree inuit yupik maori samoan tongan hawaiian zulu xhosa swahili hausa fulani yoruba igbo ashanti akan wolof bambara mande songhai
berber tuareg amhara oromo somali nubian kush axum aksum parthian median persian scythian sarmatian sogdian bactrian elam akkad sumer
babylon assyria hittite phrygia lydia troy minoan etruscan roman greek dorian ionian spartan judea israel zion palestine kurd armenian
georgian slav serb croat pole rus latin tollan wagadu tenochtitlan tawantinsuyu""".split()

words = set()
def take(it):
    n = len(words)
    for w in it:
        for part in str(w).replace('-', ' ').replace("'", ' ').split():
            x = norm(part)
            if x: words.add(x)
        x = norm(str(w).replace(' ', '').replace('-', '').replace("'", ''))
        if x: words.add(x)
    return len(words) - n

import geonamescache, pycountry, names, wordfreq
g = geonamescache.GeonamesCache(min_city_population=15000)
print('sacred, peoples', take(SACRED + PEOPLES))
print('countries', take([c['name'] for c in g.get_countries().values()] + [s.name for s in pycountry.subdivisions]))
print('languages', take([l.name for l in pycountry.languages if getattr(l, 'alpha_2', None)]))
print('cities', take(c['name'] for c in g.get_cities().values() if c['population'] >= 50000))
print('other city names', take(n for c in g.get_cities().values() if c['population'] >= 400000 for n in (c.get('alternatenames') or [])))
base = pathlib.Path(names.__file__).parent
for f in ('dist.male.first', 'dist.female.first', 'dist.all.last'):
    rows = [l.split()[0] for l in open(base / f)]
    print(f, take(rows[:9000]))
import importlib, faker.config
n0 = len(words)
for loc in faker.config.AVAILABLE_LOCALES:
    try: P = importlib.import_module(f'faker.providers.person.{loc}').Provider
    except Exception: continue
    for a in dir(P):
        v = getattr(P, a)
        if ('name' in a) and isinstance(v, (tuple, list, dict, set)): take(x for x in v if isinstance(x, str))
print('names of the world', len(words) - n0)
print('English', take(wordfreq.top_n_list('en', 14000)))
for l in ('es', 'fr', 'de', 'it', 'pt', 'nl', 'sv', 'pl', 'tr', 'id', 'fi', 'cs', 'hu', 'ro', 'da'):
    take(w for w in wordfreq.top_n_list(l, 2500))
print('with other tongues', len(words))
from better_profanity import profanity
import better_profanity
take(l.strip() for l in open(pathlib.Path(better_profanity.__file__).parent / 'profanity_wordlist.txt'))

M = int(len(words) * BITS_PER_WORD) // 8 * 8
bits = bytearray(M // 8)
def spots(w):
    a, b = 2166136261, 5381
    for ch in w.encode():
        a = ((a ^ ch) * 16777619) & 0xffffffff
        b = (b * 33 + ch) & 0xffffffff
    b |= 1
    return [((a + k * b) & 0xffffffff) % M for k in range(HASHES)]
for w in words:
    for s in spots(w): bits[s >> 3] |= 1 << (s & 7)
json.dump({'about': 'Real names and words, packed (tools/realnames.py): what no invented name may be. Read by js/gen/tongue.js.', 'words': len(words), 'bits': M, 'hashes': HASHES, 'data': base64.b64encode(bytes(bits)).decode()},
          open(ROOT / 'data/realnames.json', 'w'), indent=1)
print(len(words), 'words,', len(bits), 'bytes')
json.dump(sorted(words), open('/tmp/work/realwords.json', 'w'))
