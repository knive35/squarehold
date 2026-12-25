"""Builds Undertone's word data (../data). Only needed to change the vocabulary.

  pip install numpy wordfreq
  npm pack wordnet-db naughty-words     (unpack both)
  curl -O https://conceptnet.s3.amazonaws.com/downloads/2019/numberbatch/numberbatch-en-19.08.txt.gz
  python build_words.py numberbatch-en-19.08.txt.gz <wordnet-db>/dict <naughty-words>/en.json

Writes
  words.json    the clue vocabulary, alternative spellings, and the words the game deals
  vectors.bin   one row of 300 signed bytes per word, unit length before scaling by `scale`
  ladder.bin    int16 per word and rank in RANKS: how similar (x 10000) its Nth closest word is
"""
import collections, gzip, json, os, re, sys
import numpy as np
from wordfreq import zipf_frequency

BATCH, DICT, RUDE = sys.argv[1:4]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
RANKS = [1, 3, 6, 12, 25, 50, 100, 250, 500, 1000, 2500, 5000]
MIN_ZIPF = 2.9

# WordNet lists these as nouns, but nobody would use them as one.
STOP = set('do does have has get let put will must may can could shall make give take say said see saw seen know tell ask go come keep need use try seem '
           'yes no not one two three four five six seven eight nine ten eleven twelve ism ist zee ohm inc etc esp who what why how when where'.split())
# Not in the word list below, but unwelcome in a party game.
UNWELCOME = set('negro negroid nigra nigger wop dyke spic chink gook kike paki raper rape rapist molester molestation pedophile paedophile pederast suicide holocaust genocide '
                'retard retardation spaz tranny homo queer lesbian gay fairy sissy whorehouse brothel prostitute prostitution harlot slut strumpet concubine '
                'intercourse copulation fornication sexuality sperm vagina penis testicle scrotum rectum anus feces faeces excrement turd crap piss urine breast bosom '
                'terrorist terrorism beheading lynching lynch slavery slave coolie redskin squaw mulatto gypsy savage cripple midget molest porn pornography stripper '
                'nazi nazism fascist jihad infanticide foetus fetus abortion miscarriage condom libido foreplay lust orgy harem pimp nude nudist nudism heroin cocaine crack'.split())
# Fine as clues, but poor words to have to describe.
NOT_DEALT = set('might chosen sir addition freak idiot minority discrimination disability disease cancer death victim java prey output user survivor refugee might hell'.split())
CONCRETE = {5, 6, 8, 13, 17, 18, 19, 20, 27, 15}  # animal, artefact, body, food, object, person, phenomenon, plant, substance, place


def lines(name):
    for l in open(os.path.join(DICT, name)):
        if l[0] != ' ':
            yield l.split()


spelled = collections.defaultdict(set)  # to tell proper nouns apart
for p in lines('data.noun'):
    for k in range(int(p[3], 16)):
        spelled[p[4 + 2 * k].lower()].add(p[4 + 2 * k])
tags = collections.defaultdict(lambda: [0] * 6)  # uses counted as noun, verb, adjective, adverb
field, senses = {}, collections.Counter()
for key, _, order, count in lines('index.sense'):
    w, rest = key.split('%')
    kind = int(rest[0])
    tags[w][kind] += int(count)
    if kind == 1:
        senses[w] += 1
        if order == '1':
            field[w] = int(rest.split(':')[1])
modifiers = {p[0] for n in ('adj', 'adv') for p in lines('index.' + n)}
rude = set(json.load(open(RUDE))) | UNWELCOME


def share(w):
    t = tags[w]
    return t[1] / sum(t) if sum(t) else None


def wanted(w):
    if not re.fullmatch('[a-z]{3,14}', w) or w not in spelled[w] or w in rude or w in STOP:
        return False
    if any(r in w for r in ('fuck', 'shit', 'whore', 'cunt', 'nigg')) or zipf_frequency(w, 'en') < MIN_ZIPF:
        return False
    s = share(w)
    return w not in modifiers or (s is not None and s >= 0.12)


words, rows = [], []
for l in gzip.open(BATCH, 'rt'):
    w = l[:l.index(' ')]
    if wanted(w):
        words.append(w)
        rows.append(np.array(l.split()[1:], dtype=np.float32))
V = np.array(rows)
V /= np.linalg.norm(V, axis=1, keepdims=True)
at = {w: i for i, w in enumerate(words)}

# One spelling and one form per word: plurals and British spellings point at the word kept.
SWAPS = [('ies', 'y'), ('ves', 'f'), ('ves', 'fe'), ('men', 'man'), ('es', ''), ('s', ''), ('our', 'or'), ('ours', 'or'), ('tre', 'ter'), ('bre', 'ber'),
         ('isation', 'ization'), ('ogue', 'og'), ('ence', 'ense'), ('gramme', 'gram'), ('mould', 'mold')]
ODD = {'grey': 'gray', 'tyre': 'tire', 'pyjamas': 'pajamas', 'pyjama': 'pajama', 'cheque': 'check', 'aeroplane': 'airplane', 'armour': 'armor', 'jewellery': 'jewelry',
       'sulphur': 'sulfur', 'plough': 'plow', 'children': 'child', 'feet': 'foot', 'teeth': 'tooth', 'mice': 'mouse', 'geese': 'goose', 'aluminium': 'aluminum', 'colour': 'color',
       'manoeuvre': 'maneuver', 'doughnut': 'donut', 'whisky': 'whiskey', 'moustache': 'mustache', 'storey': 'story', 'kerb': 'curb', 'programme': 'program', 'saviour': 'savior',
       'traveller': 'traveler', 'counsellor': 'counselor', 'mum': 'mom', 'mummy': 'mummy', 'mommy': 'mom'}
alias = {w: k for w, k in ODD.items() if k in at and w != k}
for w in words:
    if w in alias or w.endswith('ss'):
        continue
    for a, b in SWAPS:
        k = w[:-len(a)] + b
        if w.endswith(a) and len(k) >= 3 and k in at and k != w and V[at[k]] @ V[at[w]] > 0.45:
            alias[w] = k
            break
for w in alias:
    while alias[w] in alias:
        alias[w] = alias[alias[w]]
kept = [w for w in words if w not in alias]
V = V[[at[w] for w in kept]]

# The words the game deals: everyday things, and trickier ideas and double meanings.
everyday, tricky = [], []
for i, w in enumerate(kept):
    z, s, f = zipf_frequency(w, 'en'), share(w), field.get(w)
    if len(w) < 4 and z < 4.6 or s is None or s < 0.75 or sum(tags[w]) < 3 or w.endswith('ing') or w in NOT_DEALT:
        continue
    if f in CONCRETE and z >= 3.9 and senses[w] <= 6:
        everyday.append(i)
    elif z >= 4.1:
        tricky.append(i)

scale = 127 / np.abs(V).max()
Q = np.round(V * scale).astype(np.int8)
U = Q.astype(np.float32)
U /= np.linalg.norm(U, axis=1, keepdims=True)
ladder = np.zeros((len(kept), len(RANKS)), dtype='<i2')
for i in range(0, len(kept), 1000):
    s = -np.sort(-(U[i:i + 1000] @ U.T), axis=1)  # column 0 is the word itself
    ladder[i:i + 1000] = np.round(s[:, RANKS] * 10000)

os.makedirs(OUT, exist_ok=True)
Q.tofile(os.path.join(OUT, 'vectors.bin'))
ladder.tofile(os.path.join(OUT, 'ladder.bin'))
with open(os.path.join(OUT, 'words.json'), 'w') as f:
    json.dump({'dims': V.shape[1], 'ranks': RANKS, 'words': kept, 'alias': alias, 'everyday': everyday, 'tricky': tricky}, f, separators=(',', ':'))
print(len(kept), 'words,', len(alias), 'aliases,', len(everyday), 'everyday,', len(tricky), 'tricky')
