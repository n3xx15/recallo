# User guide

DREM shows its interface in the Windows display language (German or English, otherwise English). Change it under *Einstellungen → Darstellung → Sprache der Oberfläche* / *Settings → Appearance → Interface language*. Menu names below are quoted in German with the English name in brackets where helpful.

## First start

DREM opens with three example decks. The sidebar shows your **Bibliothek** (folders and decks) with the number of cards due today. **Übersicht** shows totals, the distribution over the six phases and all top-level folders and decks.

## Decks and folders

- **New deck:** **＋** in the sidebar → *Neue Kartei*. Choose *Sprache lernen* (pick the language you learn and the language of translations – this cannot be changed later) or *Allgemeines Wissen* (any topic).
- **New folder:** **＋** → *Neuer Ordner*, or *Unterordner* on a folder page.
- **Move:** drag a deck or folder in the sidebar onto a folder, or onto *Hierher ziehen = oberste Ebene*. Alternatively *⋯ → Verschieben nach …*.
- **Dissolve a folder:** *⋯ → Ordner auflösen*. Contents move one level up; nothing is deleted.

## Adding cards

Deck page → **Karte**. Choose the card type; required fields are marked by the absence of *(optional)*. In language decks the fields in the target language have a button for the on-screen keyboard, and your hardware keyboard types the target script directly. *Speichern & nächste* keeps the dialog open for quick entry. Double-click a card in the list to edit it, change its phase or pause it.

## Studying

- **Lernen** studies due cards of the current deck, folder or – on the overview – everything.
- **Frei üben** asks cards without changing their phases.
- **Multiple choice:** click or press `1`–`4`. With several correct answers, select all and press *Prüfen*.
- **Spelling practice** (phases 1–2, for new words and after mistakes by default): the word is shown for a few seconds (*Einprägen*), then covered. Write it from memory and press `Enter`; *Nochmal ansehen* shows it again. If it is not right yet, you see it again and retry. Once correct, DREM continues automatically. In the settings you can choose when it appears (always / new words and mistakes / only mistakes / only new words / never), switch to plain copying with live per-character hints, change the display time or turn off automatic continuing. Words of up to three letters are skipped. This never changes the card's phase.
- **Writing with help** (phase 3 by default): either the word's letters are shown shuffled – click them in the right order or type – or the first letter and the length are given (м _ _ _ _).
- **Tip:** your normal keyboard types Cyrillic/Greek directly in answer fields (by key position); the on-screen keyboard mainly shows where the keys are.
- **Writing** (from phase 3): type the answer, `Enter` checks. *Doch richtig (Tippfehler)* counts a typo as correct; *Weiß ich nicht* reveals the answer.
- **Concept cards** are shown in full the first time, then one of their exercises is asked.
- `Esc` ends the round at any time; answers given so far are saved.

## Keyboards

*Einstellungen → Tastatur*:

- *Deine Tastatur* – your hardware layout, used for the small labels on the on-screen keys. *Automatisch* detects it.
- *Echte Tastatur in der Zielschrift tippen* – for Cyrillic and Greek, your keyboard types by key position (Q → й, W → ц, …).
- *Tastaturbelegung je Sprache* – choose a layout variant where several exist. A preview shows the result.

## Import, export and sharing

- **Import:** *Importieren* (sidebar) or *⋯ → In diese Kartei importieren*. Supported: DREM JSON, folder bundles, CSV, Vokabeltrainer files. The dialog shows how many cards are valid and lists errors.
- **Share a deck:** *⋯ → Exportieren → Zum Teilen*. The file contains no learning progress.
- **Share a folder:** folder page → *⋯ → Ordner exportieren*. One file with all decks and sub-folders.
- **Generate decks with AI:** see [AI_DECK_GENERATION.md](AI_DECK_GENERATION.md).

## Creating decks with Claude

With the optional [Claude connector](CLAUDE_CONNECTOR.md) installed in Claude Desktop, ask Claude directly, e.g. *"Add 20 words about travelling to my deck Russisch – Grundwortschatz."* Claude can also edit cards, change their phase or due date (*"I know these already, put them into phase 5"*), reset or pause them, delete cards and rename or move decks. New decks and changes appear in DREM automatically with a short notification (*Eingang …*); before changes are applied, DREM saves a backup that you can restore under *Einstellungen → Daten → Sicherung wiederherstellen*. If DREM is closed, they are imported at the next start; during a study round, after the round. *Einstellungen → Daten → Eingang öffnen* shows the inbox folder – you can also drop deck files there yourself.

## Speech output

DREM reads aloud with the voices installed in Windows. For Russian and Ukrainian you can additionally install **neural voices** that sound much more natural.

- Click the speaker button next to a term, an example sentence or the solution, or press **Ctrl+Space** while studying.
- After answering, the solution is read once automatically (for gap texts the complete sentence). Turn this off in the settings.
- Only the target language is read in language decks; your own language stays silent.
- **Per deck:** *Kartei bearbeiten → Vorlesen* (*Edit deck → Read aloud*). Language decks are read aloud by default, general decks (e.g. cyber security) are not – switch it on if a general deck is about language.
- Windows voices: stress marks (вода́) are removed before reading because they pronounce better without them – the card still shows them. Neural voices use the stress marks to put the stress where the card says.
- **No speaker button?** The voice for that language is missing. In Windows: *Settings → Time & language → Language & region → add the language* and select *Text-to-speech*, then restart DREM. Settings → Speech lists the installed voices, lets you pick one per language and test it.

### Neural voices (Silero)

*Einstellungen → Sprachausgabe → Neuronale Stimmen* (*Settings → Speech → Neural voices*) → **Installieren**. The dialog lists every server that will be contacted; nothing is downloaded before you confirm.

- One-time download of about 450 MB (just under 900 MB on disk), takes a few minutes. You can keep studying meanwhile.
- Afterwards everything runs offline. Russian uses the voice *xenia* by default; other voices can be chosen per language in the same list as the Windows voices (marked *Neuronal* / *Windows*).
- The first sentence after starting DREM takes a few seconds while the model loads; repeated sentences are cached.
- If a neural voice fails, DREM falls back to the Windows voice.
- **Entfernen** (*Remove*) deletes runtime, models and cached audio.
- The Silero models may only be used non-commercially (CC BY-NC 4.0).

## Settings

Settings are split into categories on the left; the search box above them finds a setting across all categories (Esc clears it). Changes are saved immediately.

- **Darstellung** (*Appearance*): interface language, colour scheme.
- **Lernsystem** (*Learning system*): intervals per phase, behaviour on wrong answers, repetition within a round, cards per round.
- **Abfrage** (*Questions*): until which phase multiple choice is used, directions, answer tolerance.
- **Schreibtraining** (*Spelling practice*): when and how words are written after the choice, the writing help before free writing.
- **Sprachausgabe** (*Speech*): on/off, auto-play, speed, voice per language, neural voices.
- **Tastatur** (*Keyboard*): your keyboard, typing in other scripts, layout per language.
- **Daten & Datenschutz** (*Data & privacy*): data folder, Claude inbox, full backup and restore.

## Backups and moving to another computer

1. *Einstellungen → Daten & Datenschutz → Sicherung exportieren* on the old computer.
2. Install DREM on the new computer, *Wiederherstellen …* and select the file.

Automatic backups are in `%APPDATA%\Lernsystem\backups`.

## FAQ

**Windows or my antivirus warns about the installer.** The installer is not code-signed. Check the SHA-256 hash against `SHA256SUMS.txt` from the same release, then choose *Weitere Informationen → Trotzdem ausführen*.

**What happens if I don't study for a few days?** Nothing is lost. Due cards accumulate and the oldest are asked first. Use *Maximal pro Runde* to work through them in portions.

**Does DREM need the internet?** No. It never connects to the internet.
