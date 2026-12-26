# InDesign MCP Server

[![Validate](https://github.com/studio-prisma/indesign-mcp-server/actions/workflows/validate.yml/badge.svg)](https://github.com/studio-prisma/indesign-mcp-server/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![InDesign 21.x](https://img.shields.io/badge/InDesign-21.x-ff3366.svg)](https://www.adobe.com/products/indesign.html)
[![Node 18+](https://img.shields.io/badge/Node-18%2B-339933.svg)](https://nodejs.org/)
[![Tools 88](https://img.shields.io/badge/tools-88-6236ff.svg)](#was-er-kann)
[![Tests 333](https://img.shields.io/badge/tests-333-brightgreen.svg)](#tests)

Adobe InDesign aus Claude Desktop oder einem beliebigen MCP-Client steuern —
Dokumente aufbauen, Text und Bilder setzen, Bestehendes umgestalten und
umsortieren, das Ergebnis vor dem Export prüfen. 88 Werkzeuge, jedes Argument
geprüft, ein Undo-Schritt je Aufruf, dazu generischer Zugriff auf den Rest des
DOM.

**Windows** (PowerShell + COM) und **macOS** (osascript).

**[English version →](README.md)**

> Fork von [lucdesign/indesign-mcp-server](https://github.com/lucdesign/indesign-mcp-server),
> das nur unter macOS läuft. Dieser Fork ergänzt Windows-Unterstützung, prüft
> jedes Werkzeug-Argument, berichtet, wie das Dokument tatsächlich aussieht,
> und bringt Tests mit. Siehe [Unterschiede zum Ausgangsprojekt](#unterschiede-zum-ausgangsprojekt).

> Betreut von **studio-prisma**.

---

## Warum es das gibt

Zwei Dinge machen skriptgesteuerte InDesign-Arbeit schwerer, als sie aussieht.
Beide sind hier adressiert.

**Ein Server kann melden, was er getan hat, aber nicht, wie die Seite
aussieht.** Ein Bildimport, der still nichts erzeugt hat, meldet trotzdem
„platziert“; ein Textrahmen, der seinen Inhalt nicht fassen kann, meldet
„angelegt“. `inspect_page` und `check_layout` schließen diese Lücke, und die
Werkzeuge berichten den Dokumentzustand statt ihres eigenen Erfolgs.

**Eigenschaftsnamen verschieben sich zwischen InDesign-Versionen,** und ein
Name, den die aktuelle Version nicht kennt, scheitert nicht leise — er bricht
den gesamten Aufruf ab, sodass das Werkzeug aus sachfremden Gründen kaputt
wirkt. `npm run verify-api` prüft jeden Namen, den dieser Server schreibt,
gegen die laufende Anwendung.

---

## Voraussetzungen

- Node 18 oder neuer für den Server; Node 20 oder neuer für die Testsuite
- Adobe InDesign, **gestartet**, im selben Benutzerkontext wie Node

Der zweite Punkt ist keine Formalie. COM trennt über Integritätsstufen: Läuft
InDesign als Administrator und Node nicht oder umgekehrt, findet Node das
COM-Objekt nicht.

## Einrichten

Schritt für Schritt mit Abbruchpunkten, Security-Gate und Notaus: [docs/INSTALL.de.md](docs/INSTALL.de.md). Die Kurzfassung:

```bash
npm ci
npm run smoke
```

`npm run smoke` liest Name und Version und fasst kein Dokument an:

```
Platform : { "platform": "win32", "mode": "windows-com", … }
InDesign : Adobe InDesign | 21.5.1.73

Result   : reachable
```

Meldet er *not reachable*, zuerst die registrierte ProgID prüfen:

```powershell
Get-ChildItem 'HKLM:\SOFTWARE\Classes' |
  Where-Object { $_.PSChildName -like 'InDesign.Application*' }
```

Fehlt die passende in `WIN_PROGIDS` in
[lib/indesign-driver.js](lib/indesign-driver.js), dort ergänzen.

## Einbinden in Claude Desktop

```json
{
  "mcpServers": {
    "indesign": {
      "command": "node",
      "args": ["<pfad-zum-repo>/index.js"],
      "env": {
        "INDESIGN_ALLOWED_DIRS": "<pfad-zum-arbeitsordner>"
      }
    }
  }
}
```

### Zuerst den Leitfaden laden

Der Server bietet zwei MCP-Resources an: `indesign://guide` und
`indesign://tools`. Der Leitfaden enthält, wofür eine Werkzeugbeschreibung der
falsche Ort ist — dass Indizes von vorn nach hinten laufen, dass Geometrie in
Millimetern und Schriftgrad in Punkt angegeben wird, was ein stilles Scheitern
bedeutet und was dagegen hilft. In Claude Desktop über das **+** im
Eingabefeld hinzufügen, bevor die Arbeit losgeht; das senkt die Zahl der
Aufrufe, die ins Leere laufen, spürbar.

`INDESIGN_ALLOWED_DIRS` begrenzt jede Dateioperation auf die genannten
Verzeichnisse. Der Trenner ist der Plattform-Trenner — `;` unter Windows, `:`
unter macOS. Ohne die Variable kann kein Werkzeug eine Datei öffnen,
platzieren, speichern oder exportieren. Eng halten: ein Arbeitsordner, nicht
das Home-Verzeichnis. Auch innerhalb der erlaubten Ordner bleiben Schlüssel-,
Autostart- und Skriptordner gesperrt (`.ssh`, Autostart, `LaunchAgents`,
Adobe-Skriptordner, Shell-Profile), und jedes Dateiwerkzeug nimmt nur die
Endungen an, mit denen es arbeitet.

### Zerstörende Vorgänge bestätigen

Speichern unter einem Pfad, Schließen, Exportieren, Verpacken,
Datenzusammenführung und das Löschen einer Seite oder eines Objekts brauchen
ein Ja von **dir**, nicht vom Modell. Der Server fragt über MCP-Elicitation:
Der Client zeigt einen Dialog mit dem aufgelösten Pfad oder dem Objekt und der
Folge. Alles außer einem Ja — ablehnen, Dialog schließen, fünf Minuten keine
Antwort — lässt Dokument und Datenträger unberührt. Das Modell kann den Dialog
nicht beantworten, und das frühere Argument `confirmDestructive` hat keine
Wirkung mehr.

| Dein Client | Was passiert |
|---|---|
| unterstützt Formular-Elicitation (z. B. Claude Code im Terminal) | du wirst jedes Mal gefragt |
| unterstützt sie nicht | diese Werkzeuge lehnen ab, alles andere funktioniert |
| unterstützt sie nicht, und `INDESIGN_ALLOW_UNCONFIRMED=1` ist gesetzt | sie laufen ohne Rückfrage dieses Servers |

Claude Desktop gehört im Chat zur zweiten Zeile (Stand Dezember 2026): Es zeigt keine Dialoge für
Server mit Protokollversion 2025-11-25, und die spricht das hier verwendete
SDK. `INDESIGN_ALLOW_UNCONFIRMED` kommt in den `env`-Block neben
`INDESIGN_ALLOWED_DIRS`. Nur setzen, wenn der Client vor jedem
Werkzeugaufruf fragt, und dort für die genannten Werkzeuge nicht „immer
erlauben“ wählen — diese Rückfrage ist dann die einzige. Es zählt nur der
genaue Wert `1`, und ein Client, der Dialoge zeigen kann, zeigt sie weiterhin.

Nicht erfasst: `save_document` ohne Pfad, das das offene Dokument in seine
eigene Datei speichert, und Änderungen, die nichts löschen, etwa Verschieben
oder Formatieren.

`INDESIGN_ALLOW_ARBITRARY_CODE` **nicht** setzen. Die Variable schaltet ein
Werkzeug frei, das beliebiges ExtendScript ausführt, und umgeht damit jede
hier beschriebene Prüfung.

---

## Was er kann

| Bereich | Werkzeuge | Wofür |
|---|:--:|---|
| **[Das Dokument sehen](#das-dokument-sehen--19-werkzeuge)** | 19 | Was auf der Seite steht, wo, auf welcher Ebene — und was daran nicht stimmt |
| **[Seiten aufbauen](#seiten-aufbauen--25-werkzeuge)** | 25 | Dokumente, Seiten, Rahmen, Formen, Bilder, Tabellen, Ebenen, Verkettung, Abschnitte |
| **[Bestehendes ändern](#bestehendes-ändern--18-werkzeuge)** | 18 | Verschieben, skalieren, umsortieren, ausrichten, gruppieren, transformieren, Effekte |
| **[Text und Formate](#text-und-formate--16-werkzeuge)** | 16 | Bearbeiten, formatieren, suchen und ersetzen, Formate und Farben |
| **[Ausgabe](#ausgabe--8-werkzeuge)** | 8 | PDF, Bilder, EPUB, IDML, Verpacken, Preflight |
| **[Alles Übrige](#alles-übrige--3-werkzeuge)** | 3 | Generischer Zugriff auf den Rest des DOM |

### Das Dokument sehen — 19 Werkzeuge

Die wichtigere Hälfte, denn ohne sie ist alles andere Raterei.

`inspect_page` listet jedes Objekt mit Typ, Position, Größe, Ebene und
Zustand. `check_layout` meldet, was *nicht stimmt*: Text, der über seinen
Rahmen läuft, Rahmen ohne Grafik und ohne Füllung, Objekte über dem
Seitenrand, überlappende Objekte samt gemeinsamer Fläche. `get_text_content`
liest Text auf Dokument-, Seiten-, Rahmen- oder Auswahlebene; `find_text`
sucht, ohne etwas zu ändern, und meldet jeden Treffer mit Seite, Rahmen und
Umgebung.

Dazu `inspect_object`, `get_document_info`, `list_text_frames`, `list_layers`,
`list_styles`, `list_color_swatches`, `list_master_pages`, `list_links`,
`get_selected_objects`, `analyze_embedded_objects`, `analyze_text_problems`,
`find_typography_issues`, `list_grep_searches`, `list_sections`,
`preflight_document`.

### Seiten aufbauen — 25 Werkzeuge

`create_document`, `open_document`, `save_document`, `close_document`,
`add_page`, `delete_page`, `duplicate_page`, `navigate_to_page`,
`create_text_frame`, `create_rectangle`, `create_ellipse`, `create_polygon`,
`create_line`, `place_image`, `create_anchored_frame`, `create_table`,
`populate_table`, `create_layer`, `set_active_layer`, `insert_markdown_text`,
`apply_master_page`, `insert_page_number`, `create_section`,
`thread_text_frames`, `data_merge`.

`create_polygon` berechnet den Eckpunkt-Pfad — der einzige Weg zu echten
Ecken, ein ohne ihn angelegtes Polygon ist ein verkapptes Rechteck.
`create_anchored_frame` setzt einen Rahmen in den laufenden Text, sodass er
beim Umbruch mitwandert; er muss dort erzeugt werden, weil InDesign sowohl
`move()` als auch `duplicate()` auf einen Einfügepunkt ablehnt.

`place_image` prüft, ob der Import tatsächlich Grafik erzeugt hat, statt in
jedem Fall Erfolg zu melden — eine fehlerhafte SVG (ein doppeltes `xmlns`
genügt) hinterlässt sonst still einen leeren Rahmen.

### Bestehendes ändern — 18 Werkzeuge

`move_object`, `resize_object`, `delete_object`, `arrange_object`,
`fit_frame`, `transform_object`, `transform_content`, `format_object`,
`apply_effect`, `create_gradient`, `align_objects`, `distribute_objects`,
`group_objects`, `ungroup_objects`, `set_text_wrap`,
`set_text_frame_options`, `format_table`, `undo`.

`transform_object` ändert den Rahmen, `transform_content` die Grafik darin —
so beschneidet man von Hand. `apply_effect` deckt alle neun Effekte und die
sechzehn Füllmethoden ab.

### Text und Formate — 16 Werkzeuge

`edit_text_frame`, `format_text`, `format_paragraph`, `find_replace_text`,
`clean_imported_text`, `fix_typography_in_selection`, die Werkzeuge für
Absatz-, Zeichen- und Objektformate sowie `create_color_swatch` und
`apply_color`.

`format_text` und `format_paragraph` ändern gesetzten Text, ohne dass zuvor
ein Format definiert werden muss.

### Ausgabe — 8 Werkzeuge

`export_pdf`, `export_images`, `export_epub`, `export_idml`,
`package_document`, `update_links`, `view_document`, `zoom_to_page`. Jeder
Export prüft, ob tatsächlich eine Datei entstanden ist.

`export_idml` ist der Export, bei dem es nicht um das fertige Ergebnis geht:
IDML öffnet in InDesign CS4 und neuer und in anderen Programmen — der Weg zu
jemandem, der die .indd nicht öffnen kann.

### Alles Übrige — 3 Werkzeuge

Ein Werkzeug je Aufgabe kann InDesign nicht abdecken; das DOM hat tausende
Eigenschaften. `inspect_object`, `set_properties` und `call_method` erreichen
sie alle.

```json
{ "target": { "kind": "pageItem", "objectIndex": 2 },
  "properties": { "nonprinting": true,
                  "transparencySettings.blendingSettings.knockoutGroup": true } }
```

`inspect_object` ohne Eigenschaftsliste zählt alles Lesbare auf — so lässt
sich ohne Dokumentation herausfinden, was ein Objekt bietet. Werte sind
Zahlen, Zeichenketten, Wahrheitswerte und Listen, dazu
`{ enum: "Justification.CENTER_ALIGN" }`, `{ swatch: "Black" }` und
`{ measure: 20, unit: "mm" }`. Jede Zuweisung ist einzeln abgesichert, eine
Eigenschaft, die diese InDesign-Version nicht kennt, reißt die anderen also
nicht mit.

**Das ist nicht `execute_indesign_code` auf Umwegen.** Diese Werkzeuge
übergeben Daten, nie Anweisungen: Eigenschaftspfade werden Segment für
Segment gegen `^[A-Za-z][A-Za-z0-9_]*$` geprüft, in einen Namen passt also
kein Aufruf, kein Operator, keine Klammer; Enum-Verweise müssen exakt
`Name.MITGLIED` lauten; Werte laufen durch dasselbe Escaping wie überall;
Methoden stammen aus einer festen Liste ohne `doScript`, `quit` und `eval`.
31 Tests prüfen genau diese Grenze.

---

## Beim Arbeiten beachten

Drei Dinge, die sonst einen Nachmittag kosten.

### Indizes verschieben sich, und sie laufen von vorn nach hinten

`page.allPageItems` und `page.textFrames` sind **von vorn nach hinten**
sortiert: Index 0 ist das zuletzt erstellte Objekt, nicht das erste.
Verifiziert gegen InDesign 21.5. Zusätzlich verschieben sich Indizes, sobald
Objekte hinzukommen, gelöscht, gruppiert oder umsortiert werden — danach
`inspect_page` erneut lesen, statt einen Index wiederzuverwenden.

Beim Verketten besser `readingOrder: true` als eine Indexliste. Wegen der
umgekehrten Reihenfolge läuft der Text sonst *rückwärts die Seite hinauf*.

### Punkt und Millimeter

Geometrie läuft in Millimetern, `fontSize` in Punkt — so rechnet InDesign bei
Schrift. Ein Millimeterwert erzeugt Text in etwa einem Drittel der gewollten
Größe, und nichts weist ihn zurück: 10 pt ist eine gültige Größe. Die
Werkzeugbeschreibungen sagen es, und ein Grad unter 4 pt kommt mit einem
Hinweis zurück. 1 mm sind rund 2,83 pt.

### Undo ist ein Schritt je Aufruf

Jeder Werkzeugaufruf wird als ein einziger, nach dem Werkzeug benannter
Undo-Schritt aufgezeichnet. Ein Undo nimmt damit den gesamten Aufruf zurück,
gleich wie viele Objekte er angefasst hat, und im Protokoll steht
`create_rectangle` statt der InDesign-eigenen Bezeichnung für die letzte
interne Operation.

Das Werkzeug `undo` geht durch die gesamte Dokumenthistorie zurück, auch durch
das, was von Hand in der Oberfläche gemacht wurde. Es ist kein eigener Stapel.

### Wenn ein Werkzeug ohne erkennbaren Grund scheitert

InDesign ignoriert eine Eigenschaft nicht, die es nicht kennt — es wirft, und
der gesamte Aufruf bricht ab. Ein Werkzeug, das einen Namen zu viel setzt,
scheitert vollständig; das sieht aus, als täte es nichts.

```bash
npm run verify-api
```

prüft jede DOM-Eigenschaft und jedes Enum-Mitglied, das dieser Server
schreibt, gegen die laufende Anwendung und endet mit Fehlercode, wenn etwas
fehlt. Nach einem InDesign-Update laufen lassen, und als Erstes, wenn sich
etwas unerklärlich verhält.

Zwei weitere Ursachen, die man kennen sollte. **Ein modaler Dialog** in
InDesign blockiert jeden Aufruf, bis er geschlossen ist, und die Meldung kommt
in der Oberflächensprache — der Treiber sagt das jetzt ausdrücklich. Und
InDesigns **typografische Anführungszeichen** ersetzen gerade Anführungszeichen
in gesetztem Text, was zählt, wenn exakte Zeichen gebraucht werden.

---

## Unterschiede zum Ausgangsprojekt

| | Ausgangsprojekt | hier |
|---|---|---|
| Plattform | nur macOS, über `osascript` | Windows über PowerShell + COM; macOS über `osascript` |
| Temp-Dateien | feste Namen im Repo-Verzeichnis | prozess-eigener Ordner unter `os.tmpdir()`, Modus 0700, Aufräumen bei Exit |
| Argumente | roh in Quelltext eingesetzt | typisiert und geprüft an 366 Einsetzstellen |
| Rückmeldung | meldet, was getan wurde | meldet, wie das Dokument aussieht |
| Tests | keine | 333 |

Die Argumentprüfung liegt in [lib/jsx-safe.js](lib/jsx-safe.js): `str`, `num`,
`index`, `measure`, `bool`, `enumOf`, `jsxPath`, `json`, `numList`. Werte, die
sich nicht abbilden lassen, werden abgewiesen statt durchgereicht.

Mehrere API-Namen hatten sich zwischen InDesign-Versionen verschoben und
wurden gegen 21.5 korrigiert — `bleedMarks`, `includeSlugWithPDF`,
`exportResolution`, `useDocumentBleeds`,
`findChangeTextOptions.caseSensitive`, `topLeftCornerRadius`, die
`_JUSTIFIED`-Ausrichtungswerte — und `app.epubExportPreferences` existiert
gar nicht mehr. `verify-api` gibt es, damit das nicht noch einmal Werkzeug für
Werkzeug entdeckt werden muss.

---

## Tests

```bash
npm test              # 333 Fälle, ohne InDesign
npm run lint          # Syntax über alle Module
npm run verify-api    # DOM-Namen gegen die laufende Anwendung
```

Die Suite ersetzt den Plattformtreiber, läuft also in der CI unter Linux und
Windows ohne InDesign. Sie prüft, dass jedes Werkzeug parsebaren
ExtendScript-Quelltext erzeugt — `node --check index.js` prüft den Server,
nie das erzeugte Skript — und dass Ausbruchs-Payloads abgewiesen oder auf
maskierte Literale reduziert werden. Enthalten ist eine Gegenprobe gegen
bewusst unzureichendes Escaping, damit ein grüner Lauf ein Beleg ist und
nicht bloß die Abwesenheit eines Befunds.

### Gegen ein laufendes InDesign

```bash
npm run smoke          # nur lesend
npm run e2e            # Dokument -> Text -> PDF -> prüfen -> schließen
npm run e2e-layout     # Inspektion und Objektbearbeitung
npm run e2e-arrange    # Ausrichten, Verketten, Musterseiten
npm run e2e-style      # Transformationen und Gestaltung
npm run e2e-effect     # Effekte, Verläufe, Tabellen, Absätze
npm run e2e-export     # Exporte und Preflight
npm run e2e-generic    # generischer Zugriff samt seiner Grenze
npm run e2e-shape      # Formen, Abschnitte, IDML und die Undo-Gruppierung
```

Jeder markiert das Dokument, das er anlegt, und schließt nur dieses; die
Dokumentenzahl wird vorher und nachher verglichen — ein parallel geöffnetes
Dokument kann nicht getroffen werden. Werte werden aus dem Dokument
zurückgelesen, statt der Rückmeldung zu vertrauen.

---

## Bekannte Grenzen

- Windows ist auf Windows 11 mit InDesign 21.5 verifiziert. Andere Versionen
  sollten über die generische ProgID funktionieren, sind aber ungeprüft.
- Die macOS-Unterstützung folgt dem Ausgangsprojekt: InDesign wird über die
  Bundle-ID angesprochen, die Version spielt keine Rolle. Von den
  Ende-zu-Ende-Tests hier ist sie nicht abgedeckt.
- Die Werkzeuge arbeiten auf dem aktiven Dokument; eine Dokumentauswahl gibt
  es nicht.
- Nicht als eigene Werkzeuge, über `set_properties` aber erreichbar:
  interaktive Funktionen (Hyperlinks, Schaltflächen), Artikel, Hilfslinien und
  der Ink Manager — alles, was Eigenschaft eines bereits vorhandenen Objekts
  ist.
- Gar nicht erreichbar: Inhaltsverzeichnis, Index, Querverweise, Buch (.indb),
  Tabellen- und Zellenformate. Jedes davon braucht einen Methodenaufruf auf
  einer Sammlung, und Erzeugen steht bewusst nicht in der Erlaubnisliste der
  generischen Schicht. Dafür braucht es eigene Werkzeuge.
- Das Ausgangsprojekt kennt diese Änderungen nicht. Nach jedem Merge von dort
  erneut prüfen.

## Lizenz

MIT. Ursprüngliches Werk © lucdesign, Änderungen © studio-prisma. Siehe
[LICENSE](LICENSE).
