# Vocabulary Drawer — PDF-to-Flashcard Generator

A client-side flashcard app for language learners. Vocabulary text is parsed in the browser (or ahead of time with the
included Python script), and all progress is saved to `localStorage`.
Learners can optionally create an account to sync between devices, through the
small backend in `api/`.

## Setup

```bash
npm install      # plain install works (no --legacy-peer-deps needed)
npm run dev      # local dev server
npm run build    # production build -> dist/
```

## Android app (APK)

The `android/` folder is a Capacitor project that wraps the same web app.
The Android build is served from `/` instead of `/vocab_draw/`, so it
has its own build mode (see `vite.config.js`):

```bash
npm run build:android            # vite build --mode android + cap sync
cd android && ./gradlew assembleRelease
# -> android/app/build/outputs/apk/release/app-release.apk
```

Requirements: JDK 21 and the Android SDK (platform 36). Release builds are
signed when `android/keystore.properties` exists (`storeFile`, relative to `android/app/`,
`storePassword`, `keyAlias`, `keyPassword`); that file and the `.jks`
key are git-ignored and must never be committed. Always sign updates
with the same key, or Android refuses to update the installed app.

Features the WebView doesn't have go through Capacitor plugins, wrapped
in `src/utils/native.js` and `speech.js`: export opens the share sheet,
Listen uses the phone's text-to-speech, and the back button closes
whatever is open before leaving the app.

The page must not set `viewport-fit=cover`: Capacitor would then pass the
status and navigation bar sizes to the page, and Android 14 and older end
up counting them twice. `BarColorPlugin.java` paints the bars instead.

App icon and splash are generated from `assets/` with
`npx @capacitor/assets generate --android`.

The app's saved words live inside the app, separate from the website's
browser storage. To move words between them, use Settings → Export, then
Settings → Restore from backup on the other side.

## Account and sync

Settings → Account. Learners create an account with an email and password;
words, tags, progress and saved formats are then the same on every device
they sign in on. Settings (theme, shuffle…) and recently viewed words stay
per device.

    app and website  →  api/ (on Vercel)  →  MongoDB Atlas

The database password lives only on the server. Never put it in the app or
in GitHub: anyone can unpack an APK. The server sends no emails, so
a forgotten password can only be reset with a recovery code. That's optional:
learners get one in Settings → Account → Manage account, which also changes
the password, name and email, lists the signed-in devices, and deletes the
account (signing in within 30 days brings it back; signing up again with the
same email and password offers that, or an empty account).

How sync works (`src/hooks/useCloudSync.js`, `shared/syncMerge.js`): a
change is sent within two seconds, and only the changed fields, so edits
made on two devices are merged. A device on screen asks "anything new since
version N?" every 30 seconds while it's in use, every 10 seconds while another
device is in use too, every minute after 5 idle minutes, and stops after an hour or when it's not on screen. An always-open
connection would be a little faster, but would use up Vercel's free
allowance. Offline changes are sent later. The server keeps a copy from
each of the last 7 days with changes (Settings → Account → Earlier copies).

Ready-made words are stored as just their number plus what the learner
changed or marked (`packCard` in `shared/readyWords.js`), so 1,000 of them take
about 3 KB. The API still sends and receives complete words. Don't put a
version from before 3.0 back online: it can't fill in the missing texts.

### Putting the server online (once)

1. **Atlas → Database & Network Access**: give the database user a new
   password, and allow network access from anywhere (`0.0.0.0/0`; Vercel has
   no fixed address, so the password is what protects the database).
2. **Atlas → Connect → Drivers**: copy the connection string and put the
   password in it.
3. **Vercel → Add New → Project**: import this repository and leave the
   settings as they are. Add the environment variable `MONGODB_URI` with the
   connection string. Deploy. This publishes the website and the backend
   together, and every push to GitHub updates both.
4. Open `https://YOUR-PROJECT.vercel.app/api`. It says whether it works, or
   what to fix.
5. For the Android app, copy `.env.example` to `.env`, set `VITE_API_URL` to
   the address without `/api`, and build the app again.

To run it all locally: `MONGODB_URI=… npm run api` in one terminal and
`npm run dev` in another.

### Natural voices

`npm run build` downloads them (`scripts/get-voices.js`) into `public/voices/`,
which isn't on GitHub; Vercel does this by itself. To have them with `npm run dev`
too, run `npm run voices` once. They are static files: the database and the
server functions aren't involved. The Android app leaves them out.

Credits: [Piper](https://github.com/OHF-Voice/piper1-gpl) voices made from LJ Speech
(public domain), Thorsten-Voice (CC0), SIWIS by the University of Edinburgh
(CC BY 4.0), Nabu Casa's Turkish and Russian recordings (CC0) and the
M-AILABS Italian recordings; packed by sherpa-onnx. They're run by onnxruntime-web (MIT) and
[espeak-ng](https://github.com/ianmarmour/espeak-ng.js) (GPL-3.0).

## Features

- **First page** — a new device starts with creating an account, signing in,
  or going on without one (`components/WelcomePage.jsx`), then asks which
  language to learn (`components/LanguagePage.jsx`).
- **1,000 ready-made words** — in English, German, French, Turkish, Russian,
  Bangla and Italian, each from any of the others, by topic and with an
  example (`components/ReadyWordsPage.jsx`). Corrections go in
  `shared/wordList.js`; never remove or reorder its words.
- **Study by marking** — tap the card to flip it, then **Done** or
  **Difficult** to tag it and move on, with Undo. Pressing
  the same one again on a marked card takes the mark off. A card can be both. Previous, Next and
  swiping browse without marking.
- **Automatic format detection** — paste a list and the format is picked
  for you (`utils/detectFormat.js`), with a live preview and word count.
  The options below are there when the guess is wrong.
- **Light, dark or system theme** — in Settings.
- **Guided tour** — each page shows a short tour the first time it opens
  (`components/Tour.jsx`). Settings can replay it.
- **Manage like folders** — open a category to see, rename or delete it.
  Select (or press and hold) words to move, tag or delete many at once.
  Deleting, merging and other risky steps ask first
  (`components/ui/Confirm.jsx`), and changes to words also offer Undo.
- **One word editor** — tap a word on Manage, or the pencil on a card, to
  edit, move, duplicate or delete it.
- **Ways to set the input format**:
  - **Presets** (default) — pick the example that looks like your list.
    The flexible ones (`utils/smartParser.js`) cope with numbers, bullets,
    mixed separators, brackets and occasional example sentences; the
    separator can also be set by hand. The strict ones are numbered,
    quoted, colon, space-separated and three-line.
  - **Questions** — answer two plain-language questions ("what
    separates the word from its meaning?", "is there an example
    line?") by picking from chips like *a space*, *a colon*, *a dash*,
    *an arrow*, or typing your own symbol. A live preview shows the
    parsed result as you choose, before you even click Parse. No regex
    knowledge needed.
  - **Advanced** — write your own regex with named groups
    `(?<word>)` `(?<meaning>)` `(?<example>)` `(?<exampleMeaning>)`,
    for formats the other modes can't express.
  - Any of the three can be saved as a named profile for reuse.
  - With any format, **Swap word and meaning** flips lists that start with
    the meaning, and lists without category names can be given one.
- **File import** — paste text directly, or load a `.txt`, `.pdf`
  (text extracted client-side via `pdfjs-dist`, lazy-loaded), or
  `.json` file (tolerant of alternate key names like `term`/`translation`).
- **Export** — from Settings, download your word list as `.txt` or
  `.json`, scoped to: All Words (grouped by category), a single
  category, or "no category" (grouped by sub-category/tag instead, so
  a word with multiple tags appears once under each one it belongs to).
- **History** — Settings shows the last 30 distinct words you've
  viewed, most recent first. Tap one to open its card.
- **Mergeable / renameable main categories** — open a category
  in Manage and tap Rename; an existing name merges the two.
- **Custom sub-categories (tags)** — beyond the built-in Difficult /
  Easy / Favorite / Done, add your own tags from any category's "+ New
  tag" control. Tags can be renamed; custom tags can also be deleted.
- **"Unread" sub-category** — a derived, always-on view (right under
  "All") showing every card that doesn't have the "Done" tag yet — so
  unfinished or never-reviewed words are always easy to find in one
  place, in any category. It isn't a real tag: there's no button for
  it on the flashcard, and nothing to rename or delete — it's just the
  complement of "Done", computed live, so it can never fall out of sync.
- **Multi-tagging** — a card can hold several tags at once (e.g. Easy +
  Done, or Favorite + Done). The one exception: Difficult and Easy are
  mutually exclusive — selecting one clears the other.
- **Visual regex feedback** — while building a format in "Questions" or
  "Advanced" mode, paste a sample of your real text and see it
  highlighted live: word in one color, meaning in another, example and
  its translation in two more, with a swatch legend. Shows exactly what
  your pattern is selecting before you commit to it.
- **Backup & restore** — Settings has a "Restore from backup" uploader
  that reads back a `.txt` or `.json` file previously made with Export,
  bringing categories and tags back exactly as they were (custom tags
  that were since deleted are automatically re-created). For backups
  you intend to restore later, export with "All words (grouped by
  category)" — the "no category" grouping is for reading, not backup,
  since it can't always reconstruct which tags belonged to the same card.
- **Duplicate detection on import/restore** — before anything is added,
  incoming cards are checked against your existing deck by **word +
  meaning only** (case/whitespace-insensitive) — category, tags, and
  examples are ignored, since the same word with a genuinely different
  meaning should never be flagged. Anything that matches shows up in a
  review screen, skipped by default, with a one-click "add anyway" per
  item or in bulk.
- **Keyboard navigation** — Space or Enter flips the active card,
  ArrowRight/ArrowLeft move to the next/previous card, 1–9 toggle the
  card's tags, G / L mark it Done / Difficult and go on, P pronounces the word, Escape closes open drawers.
  Disabled automatically while typing in any text field.
- **Study view** — a deck bar names the deck you're in and how much of it
  you've learned (tap it on mobile to switch decks), with Shuffle and
  Reverse beside it. The card slides in from the direction you moved, and
  finishing a lap offers to study what's still unread. After flipping,
  the card's header keeps showing the word next to its meaning.
- **Resume where you left off** — the current deck, tag and card are
  saved on every move and mirrored into the URL
  (`?deck=First+Category&tag=unread&card=card-0042`). Refreshing or
  reopening the browser lands on the same card, and a copied link
  opens that exact card, like a YouTube `&t=55s` link.
- **Audio pronunciation** — turn it on in Settings and pick a voice
  language; each card gets a Listen button (Web Speech API, no network).
  Ready-made words always use the voice of their own language. Linux and
  computers without a voice for the language get a natural one that runs in
  the browser (`utils/naturalVoice.js`).
- **Mobile navigation** — Study / Add words / Manage live in a bottom
  tab bar on phones and in the top bar on desktop, always in the same place.

## Project structure

```
api/index.js                   Backend: accounts and words in MongoDB
shared/wordList.js             The 1,000 ready-made words in 7 languages
shared/readyWords.js           Turns that list into cards, and shortens them for the database
shared/syncMerge.js            Combines changes from several devices (used by app and backend)
parser.py                      Standalone Python parser (numbered text -> JSON)
src/
  utils/
    textParser.js               Client-side parser for the original numbered format
    smartParser.js               The flexible presets
    easyFormatBuilder.js         Turns plain-language choices into a regex (the "Questions" mode)
    formatProfiles.js           All format presets + custom regex engine + match-span inspector
    fileImport.js                .txt / .pdf / .json file reading and normalization
    exportWords.js               Builds .txt / .json exports, scoped by category or tag
    backupImport.js              Reads the app's own export formats back into full cards
    duplicates.js                Word+meaning duplicate detection (category/tags ignored)
    categoryTree.js              Categories, tags, multi-tag toggling, category merge, derived "unread"
    detectFormat.js              Guesses the layout of pasted text
    cloudApi.js                  Calls the backend
    speech.js, naturalVoice.js   Reads words aloud, with the device's voice or a natural one
    native.js, theme.js          Android/browser differences; light/dark theme
    storage.js                   localStorage read/write + old-data migration
  hooks/
    useFlashcards.js             Cards, tags, format profiles, history, marking engine, persistence
    useCloudSync.js              When to sync, first sign-in, earlier copies
    useDeckNavigation.js         Active deck position, shuffle, reveal-reset
    useKeyboardShortcuts.js      Space/Enter to flip, arrows to navigate, G/L to mark
    useDismiss.js                Escape / Android back close the topmost overlay
  components/
    Sidebar.jsx                  Category "drawer" + tag sub-filters, category/tag management
    Flashcard.jsx                The interactive index-card (click-to-flip, multi-tag buttons)
    DeckControls.jsx             Previous, Difficult, Done, Next
    ManagePage.jsx               Searchable word list grouped by category
    WordEditorSheet.jsx          Add / edit one word
    ui/                          Sheet (dialogs), Toast (messages with Undo)
    SettingsPanel.jsx            Slide-in settings drawer: preferences, export, restore, history, reset
    AccountPanel.jsx             Settings → Account
    ManageAccountSheet.jsx       Password, name, email, devices, recovery code, delete
    WelcomePage.jsx              First page: account, or go on without
    LanguagePage.jsx             Which language to learn, and from which
    ReadyWordsPage.jsx           Pick from the ready-made words
    SignInForm.jsx               Sign in, create account, forgotten password
    SignInSheet.jsx              The same in a dialog, for Settings
    RecoveryCodeSheet.jsx        Shows a new recovery code once
    ChooseWordsSheet.jsx         First sign-in on a device that already has words
    Tour.jsx                     Guided tour, one per page
    BulkSheets.jsx               Move / tag / rename dialogs for Manage
    ImportPanel.jsx              Presets/Questions/Build your own/Regex format selection + paste/file import
    RegexHighlightPreview.jsx    Color-coded "what is my format selecting" live highlight
    DuplicateReviewPanel.jsx     Shared skip/add-anyway review screen for import + restore
  App.jsx                        Layout + wiring between the above
  main.jsx, index.css            Entry point + design tokens / global styles
tailwind.config.js               Color palette (paper/ink/rule/accent/sage/brass) + fonts
```

## How the data flows

1. **Parsing** (`formatProfiles.js`, built on `textParser.js` for the
   original format) turns raw text into a flat array of card objects:
   `{ id, category, word, meaning, example, exampleMeaning, statuses }`.
   `statuses` is an array, since a card can hold multiple tags at once.
2. **`categoryTree.js`** is the only place that knows how to turn that
   flat array into a navigable tree (categories → All/Difficult/Easy/
   Favorite/Done/custom tags). There is no separately-stored nested
   tree — every view is a filter over the same array, which is what
   makes tag updates appear consistently everywhere (e.g. a card tagged
   "Difficult" instantly shows up under both its own category's
   Difficult view *and* "All Words → Difficult"). `toggleCardTag()` also
   lives here, enforcing the Difficult/Easy exclusivity rule.
3. **`useFlashcards.js`** owns cards, the active tag list, format
   profiles, and settings; persists all of it to `localStorage` on
   every change; and exposes `toggleTag`, `mergeCategory`, `addCustomTag`,
   `renameTag`, and `deleteCustomTag` as the write paths for each kind
   of edit.
4. **`useDeckNavigation.js`** owns *where you are* in the currently
   filtered deck — separate from the data itself, since it needs to
   reset/reshuffle whenever you switch categories without touching the
   underlying cards.
5. **`useKeyboardShortcuts.js`** wires Space/Enter/arrow keys to the
   deck-navigation actions, guarded so it never fires while a text
   field (import textarea, rename input, regex pattern field) has focus.

## Using the Python parser instead

If you'd rather pre-process a large vocabulary file outside the browser
(numbered format only — for other formats, use the in-app presets or
regex mode):

```bash
python parser.py input.txt output.json
```

The resulting `.json` can then be loaded directly through the in-app
"Load .txt / .pdf / .json" button.

## Design notes

The visual language is a "card-catalog drawer": warm paper tones, a serif
(Fraunces) for the headword like a printed dictionary entry, monospace
(IBM Plex Mono) for catalog-style metadata, and a
3D flip on the flashcard as the one signature flourish. Colors are CSS
variables in `src/index.css` (light and dark), named in
`tailwind.config.js`; change them there to retheme the whole app.


## Sample text input:

On the Add Words page, select "Preset" formatting and paste the text below into the input field.

```text

FIRST CATEGORY 

1. Ben I
Ben bir öğrenciyim. I am a student.
2. Sen You (Singular)
Sen nasılsın? How are you?
3. O He / She / It
O mutlu. He / She is happy.
4. Biz We
Biz evdeyiz. We are at home.
5. Siz You (formal or plural)
Siz ne yapıyorsunuz? What are you doing?
6. Onlar They
Onlar okulda. They are at school.
7. Bir A / One
Bir elma al. Take one apple.
8. Bu This
Bu benim kitabım. This is my book.
9. Şu That (one)
Şu senin mi? Is that yours?
10. O That
O araba çok eski. That car is very old.
11. Ne What
Bu ne? What is this?
12. Kim Who
Kim geldi? Who came?

SECOND CATEGORY

13. Nasıl How
Nasıl gidiyor? How's it going?
14. Niçin / Neden Why
Neden geldin? Why did you come?
15. Hangi Which
Hangi renk? Which color?
16. İçin For
Senin için. For you.
17. Ama But
Gitmek istiyorum ama zamanım yok. I want to go, but I don’t have time.
18. Ve And
Elma ve portakal almak istiyorum. I want to buy apples and oranges.
19. Değil Not
Bu doğru değil. This is not correct.
20. Var There is / To have
Evde ekmek var. There is bread at home.

```