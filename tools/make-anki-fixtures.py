# Builds the test decks with Anki's own library (pip install anki), in both
# package formats. Only for the tests; nothing of Anki ships.
#   python tools/make-anki-fixtures.py test/fixtures/anki
import os, sys, tempfile
from anki.collection import Collection, ExportAnkiPackageOptions

out = os.path.abspath(sys.argv[1])
os.makedirs(out, exist_ok=True)
tmp = tempfile.mkdtemp()
col = Collection(os.path.join(tmp, "collection.anki2"))
png = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360606060000000050001a5f645400000000049454e44ae426082")
col.media.write_data("map.png", png)
col.media.write_data("hola.mp3", b"ID3")

def add(kind, deck, *fields):
    note = col.new_note(col.models.by_name(kind))
    for i, value in enumerate(fields):
        note.fields[i] = value
    col.add_note(note, col.decks.id(deck))
    return note

first = add("Basic", "Spanish", "Capital of <b>Peru</b>", "Lima&nbsp;<br>on the coast<div>since 1535</div>")
add("Basic", "Spanish", 'hello [sound:hola.mp3]', 'hola <img src="map.png">')
add("Basic", "Spanish", '<img src="map.png">', "Peru")
add("Basic", "Spanish", '<script>alert(1)</script>Safe<img src=x onerror="alert(2)">', '<a href="javascript:alert(3)">link</a><style>b{}</style>')
add("Basic (and reversed card)", "Spanish::Verbs", "to eat", "comer")
add("Cloze", "Spanish", "{{c1::Lima}} is the capital of {{c2::Peru::country}}", "Extra note")
add("Basic", "Maths", r"Mean: \(\frac{a+b}{2}\)", r"[$]x^2 \le \alpha[/$]")
add("Basic (type in the answer)", "Maths", "2 + 2", "4")

# One review, so that the file holds scheduling.
col.decks.select(col.decks.id("Spanish"))
card = col.sched.getCard()
col.sched.answerCard(card, 3)

def package(name, scheduling, legacy):
    col.export_anki_package(out_path=os.path.join(out, name), limit=None,
        options=ExportAnkiPackageOptions(with_scheduling=scheduling, with_deck_configs=False, with_media=True, legacy=legacy))

package("new.apkg", True, False)
package("old.apkg", True, True)
col.export_note_csv(out_path=os.path.join(out, "notes.txt"), limit=None, with_html=True, with_tags=True, with_deck=True, with_notetype=True, with_guid=True)
col.export_card_csv(out_path=os.path.join(out, "cards.txt"), limit=None, with_html=True)
col.export_collection_package(os.path.join(out, "new.colpkg"), include_media=True, legacy=False)
col = Collection(os.path.join(tmp, "collection.anki2"))
col.export_collection_package(os.path.join(out, "old.colpkg"), include_media=True, legacy=True)
