# Undertone word data

Built by `../tools/build_words.py`. Everything here is loaded by the server only.

- `vectors.bin` and `ladder.bin` are derived from [ConceptNet Numberbatch](https://github.com/commonsense/conceptnet-numberbatch) 19.08 by Robyn Speer, Joshua Chin and Catherine Havasi (Luminoso Technologies), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: cut down to about 10,000 English nouns, rescaled and rounded to 8 bits. These two files are shared under the same licence.
- `words.json` was filtered with [WordNet 3.1](https://wordnet.princeton.edu/) (Princeton University), [wordfreq](https://github.com/rspeer/wordfreq) and [naughty-words](https://github.com/LDNOOBW/naughty-words-js) (CC BY 4.0).
