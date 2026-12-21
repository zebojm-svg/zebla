# Zebla — Stadtplan

Lebende Notiz für Mensch und Cursor. Kurz, damit man beim nächsten Mal nicht den Park mit der Stadt verwechselt. Jean-Marie redet normal; Cursor hält das hier aktuell.

## Betroffene App

Nur **Zebla** (`zebojm-svg/zebla`, live [zebla.zebotools.ch](https://zebla.zebotools.ch)). Hub, PortFolio, Examinator, Zentrale bleiben unberührt.

**Mensch:** Jean-Marie, kein Programmierer. UI auf Deutsch, einfach.

Nur **eigene Figuren**, keine Petit-Nicolas-Kopien in der App. Petit Nicolas darf als **Unterrichts-Video** (YouTube) vorkommen — das ist Examinator/Unterricht, nicht der Film-Generator.

## Richtung ab Dez 2026: Bühne + Verschönern

Seit Oktober erfindet die Bild-KI Figuren, Räume und Dinge über viele Bilder nicht zuverlässig. **Test Dez 2026:** Bühne aus Bausteinen, dann verschönert die KI dieses eine Bild. Aufbau, Personen, Mimik bleiben.

**Grundsatz.** Nicht jedes Detail per Regel korrigieren. Die KI darf Fehler machen. Der Mensch sieht sie und sagt in einem Satz, was nicht stimmt. «Nochmals» nimmt diesen Satz mit. Neue Regeln nur, wenn ein Fehler in fast jeder Geschichte vorkommt.

**Fünf Schritte.** Reiter Geschichte → Bilder → Mimik → Übersetzung → Audio. Wegweiser oben auf jedem Schritt (fertig / offen / läuft / veraltet / Fehler), ein hervorgehobener «Nächster Schritt» mit Kosten, (i) an den KI-Knöpfen. Eine Preistabelle in `shared/price-table.ts`. «Veraltet» nur mit Text-Stempel am Bild (`storyStamp`), nicht per Caption; ohne Stempel gilt nichts als veraltet. Stimmen: nur Stimm-Stempel und fehlende Chor-Fassungen. «Diese Geschichte» aufgeteilt: Wer spielt mit + Räume + Licht auf Bilder, Stimmen auf Audio. Gedankenblase (#282) unberührt. Mehrere Zielsprachen = Auftrag 2, nicht hier.

**Figurenkarte.** Eine Vorlage pro Figur (grosses Gesicht + stehend), in der Bibliothek, Schlüssel = Name. Neue Geschichte nimmt die vorhandene Karte («Ramo aus deiner Bibliothek», abwählbar). Kleidung pro Geschichte nur Text im Bildauftrag. Alte Bögen: die neueste sheetUrl wird die erste Karte, ohne neu zu malen. Posen nicht mehr malen, ausschneiden oder als Katalog-Einträge. Eigenes Grundbild hochladen neben «Grundbild malen», dann Personensuche. Katalog: eine Kachel pro Figur mit «in N Geschichten», dann Orte, dann Requisiten. Posen im Archiv, Schalter «Archiv zeigen». Nichts löschen. Kosten: Karte 15 Rp. einmal, Upload 0, Personensuche 1 Rp. Alte Geschichten ohne Karte: weiter der Bogen (Tee im Park, Jugendliche bleiben abspielbar).

**Bilder-Seite.** Live, Bedienung neu geordnet. Oben der Wegweiser (Regie-Bericht und «Alles vorbereiten» gehören dazu). Pro Szene eine Statuszeile und ein nächster Knopf. Darunter das Grundbild und eine kleine Reihe, dasselbe Bild wie beim Abspielen: Nah und Halbnah als Ausschnitt, Über die Schulter als gemaltes Schulter-Bild. Einstellung als Text, Klick öffnet das Bild. Figuren und Orte als Reihen. Drehbuch-Kästchen (geplante Ausschnitte) sichtbar vor dem Malen. Stil, Bühnen und der alte Weg unter «Mehr einstellen». Stimmen nicht mehr hier. Gelbe Hinweise nur, wenn man etwas tun muss. Ist der Titel noch «Ohne Titel», zeigt das Feld die erste Zeile der Geschichte.

**Stimmen bleiben.** Live. Pro Zeile steht, mit welcher Stimme das mp3 gemacht wurde (Name und Hash). «Stimmen angleichen (N Zeilen)» spricht nur Zeilen neu, deren Stimme fehlt oder nicht zur Person passt. Dieselbe Person hat in jeder Zeile denselben Stimm-Text, ohne Stimmung dazwischen. Zwei Männer klingen verschieden (tief und hell). Unter Stimmen: Probe hören. Fehlt die Datei, bleibt es still.

**Was stimmt nicht.** Live. Neben «Nochmals» bei Grundbild, Schulter, Ort und Figurenbogen ein Feld. Der Satz ist die erste Anweisung an die Bild-KI. Über die Schulter nimmt immer das Grundbild als erste Vorlage und den Satz: dieselbe Bank, derselbe Ort, beide nebeneinander auf einer Bank, nicht gegenüber.

**Nochmals.** Live. Fehlt das Aussehen, schlägt der Knopf es zuerst vor, mit dem Satz aus dem Feld als Hinweis, und zeichnet dann den Bogen. Die Meldung steht unter dem Knopf. Zwei Klicks warten, der zweite zeigt «wartet». Das Feld ist eine Zeile und wird nach dem Gelingen leer.

**Sprachtempo.** Live. Nach jedem Gemini-Sprechen wird die Dauer geprüft. Liegt die Zeile unter 0,6 mal dem Median dieser Sprache oder unter 5 Zeichen pro Sekunde, spricht sie sofort noch einmal. Bleibt sie langsam, heisst es «Zeile N klingt zu lang». «Stimmen angleichen» zählt diese Zeilen mit. Die erste Zeile der Park-Geschichte wird dabei neu gesprochen.

**Kleine Vorschaubilder.** Live. Beim Speichern jedes Bildes liegt daneben eine WebP-Vorschau, etwa 320 px, etwa 20 KB. Bilder-Seite, Kacheln, Figuren, Orte und Übersicht nehmen die Vorschau. Unter Pro holt der Master die Vorschauen der alten Bilder einmal nach. Kleine Bilder laden träge, ausser dem ersten grossen. Zugeklapptes «Mehr einstellen» steht erst beim Aufklappen auf der Seite.

**Abspiel-Fassung.** Live. Beim Speichern liegt neben dem grossen PNG eine WebP-Fassung, 1920 px breit, etwa 150 bis 300 KB. Abspielen und MP4 nehmen nur diese Fassung. Das PNG bleibt zum Herunterladen. Alte Bilder werden nachgeholt, die Park-Geschichte zuerst, und noch einmal beim Öffnen von Abspielen. Vor einer Szene werden alle ihre Fassungen geladen und entpackt. Sie liegen übereinander und wechseln nur die Sichtbarkeit, auch Mund und Blinzeln.

**Öffentlich.** Live. Nur Filme mit filmPublish live. Ein Teilen-Link bleibt privat und erscheint dort nicht.

**Abspielen aufräumen.** Live. Das Geräusch wählt man auf der Bilder-Seite, unter jedem Bild. Lebendig ist beim Abspielen an. Der Knopf «Lautschrift pro Wort nachholen» ist weg. Die Lautschrift entsteht mit der Zielsprache, bei alten Geschichten einmal still beim Öffnen durch den Besitzer. Ein fehlendes Wort bleibt leer. Neue Geschichten bekommen einen Titel mit 2 bis 5 Wörtern. Alte Titel, die der abgeschnittene Auftrag sind, holt das Öffnen einmal nach. Der Besitzer kann den Titel ändern.

**Mimik aus dem Ausschnitt.** Live. Die Mimik wird nicht mehr frei gemalt. Aus dem Grundbild kommt der Ausschnitt der Person, vom Kopf bis zur Hüfte, sitzend, mit einem Stück Bank und der Schulter des Nachbarn am Rand. Der Ausschnitt ist 16:9, lieber mit mehr Umgebung als schmal und hoch. Der Auftrag sagt 16:9 und: ein Bild, eine Szene, die Person nur einmal. Der Ausschnitt wird hochgerechnet. Die Bild-KI ändert nur den Ausdruck. Beim Sprechen ist der Mund offen und eine kleine Hand auf Brusthöhe, nie am Gesicht oder Ohr. Der Figurenbogen ist nur das Gesicht. Danach prüft eine Text-KI mit Ausschnitt und Ergebnis: sitzt die Person noch, ist die Bank da, ist die Hand nicht am Gesicht, kommt jemand doppelt vor, ist es ein Bild aus mehreren Feldern? Sonst einmal neu, sonst der Ausschnitt ohne Mimik. Mund zu, Augen zu, Blick und Geste gehen von diesem Mimik-Bild aus. Im Abspielen wechselt das Bild während der Zeile mit den Wortzeiten: Mund auf beim Wort, Mund zu dazwischen. Das erste Blinzeln kommt in der ersten Sekunde, danach alle 3 bis 6 Sekunden. Die Stimme bleibt direkt.

**Beide halbnah.** Live. In einem Gespräch kommen nach höchstens zwei Nahaufnahmen wieder beide Personen ins Bild, halbnah, auch auf der Bank. Beim Öffnen durch den Besitzer gilt das auch für eine bestehende Szene, einmal. Ein Bild, das er von Hand gewählt oder gezogen hat, bleibt. Lebendig gilt dort auch: Atmen, und der Mund nur bei der Person, die gerade spricht. Der Mund geht aus den gespeicherten Wortzeiten auf und zu, sonst aus derselben Silben-Schätzung wie das Mitleuchten. Die Stimme spielt direkt, sie läuft nicht durch die Ton-Messung. «Lebendig machen» malt diesen Mund mit, zuerst nur in der Park-Geschichte. Im MP4 gilt derselbe Mund.

**Vorspann und Abspann.** Live. Wie Bookbox, etwa 5 Sekunden: Logo, Filmtitel mit Ziel- und Ursprungssprache, der Satz in der Sprache der Seite und darunter auf Englisch. Leise fröhliche Musik aus der Bibliothek. Abspann kurz: «Mehr auf zebotools.ch». Auch im MP4. Pro Film abschaltbar, der Schalter heisst «Vorspann».

**Stimmen und Gleichlauf.** Live. Die Zielsprache spricht Gemini Pro, mit einer kurzen Regie pro Zeile (Gefühl aus dem Satz) und natürlichem Tempo. Ist der Schlüssel für ElevenLabs da und die Geschichte nicht auf Google gestellt, spricht die Zielsprache damit: muttersprachliche Stimmen aus der Bibliothek, zwei Frauen und zwei Männer je Sprache, mit Sprach-Code. Persisch und Dari nur mit dem neuen Modell. Fällt das aus, spricht Google, nie das ältere Modell. Pro Zeile stehen Modell und Stimme. Sonst schätzt das Mitleuchten nach Silben, mit Pause bei Satzzeichen, und lässt die Stille am Anfang und Ende der Aufnahme weg.

**Persisch und Dari.** Live. Zielsprache «Persisch (Iran)» und «Dari (Afghanistan)». Dari-Text mit afghanischem Wortschatz, Lautschrift nach Kabul. Es gibt keine geprüfte Dari-Stimme, also spricht eine persische Stimme aus Iran. Pro Geschichte «Google» oder «ElevenLabs». «Eine Zeile mit beiden hören» speichert die Geschichte nicht.

**Audio nicht endlos.** Live. «Audio neu erstellen», «Stimmen angleichen» und «Stimme neu» sprechen jede Zeile in einem Lauf nur einmal. Der Server merkt sich den Lauf. Höchstens so viele Aufrufe wie Zeilen geteilt durch 3, plus zwei. Danach Abbruch: «Abgebrochen. Zu viele Versuche.»

**Dialog natürlicher.** Live. Neue Geschichten schreibt das stärkere Textmodell, danach ein zweiter Durchgang: kurze Antworten, Füllwörter, Umgangssprache, keine Lehrbuchsätze, keine Wiederholung. Der Knopf «Dialog natürlicher machen» macht das auch bei einer bestehenden Geschichte und spricht die geänderten Zeilen neu, inklusive Zielsprache.

**Lebendig 2.** Live. Nur die Park-Geschichte. Für jede Mimik-Nahaufnahme höchstens drei zusätzliche Fassungen derselben Vorlage: Augen zu, Blick leicht zur Seite oder nach oben, und bei «spricht» eine kleine Hand. Nach dem Malen vergleicht eine Text-KI beide Bilder. Weicht ausser Augen oder Hand etwas ab, einmal neu malen, sonst die Fassung weglassen. Abspielen: Blinzeln alle 3 bis 6 Sekunden für etwa 150 ms, Blick ab und zu 1 bis 2 Sekunden, Geste einmal pro längerer Zeile. Übergang 80 ms. Knopf «Lebendig machen» nennt die Zahl der KI-Bilder. Kein Video.

**Bildbereich.** Live. Die Abspielen-Seite ist so hoch wie das Fenster, auch ohne die übrige App-Leiste. Der Bildbereich ist der Rest unter der Zeile und über dem Text, mindestens 40 Prozent der Fensterhöhe. Das Bild bleibt darin sichtbar und mittig.

**Ausschnitt füllt.** Live. Ein breiter Ausschnitt im hohen Fenster zeigt etwas mehr vom Grundbild oben und unten, damit kein schwarzer Rand bleibt. Ist das Grundbild schon ganz zu sehen, sitzt es in der Mitte.

**Ein Knopf für die Ursprungssprache.** Live. Fehlt die Ursprungssprache oder Birkenbihl, gibt es einen Knopf, und der gelbe Hinweis nennt genau diesen. Das Kostenfenster und die Meldung bei leerem Guthaben folgen der Oberflächen-Sprache.

**Rest der Oberfläche.** Live. Leiste, Übersicht, Kasten «Diese Geschichte», Geschlecht, Erzähler, und die Knöpfe auf der Bilder-Seite folgen der Oberflächen-Sprache. Der gespeicherte Name «Erzähler» bleibt, damit die Geschichte ihn noch erkennt. Auf Text, Bilder, Abspielen und Übersicht steht keine feste deutsche Beschriftung mehr im Seitenbau.

**Sprache der Seite.** Live. Übersicht, Ordner, Text, Bilder, Szenenplan, Abspielen und die Meldungen folgen der Oberflächen-Sprache. Dazu Deutsch, Englisch, Französisch, Persisch, Türkisch, Arabisch, Ukrainisch, Tigrinisch, Somali und Spanisch. Persisch und Arabisch von rechts nach links. Oben auf der Text-Seite steht die Ursprungssprache neben der Zielsprache. Eine neue Geschichte nimmt als Ursprungssprache die Sprache der Oberfläche.

**Ursprungssprache nachholen.** Live. Fehlt der Satz in der Ursprungssprache, weil die Zeile schon in der Zielsprache steht, gibt es den Knopf «Ursprungssprache nachholen (N Zeilen)». Ein Text-Aufruf, nur diese Zeilen. Ist das Guthaben alle, die bekannte Meldung. Birkenbihl und die Untertitel nehmen die Ursprungssprache der Geschichte.

**Geräusch-Schild.** Live. Im Abspielen liegt es in der rechten Leiste, nicht über dem Bild. Zuschauer sehen es nur in der Pause. Der Ersteller sieht es immer. Die Namen der Geräusche folgen der Oberflächen-Sprache. Gespeichert bleibt der deutsche Satz, damit die Erkennung gleich bleibt.

**Geräusche und Musik.** Live. Musik und Geräusche kommen aus einer Bibliothek, keine Synthese im Browser. Zwölf Stimmungen (Lyria, nur Instrumente), alle Geräusche und sechs Orts-Teppiche (Park mit Vögeln, Küche, Stadt, Wohnung, Schulhof, See) einmal mit ElevenLabs. In Storage, für alle Filme. Der Plan wählt pro Szene eine Stimmung. Abspielen: Schleife, weicher Übergang, leise, beim Sprechen deutlich leiser. Ein Film kostet dafür nichts. Fehlt der Geräusch-Schlüssel, bleibt es still, und unter Pro steht das. Der Master erzeugt die Bibliothek dort und kann ein Stück neu erzeugen. Schild, Namen und Schalter Musik bleiben.

**Regeln.** Der Browser darf Benutzer und Dialoge in Firestore nur lesen. Rolle, Admin, Pro und «öffentlich» setzt nur der Server. Ein Speichern übernimmt filmPublish, projectPublish, forks und userId nicht aus der Anfrage.

**Filme und Projekte.** Live. Oben «Filme» mit grossen Vorschaubildern, darunter «Meine Projekte» in Ordnern. Admin ist die Rolle master oder das Feld admin auf dem Benutzer, keine E-Mail. «Film veröffentlichen» ist nur Abspielen, «Projekt veröffentlichen» zeigt Dialog, Regie, Bilder und Szenenplan. Schilder «Film öffentlich» und «Projekt offen». Wer ein offenes Projekt ändert, bekommt eine Kopie bei sich, Bilder nur verlinkt, «nach Vorlage von …». Normale Benutzer stellen einen Antrag. Der Admin sieht «Wartet auf Freigabe» und kann ansehen, freigeben oder ablehnen. Projekte des Admins sind sofort öffentlich. Fremdes Privates bleibt unsichtbar. Ein offenes Projekt ist lesbar, nicht schreibbar. Die Kopie gehört dem, der sie anlegt.

**Abspielen, eine Zeile.** Live. Im Abspielen eine schmale Zeile: Zurück, Titel, Bildnummer, Zahnrad für die Einstellungen. Reiter und Zoom-Hinweis sind weg. Die Kamera fährt nur von der Totale in einen Ausschnitt. Zwischen zwei Ausschnitten eine kurze Überblendung, derselbe Ausschnitt bleibt stehen. Spricht jemand, der nicht im Bild ist, Totale oder Nah auf den Zuhörer, nie Nah auf ein Ding. Bei Französisch, Spanisch, Englisch und Italienisch steht oben das Wort der Zielsprache, darunter Deutsch, ohne Lautschrift und ohne den Knopf dafür.

**Wörter mitleuchten.** Live. Die Leuchte nimmt die Wörter der Zeile, die man sieht, und die Zeit des Tons, der gerade läuft. Sie bleibt nicht auf dem ersten Wort. Das Bild wechselt erst, wenn dieser Ton zu Ende ist. Bild und Zeile sind die, die gerade spricht.

**Google-Guthaben.** Live. Drei Meldungen: Guthaben leer (402), Monatslimit (429 spending cap), kurz überlastet (429 rate limit) — je mit dem nächsten Schritt. Ohne «noch einmal».

**Bilder breiter.** Live. Die Bilder-Seite nutzt auf einem breiten Fenster bis etwa 1100 px. Das Grundbild ist grösser. Die Miniaturen stehen in zwei Reihen, nicht in einer seitwärts scrollenden Reihe.

**Bild im Abspielen.** Live. Das Bild steht oben und bleibt sichtbar, mindestens etwa die halbe Fensterhöhe, das ganze Bild im Rahmen. Der Text darunter in voller Höhe, keine leere Fläche darunter. Die Leiste rechts geht über Bild und Text. Die Lautschrift läuft von links nach rechts. «Lautschrift pro Wort nachholen» zeigt danach den Satz oder den Fehler und verschwindet, wenn die Lautschrift gespeichert ist.

**Abspielen lesbar.** Live. Der ganze Text steht unter dem Bild, das Bild schrumpft dafür. Die Knöpfe sind eine schmale Leiste rechts. Oben in der Wortspalte steht die Lautschrift, nie Dari. Fehlt sie pro Wort, verteilt Abspielen eine vorhandene Lautschrift-Zeile (gleiche Wortzahl). Sonst der Knopf «Lautschrift pro Wort nachholen», ein Text-Aufruf für die ganze Geschichte, gespeichert.

**Handlung im Abspielen.** Live. Eine Zeile mit dem Sprecher «Handlung» zeigt keinen grossen Text. Stattdessen das passende Geräusch (Wasser, Pfeifen, Plätschern, Klopfen), und das Bild bleibt so lange stehen, mindestens 3 Sekunden. Der Satz nur klein und kursiv, über den Schalter «Deutsch». Gibt es kein passendes Geräusch, bleibt das Bild 3 Sekunden mit leiser Raum-Atmo.

**Mimik findet selbst.** Live. «Mimik malen» sucht die Personen im Grundbild selbst, auch wenn es mehr als zwei sind. Fehlt eine, wird ihr Name genannt, die anderen werden trotzdem gemalt. Erzähler- und Handlungszeilen mit einem Ding oder Tier behalten diesen Ausschnitt. Mimik nur auf Dialogzeilen. Schon ersetzte Ausschnitte (Katze, Apfelkuchen) kommen beim nächsten Öffnen zurück.

**Mimik nur wer da ist.** Live.  Mimik nur für Personen, die der Szenenplan auf diesem Bild hat. Wer telefoniert oder noch nicht da ist, bekommt hier keine Mimik. Spricht so jemand, zeigt das Bild den Zuhörer, der da ist. Beim Laden werden schon gelegte Mimik-Einstellungen von Abwesenden auf diesen Zuhörer gestellt. Eine von Hand gesetzte Einstellung bleibt. Eine Mimik ist die Bearbeitung des Ausschnitts aus dem Grundbild, Kopf bis Hüfte, die Person bleibt sitzen. Tee-Geräusch nur, wenn Handlung oder Erzähler wirklich Tee eingiessen. Am See bleibt Wasser oder Enten.

**Mimik für jede Szene.** Live. «Mimik malen» in jeder Szene mit mindestens einer sprechenden Person. Kosten: diese Personen mal 3. Kinder ja, Tiere nein. Schulter bleibt zusätzlich, wenn sich Personen gegenüber sind. Nach dem Malen legt der Plan die Mimik auf die Dialogbilder. Eine von Hand gesetzte Einstellung bleibt. Knopf «Mimik auf alle Dialogbilder dieser Szene legen». «Lebendig machen» siehe Lebendig 2, zuerst nur die Park-Geschichte. Tiere ohne Mund-Animation. Das Gesicht kommt vom Figurenbogen: Alter und Bart bleiben. Mimik und ihre Lebendig-Fassungen malt das günstige Modell (Nano Banana 2 Lite, 1K, etwa ein Viertel des Preises). Ältere 4K-Mimik bekommt Lebendig weiter in 4K. Der Mund im weiten Bild bleibt 4K beim guten Modell, weil Abspielen daraus ausschneidet.

**Mimik auf der Bank.** Live. Zwei Leute nebeneinander auf einer Bank bekommen keine Schulter-Bilder. Pro Person drei Nahaufnahmen: spricht (Mund offen, Hand-Geste), hört zu (Lächeln, Nicken), denkt nach (Blick leicht nach oben). Knopf «Mimik malen (6 KI-Bilder)» in der Szenen-Karte. Der Ausschnitt aus dem Grundbild ist das Bild, das bearbeitet wird. Der Figurenbogen ist nur das Gesicht. Die Hand beim Sprechen bleibt auf Brusthöhe. Der Szenenplan nimmt für den Sprecher «spricht» oder bei einer Frage «denkt nach», sonst den Zuhörer in «hört zu». Nie zweimal hintereinander dasselbe Bild. Schulter-Bilder nur, wenn Personen sich gegenüber sind.

**Abspielen unten.** Live. Bild oben, so gross wie möglich. Text darunter, nicht daneben. Knöpfe als schmale Leiste rechts. Pro Wort die Lautschrift oben und das deutsche Birkenbihl direkt darunter, gleiche Spaltenbreite, aus der Wortliste dieses Wortes. Umbruch statt Seitwärts-Scrollen. Zielsprache und der ganze deutsche Satz nur klein und zuschaltbar. «Wörter mitleuchten»: das gesprochene Wort leuchtet gelb in Lautschrift und Birkenbihl. Die Zeiten teilen die mp3-Dauer nach Silben der Lautschrift, ohne neuen KI-Aufruf. Lesbar auf schmalem Fenster und im Vollbild.

**Mehr Vorlagen.** Live. «Nochmals» bricht nicht ab, wenn Ort, Personen, ein Tier und der Stil zusammenkommen. Gemini bekommt bis zu sechs Bilder. Wird es mehr, fällt zuerst der Stil weg. Danach geht ein Tier als kleineres Bild mit, nicht als weiterer grosser Bogen.

**Figuren mit Bogen auf der Bühne.** Live. Jede Figur mit Bogen, die in den Zeilen der Szene vorkommt, bekommt eine Puppe. Tiere klein, am Boden. Der Bogen geht als Vorlage mit, auch wenn schon zwei Personen da sind. Danach gibt es «Nah: Name». «Nochmals», Übernehmen und Verwerfen stehen unter dem grossen Grundbild. «Blickwinkel über die Schulter malen» ist ein kleiner Knopf in der Szenen-Karte. Eine Katze zählt nicht als dritte Person für den Schulter-Blick.

**Bühne = wer, wo, wie gross. Text = was die Figur tut.**

**Ziel:** An einem Abend eine fertige Bildergeschichte zu einer Dis-donc-Lektion (2 Orte, 3–4 Figuren, ca. 15 Bilder) und der Klasse vorspielen.

**Bühne (Hauptweg, ohne KI pro Bild).** Jedes Bild = Raum-Hintergrund + Figuren (Pose, Gesicht, Grösse, spiegeln, verschieben) + Dinge. Lage pro Bild gespeichert. Vorhanden nutzen: CompositeCanvas, Freisteller, ziehen/zoomen, Schatten, Blinzeln, Welt-Regal. Auto-Vorschlag pro Zeile (Ort, Sprechende, Pose) mit einfachen Regeln, keine KI-Prüfung. Jean-Marie korrigiert von Hand.

**Möbel in zwei Ebenen.** Auf dem Bild eine Kante, ziehbar. Darüber liegt der Raum hinter der Figur, darunter (Tischkante, Sitz, Beine) davor. Ohne Kante bleibt alles wie bisher.

**Reihenfolge (je ein PR, nach OK):** 1 Bühne ist das Bild — live. 2 «Bild verschönern» — live. 3 Stil und Orte — live. 4 Figurenbogen — live. Jede Figur einmal auf einem grauen Blatt. Zebla schneidet die Zellen aus und legt sie ins Regal. Stehen und Sitzen ersetzen die Figur auf der Bühne. Die Ausschnitte sind die Vorlage, nicht das fertige Bild. Der graue Grund wird nur vom Rand her entfernt, damit die Kleidung bleibt. Ein Klick zeigt Blatt und Posen gross. Dasselbe Blatt lässt sich neu schneiden, ohne neu zu zeichnen. Jedes Einzelbild ist die Figur selbst. Eine schmale graue Lücke in der Kleidung zerreisst sie nicht. Die Nachbarfigur bleibt draussen. 5 Posen aus der Geschichte — live. «Posen aus der Geschichte» liest die Zeilen dieser Figur und schlägt höchstens sechs Posen vor, Stehen und Sitzen immer dabei. Die Liste ist sichtbar und änderbar, bevor der Bogen gezeichnet wird. Eine Text-Antwort, keine Prüfung. «Pose dazu» zeichnet nur diese eine Pose, das Blatt nur als Aussehen, und legt sie ins Regal. Auf der Bühne ein Feld «Was tut die Figur?», vorbelegt aus der Pose. Beim Verschönern dürfen Arme und Haltung dieser Handlung folgen. Platz, Grösse, Blickrichtung und Mimik bleiben wie auf der Bühne. 6 Dinge — live. Auf jedem Bild ein Feld «Dinge auf diesem Bild». Steht ein Gegenstand aus der Geschichte in dieser Zeile, steht er schon drin. Jean-Marie kann die Liste ändern. Nur dieser Text geht ans Verschönern, nicht die ganze Handlung. Keine neue Zeichnung, keine Prüfung. 7 Vorschlag pro Zeile — live. «Vorschlag für alle Zeilen» stellt auf jedes Bild den Ort, wer in der Zeile vorkommt, und Stehen oder Sitzen. Ohne KI. Bilder, die schon gezogen wurden, bleiben. Am einzelnen Bild holt «Vorschlag» das nochmals. «weg» nimmt eine Person von diesem Bild. 8 Möbel in zwei Ebenen — live. Auf dem Bild eine Kante, ziehbar. Darüber liegt der Raum hinter der Figur, darunter (Tischkante, Sitz, Beine) davor. 9 Stammbilder automatisch — live. Das erste übernommene schöne Bild eines Orts. «Als Stammbild nehmen» ersetzt es. «Stammbild entfernen» nimmt es weg. Die nächsten Bilder nehmen Möbel und Farben davon. Personen darauf werden nicht kopiert. Der Ausschnitt einer Figur daraus und die Einzelbilder auf dem Figurenbogen warten auf den Test.

**Figurenbogen, anders als 27. Nov.** Damals war der Ausschnitt das fertige Bild und wurde schlecht wiedererkannt. Diesmal ist der Ausschnitt nur die Vorlage auf der Bühne; das schöne Bild malt Gemini danach neu.

**Knopf «Bild verschönern»** (Gemini `gemini-3.1-flash-image`, Fallback 2.5). Grundauftrag: dasselbe Zimmer, dieselben Möbel, dieselben Leute, nichts dazu, nichts weg. Platz, Grösse, Blickrichtung und Mimik bleiben wie auf der Bühne. Arme, Hände und Haltung dürfen der Handlung folgen («Was tut die Figur?»). Kein Text, keine Sprechblasen, keine Schrift oder Logos auf Kleidern. Dazu Stilsatz, Raumbeschreibung, was Dinge sind («printed paper brochure, not a laptop»).

**Nur Personen, die auf dieser Bühne stehen.** Andere Figuren der Geschichte nicht erwähnen — sonst malt die KI sie dazu (Test: Eltern, obwohl nur zwei Jungen auf dem Sofa sassen).

**Vorlagen, höchstens 4, Reihenfolge Raum, Figuren, Stil, Bühne zuletzt.** Jede mit Zweck-Satz:

- derselbe Raum: «Use exactly this room.»
- ausgeschnittene Figuren: «ONLY the look of these people (faces, hair, skin, clothes). Ignore their background completely.»
- Stil oder anderer Raum: «Style reference ONLY: match exactly this drawing technique (outlines, washes, colours, level of detail). Do NOT copy its person, its place or its scene.»

Nie ein ganzes Bild aus einem anderen Raum ohne den Stil-Satz (Test: Sofa und Wohnzimmer-Jungen in der Küche, Mama fehlte). Die Bühne zuletzt: «Stage mock-up to redraw (composition is fixed):».

Kein automatisches Neumalen, keine KI-Prüfung. **Übernehmen** / **Nochmals** / **Bühne behalten**. Ziehen springt nicht zurück, solange die Hand oder das Speichern noch läuft. Verschönern schreibt danach nur den Vorschlag dieses einen Bildes. Ändert sich die Bühne nach Übernehmen, steht darunter «Bühne geändert – nochmals verschönern?». Das schöne Bild bleibt, bis man neu verschönert.

Das erste übernommene schöne Bild eines Raums ist das Stammbild. «Als Stammbild nehmen» am übernommenen Bild ersetzt es. «Stammbild entfernen» unter Stil und Orte nimmt es weg. Die nächsten Bilder dieses Orts nehmen Möbel und Farben davon. Personen auf dem Stammbild werden nicht mitkopiert. Der leere Raum bleibt der Hintergrund der Bühne. Ein Ausschnitt der Figur aus diesem Bild wartet, bis Jean-Marie nach dem Test sagt, ob er nötig ist. Die Einzelbilder auf dem Figurenbogen bleiben liegen.

**Orte aus der Geschichte.** Jeder Abschnitt ist ein Ort. Der Name kommt aus dem Titel oder dem Erzählersatz. «Orte neu aus der Geschichte vorschlagen» liest die Geschichte einmal. Nichts wechselt, bis Jean-Marie übernimmt. Er kann umbenennen, zusammenlegen und Orte dazufügen. Auf jedem Bild die Auswahl «Ort»; der Hintergrund wechselt mit. Der leere Ort gilt drinnen und draussen, ohne Personen. Küche, Wohnzimmer, Tür, Salam und Kissen gelten nur noch im alten Weg unter «Experimentell». Live.

**Park-Test, Bild 1.** Die alten Platzhalter-Sätze (Küche, Wohnzimmer, Tür, Draussen, «ein Raum, derselbe Ort…») sind kein Ortsname. Sie erscheinen nicht in der Auswahl und gehen nicht an die Bild-KI. «Orte neu aus der Geschichte vorschlagen» ersetzt sie durch den Ort des Abschnitts. Ein Figurenbogen mit allen Posen nebeneinander ist nie eine Figur. Scheitert das Ausschneiden, bleibt die bisherige Figur und es kommt eine Meldung. Dinge kommen nur aus dieser Zeile, sonst bleibt das Feld leer. Rechtsklick auf der Bühne: «Vorschlag» und «Figur sitzt dahinter».

**Park-Test, nach dem ersten Schnitt.** Live. Der graue Grund ist keine Figur, auch wenn der Rand weiss ist. Ein Ausschnitt mit mehreren Posen oder fast so gross wie der Bogen kommt nicht ins Regal und nicht auf die Bühne. Eine sitzende Figur ist breiter als hoch und bleibt eine Figur. Nur ein grosses breites Blatt gilt als Bogen. Schon gesetzte ungültige Ausschnitte fallen beim Öffnen weg, mit einer Meldung. Der Ort in der Auswahl ist erst gewählt, wenn der Hintergrund dazu gewechselt hat. «sitzt» oder «sitzen» in der Handlung oder im Text setzt die Pose auf sitzt.

**Park-Test, Bogen neu schneiden.** Live. Auf den echten Bögen kam die Meldung, die Posen liessen sich nicht ausschneiden. Zählt die Einzelfigur nicht genau sechs, nimmt der Schnitt das Raster: vier mal zwei, und bei sechs Posen auch drei mal zwei. Jede Pose ein Ausschnitt. Eine Linie durch eine Figur, oder ein Ausschnitt fast so gross wie der Bogen, wird verworfen. Die bisherige Figur bleibt, wenn kein Raster passt.

**Szenenplan.** Live. Die Text-KI darf die Geschichte einmal als Ganzes lesen: pro Bild Ort, wer anwesend ist, Pose und kurze Handlung. Wer da ist, bleibt, bis der Text sagt, dass er geht, oder der Ort wechselt. Wer in einer Zeile spricht oder angesprochen wird, ist auf dem Bild, oder in der Nähe, zum Beispiel an der Tür. Wer in der Szene vorkommt, ist vom ersten Bild der Szene an da. Nicht, wenn der Text ein Ankommen nennt (kommt, kommt herein, kommt die Treppe hoch, betritt): vorher ist die Person nicht auf dem Bild, der Ausschnitt ist Nah auf die Person, die schon da ist. Ein gesprochener Satz ist nie eine Handlung. Auch wer nicht spricht, ist auf dem Bild. Der Ort gilt für den Abschnitt, bis ein Erzählersatz oder ein neuer Abschnitt einen anderen nennt. Nur Figuren der Geschichte. Keine Bild-KI, keine Prüfschleife. Die Tabelle steht in der Bilder-Übersicht und lässt sich ändern. Eine Zeile, die gerade offen ist oder noch nicht gespeichert wurde, springt nicht auf den alten Stand zurück. Gespeichert wird beim Verlassen des Feldes. «Auf alle Bühnen anwenden» fragt nach, wenn ein Bild schon verschönert oder von Hand verändert ist. Der Vorschlag pro Zeile bleibt ohne KI, mit derselben Regel. Das erste Bild einer Szene ist die Grundbild-Vorlage: stehen auf dem Plan weniger Personen als in der Szene, kommen für dieses Bild alle Personen der Szene auf die Bühne. Die Handlung aus dem Plan steht im Feld «Was tut die Figur?», auch wenn dort vorher nur «steht» lag.

**Küche der Park-Geschichte, Bilder 9–14.** In der Küche, Ramo und Schöme, beide stehen. Ramo holt am Herd Tassen und die Teedose hervor, füllt den Kessel an der Spüle, stellt ihn auf den Herd, nimmt den pfeifenden Kessel herunter, dreht sich zu Schöme und ruft ihm zu, giesst Tee auf. Schöme lehnt in der Küchentür und schaut zu, hört an der Tür zu, winkt lächelnd ab und geht Richtung Wohnzimmer. Beim Öffnen der Geschichte setzt Zebla das auf den Plan und auf die Bühnen 9–14. Schon gemalte Bilder bleiben liegen.

**Aussehen pro Figur.** Live. Im Figuren-Block ein Feld «Aussehen», gespeichert an der Geschichte. Der Text geht in den Figurenbogen und beim Verschönern in die Personenbeschreibung. Ist das Feld gefüllt, nimmt der neue Bogen kein altes Bild von der Bühne, nur die Beschreibung und den Stil. Die Puppen bekommen die Hauptfarbe der Kleidung aus diesem Text. Für die Park-Geschichte sind Ramo (olivgrün) und Schöme (hellblau) eingetragen.

**Bühne = Puppen (wer, wo, wie gross, steht/sitzt). Aussehen = Figurenbogen als Vorlage beim Verschönern. Kein Zerschneiden.** Live. Die Pose kommt aus dem Szenenplan. Der ganze Bogen geht je Person mit, bis zu sechs Bilder, die Bühne zuletzt. Wird es mehr, fällt zuerst der Stil weg, dann bleibt das Tier das kleine Bild. Ausschneiden, Raster und Einzelposen sind nur ausgeblendet.

**Ein Ort für Bühne, Auswahl und Verschönern.** Live. Gespeichert, sonst der Plan. Zeigt die Auswahl den Plan-Ort, wird er auf dem Bild gespeichert. Ohne Stammbild und ohne leeres Bild des Orts wird nicht verschönert: «Für dieses Bild ist kein Ort gezeichnet.» Im Auftrag steht der Ortsname, zum Beispiel «Im Park, Holzbank». Der Figurenbogen gilt nur für das Aussehen. Mehrere Puppen stehen nebeneinander. Wer sitzt, sitzt auf derselben Höhe.

**Kamera-Regie.** Live. Ein Text-Aufruf (Pro, Flash als Ersatz) liest die ganze Geschichte und setzt pro Zeile eine Einstellung: Totale, Halbnah, Nah, Ding, Mimik, Schwenk, Zoom. Keine Schulter, keine neuen Orte, keine Personen die nicht da sind. Ding nur, wenn genau dieses Ding in der Zeile vorkommt. Jede Szene beginnt mit Totale (oder Zoom raus). Höchstens drei gleiche Arten hintereinander — sonst eine andere Art, nicht die alte Regel. Höchstens etwa die Hälfte der Dialogzeilen Mimik spricht. Mindestens jede 4. Dialogzeile eine Reaktion. Innere Gedanken: Mimik denkt. Fragen und Pointen: Reaktion von wer zuhört. Pro Szene mindestens ein Schwenk oder Zoom, wenn zwei Personen da sind. Erzähler und Handlung ohne Gesicht. Höchstens zwei gemalte Gesichter je sprechende Person. Ohne `stageShotPlan` bleibt alles wie bisher. Szenenplan-Tabelle: Spalte Kamera, Knopf «Regie planen». «Alles vorbereiten» ruft die Kamera nach dem Szenenplan. «Mimik malen» malt genau die Gesichter aus der Liste, mit Anzahl und Kosten (etwa 3,4 Rappen). Abspielen und MP4 fahren Schwenk und Zoom über die Dauer der Zeile.

**Drehbuch.** In diesem PR. Oben im Schritt «Bilder» schreibt der Autor für jedes Bild einen Auftrag: pro Szene ein Grundbild und bis zu 3 Blickwinkel, je mit «sehen» (Deutsch, für dich), «malen» (Englisch, für den Maler), Vorlagen (Figur-Vorlagen und Stilbild; Ort und Grundbild gehen immer mit) und «warum». Danach liest die Regie das Drehbuch mit den gemalten Grundbildern und den Figur-Vorlagen vor Augen (Alter! Vorlage aus einer anderen Geschichte?) und schärft es; Bedenken stehen als Hinweis beim Bild. Zwei Text-Aufrufe Pro, ca. 28 Rp. Gespeichert als `stageBriefs` am ersten Bild der Szene. Das Grundbild malt mit dem Auftrag und nur mit den genannten Figur-Vorlagen; Blickwinkel kommen aus dem Drehbuch (gemalte bleiben immer). «Auftrag ändern» bei jedem Bild und «Nochmals» mit Hinweis beim Grundbild lassen die Regie den Auftrag zuerst neu schreiben (ca. 14 Rp.), statt den Satz nur davorzustellen. Ohne Drehbuch malt Zebla wie bisher. Prüfskript `scripts/check-film-drehbuch.ts`.

**Neue Blickwinkel.** Gemergt (#287). Neben den Ausschnitten aus dem Grundbild gibt es gemalte Bilder derselben Szene von einer anderen Kameraposition: über die Schulter, Gegenschuss, Hände, ein Ding gross, von hinten, von oben. «Neue Blickwinkel planen» (ein Text-Aufruf Pro, ca. 14 Rp.) wählt pro Szene höchstens 3 Zeilen; der Code prüft Zeile, Personen der Szene und Art. «Neue Blickwinkel malen» malt mit Grundbild und bis zu drei Figurenkarten als Vorlage (2K, ca. 12 Rp. pro Bild plus 0,5 Rp. Prüfung). Die Regie vergleicht das Bild mit dem Grundbild (Ort, Personen, wirklich neuer Blick, nichts doppelt, keine Schrift); bei Ablehnung ein zweiter Versuch, danach «abgelehnt» und der Film zeigt die Kamera wie bisher. Gespeichert als `stageViewShots` am ersten Bild der Szene; gemalte bleiben beim Neuplanen, solange ihre Zeile da ist. Abspielen und Video-Export zeigen das Bild genau bei seiner Zeile, ein von Hand gesetzter Ausschnitt geht vor. Der Wegweiser nennt geplante, noch nicht gemalte Blickwinkel, blockiert aber nichts. Prüfskript `scripts/check-film-blickwinkel.ts`.

**Chor und Gedanken.** In diesem PR. «Alle zusammen» spricht mit allen Personen der Szene (Szenenplan, sonst die Sprecher der Geschichte, kein Erzähler). Jede Person mit ihrer festen Stimme, kleine Versätze, Summe nicht lauter als eine Stimme. Kosten: ElevenLabs-Zeichen × Stimmen. Ein Gedanke (`thought`, Schalter auf Text, Drehbuch, Aufsicht) behält die Stimme der Person, weicher, mit Hall und einem Bibliotheks-Schimmer (einmal erzeugt, kein Browser-Ton). Gedankenblase als Overlay über dem Kopf, nicht gemalt. Kamera: Mimik denkt, sonst Nah. Untertitel unverändert.

**Regie als Aufsicht.** Live. Nach Plan und Kamera, vor Orten und Figurenbogen: ein zweiter Aufruf (`regieJson`, Pro, Flash als Ersatz) liest Auftrag, Dialog, Inventar, Aussehen, Stil, Szenenplan, Kamera, Stimmen und Bild-Aufträge. Gibt nur `autor` / `szene` / `figur` / `stimme` / `kamera` zurück, mit `warum` und `sicher` oder `frage`. `sicher` nur für Szene/Figur/Stimme-Fakten aus Auftrag oder Dialog; Text-Änderungen (autor) und Kamera immer `frage`. Gruppen-Sprecher (Alle zusammen, Tous, Alle) gültig, nie umbesetzen. Kamera nur Inhalt (Person nicht da, Erzähler-Gesicht, Ding nicht im Bild), keine Formalien; fehlende a/b füllt der Code. Hand-Einstellungen: ganze Szene in Ruhe. Stille Handlung ohne `cueSound`, die ein Ereignis trägt (findet, gibt, bekommt, entdeckt, merkt, packt aus, umarmt): immer `autor`/`frage` mit Erzählersatz. Geräusch-Zeilen (Kessel, Tür, Schritte) bleiben still. Keine Korrektur nur wegen Schreibweise (Ort/Person/Ding). Hat die Szene ein Grundbild oder ist der Ort gezeichnet, sind Ort- und Personen-Korrekturen immer `frage`. cueSpeech-Sprache egal. Bericht in `dialog.regieReport`, oben auf Bilder, jede Korrektur zurücknehmbar. Nach dem Malen optional Flash-Blick, nur melden. Kosten: Runde 14 Rappen, Bild-Blick 0,5. Benutzer-Stimmen, Hand-Kamera und «Was stimmt nicht?» bleiben.

**Pro Szene eine Bühne und ein Grundbild. Bilder sind Ausschnitte daraus. Neue KI-Bilder nur für neue Szenen oder Ausnahmen.** Live. Eine Szene sind die Bilder hintereinander am selben Ort. Ziehen fragt «Ganze Szene» oder «Nur dieses Bild». Pro Szene ein Grundbild in der höchsten Auflösung. Einstellung: Totale, Nah auf eine Person, Nah auf ein Ding (Kessel, Herd, Spüle), halbnah, Über die Schulter. Teekessel und Wasserkessel sind der Kessel. Die Teekanne ist ein anderes Ding. Nah und halbnah sind Ausschnitte aus dem Grundbild, ohne KI. Personen und Dinge sucht derselbe Blick. Die erste Zeile einer Szene ist Totale. Eine Handlungszeile, die ein gefundenes Ding nennt, wird Nah auf das Ding. Eine Handlung einer Person wird Nah auf die Person, sonst halbnah. Dieselbe Einstellung nicht zweimal direkt hintereinander, ausser sie wurde von Hand gewählt. Abspielen zoomt langsam, solange dasselbe Bild bleibt. «Bild verschönern» bleibt unter «Mehr».

**Nah folgt dem Kopf im Grundbild.** Nach dem Übernehmen schaut die Text-KI einmal auf das Grundbild und merkt sich Kopf und Körper jeder Person. Nah ist Kopf und Schultern: der Kopf bleibt im Bild, im oberen Drittel. Halbnah zeigt beide Körper mit Rand. Ohne diese Markierung bleibt der Ausschnitt bei der Puppe, der Kopf im oberen Viertel, nicht darüber hinaus. Ein von Hand verschobener Ausschnitt bleibt. Ein Nah- oder Halbnah-Rahmen, der fast das ganze Bild ist, gilt nicht; dann gilt die Box aus dem Grundbild. Beim Wechsel der Einstellung fällt der alte Rahmen weg. «Personen im Grundbild neu finden» steht unter Mehr. Jede Person behält ihre eigene Handlung aus dem Szenenplan.

**Pro Szene höchstens 3 KI-Bilder: Grundbild + 2 Schulter-Blicke. Alles andere sind Ausschnitte.** Live.
- Knopf «Blickwinkel über die Schulter malen (2 KI-Bilder)», erst wenn das Grundbild übernommen ist, nur bei zwei Personen. Daneben ein Knopf pro Blickwinkel, nur dieses eine Bild.
- Links und rechts aus den Personen im Grundbild. Kamera hinter der einen, Gesicht der anderen. Ganzes Bild, höchste Auflösung, keine Prüfung. Pose beider Personen aus dem Szenenplan. Sitzen beide nebeneinander (Köpfe im Grundbild etwa auf gleicher Höhe) und der Ort nennt eine Bank, schaut die Kamera die Bank entlang, vom Ende der Bank. Dieselbe Bank, dasselbe Holz. Gegenübersitzen am Tisch bleibt der Blick von der anderen Seite. Ist die andere Schulter schon übernommen, geht dieses Bild als vierte Vorlage mit: dieselbe Bank, nicht derselbe Blickwinkel.
- Ein übernommenes Schulter-Bild bleibt klein sichtbar, mit Nochmals und Entfernen.
- Einstellung «Über die Schulter: Name». Fehlt das Bild: «noch nicht gemalt», gezeigt wird Nah.
- Vorschlag, sobald die Schulter-Bilder da sind: erste Zeile Totale. Jede Person beim ersten Sprechen Schulter, beim nächsten Mal Nah, dann wieder Schulter. Erzähler und Handlung Totale. Von Hand gewählte Einstellungen bleiben.
- Abspielen schneidet hart auf den Ausschnitt, wenn die Kamera die Seite wechselt. Keine Totale dazwischen.

**Abspielen.** Live. Ist ein Grundbild übernommen oder noch Vorschlag, zeigt die Folie dasselbe Grundbild wie die Bilder-Seite, mit dem Ausschnitt (Nah, halbnah, Ding) oder dem Schulter-Bild. Ein altes Einzelbild nur, wenn die Szene kein Grundbild hat: dann das übernommene Einzelbild, sonst das Stammbild, sonst die Bühne. Dieselbe Wahl gilt für die Bilder-Vorschau in der Comic-Zeile und für den MP4-Export. Abspielen zoomt zwischen Totale und Ausschnitt nur bei Play, und nur solange dasselbe Grundbild bleibt. Ein anderes Bild, zum Beispiel die Schulter, schneidet hart auf den Ausschnitt, ohne Totale davor. Weiter und Zurück zeigen den Ausschnitt sofort. Bild oben, Text darunter. Die Wort-Ansicht steht unter «Abspielen unten». «Audio vorbereiten» holt höchstens 3 Sprachzeilen pro Aufruf. Gezählt werden nur Sprachzeilen, zum Beispiel «11/11 Sprachzeilen gespeichert (3 Geräuschzeilen ohne Stimme)». Sind alle Sprachzeilen da, ist der Knopf «Alles bereit». Eine kaputte Zeile hält die anderen nicht auf. Play spricht die Zielsprache. Fehlt sie in der ganzen Geschichte, steht «Noch keine Zielsprache – Play spricht Deutsch. Zielsprache machen», und Play spricht die deutschen Sätze (Erzähler mit Erzählerstimme, Personen mit ihrer Stimme). Die Zeile, die gerade gesprochen wird, ist hervorgehoben. Eine Handlung wird nicht gesprochen.

**Zielsprache und Bühne.** Live. «Zielsprache machen» wiederholt einmal von selbst, wenn die KI noch Deutsch schreibt, und holt Birkenbihl für alle fehlenden Zeilen nach. Die Puppenfarbe kommt vom Oberteil (Pullover, Jacke, Hemd, Shirt), nicht von der Hose. «Was tut die Figur?» übernimmt die Handlung aus dem Plan, auch wenn im Feld nur «steht» steht. Fehlt das Ding aus der Handlung im Grundbild, ist die Einstellung Nah auf die Person. Die leise Musik heisst nach der Zielsprache. Figurenbögen: einer nach dem anderen, weitere Klicks warten in der Reihe.

**Ein Abend.** Live. Oben auf Bilder, wenn noch kein Grundbild da ist und ein Schritt fehlt: «Alles vorbereiten». Der Reihe nach, mit Worten wo es steht: Bilder planen falls nötig, Aussehen aller Figuren in einem Text-Aufruf nur wo leer, und dieser Satz wird gespeichert bevor ein Bogen gezeichnet wird. Ist das Aussehen leer, gibt es keinen Bogen, die Meldung nennt den Schritt. Danach Stilsatz, Orte, Bögen, Geschichte lesen, auf die Bühnen. «Bitte anschauen» bleibt auch nach dem Malen: Orte, Bögen, die Grundbilder und der Plan, «Nochmals» je Eintrag. «Alle Grundbilder malen»: vorher die Anzahl, eines pro Szene, danach Personen und Dinge für jede Szene, auch die letzte. Der Knopf «Personen und Dinge» steht einmal pro Szene und sperrt, solange er läuft. Er sucht die Dinge aus dem Feld und aus der Zeile (rote Decke, Ente, Picknickkorb) und schreibt sie ans Grundbild, ohne die andere Szene zu löschen. Was schon da ist, bleibt. Keine Prüfschleife.

**Ankommen.** Live. Wer erst kommt, kommt herein, die Treppe hochkommt oder eintritt, ist vorher nicht auf dem Bild. Diese Bilder sind Nah auf die Person, die schon da ist. «Beide halbnah» nur, wenn der Plan für dieses Bild beide nennt. Personen im Grundbild: Kopf oder Körper reichen, die Antwort wird geloggt, ein leerer Blick wird einmal wiederholt.

**Sami, Schlüssel.** Live. «Geschichte lesen» versucht es einmal noch, wenn die Antwort keine Bilder hat, und nennt den Grund. Wer nur am Telefon zu hören ist, steht nicht auf dem Bild. Der Stilsatz vom ersten Lauf bleibt im Feld. Französisch mit Hallo, Ja und … gilt, wenn der Satz sonst Französisch ist. «tu es» ist kein deutsches «es».

**Dinge in der Zeile.** Live. See und Wiese sind keine Dinge. Es zählt der deutsche Satz, auch wenn die Zielsprache schon da ist. Steht das Ding in dieser Zeile oder im Feld und wurde es im Grundbild gefunden, wird diese Einstellung Nah: Bild 12 Ente, Bild 2 Picknickkorb, Bild 3 Sandwiches oder Kühlschrank. Der nächste Klick ersetzt die alte Ding-Liste dieser Szene. Ein leerer Blick löscht sie nicht.

**Aussehen, Tag, Bogen.** Der Aussehen-Satz einer Person nennt immer: Kind, Jugendlicher oder Erwachsener mit ungefährem Alter, Geschlecht, Haare, Haut, ein Merkmal, Oberteil mit Farbe, Hose oder Rock mit Farbe, Schuhe. Alter aus der Geschichte: Oma oder Grossmutter besuchen, Schule, Schulhof bedeutet Kind. Ein Tier bekommt Tierart, Fellfarbe und Grösse. Ein leerer Ort nennt die Tageszeit aus der Geschichte, ohne Angabe Tag, draussen daylight; das gilt vor Lampen im Stilsatz. Der Figurenbogen hat so viele Felder wie Posen, plus ein grosses Gesicht, die Figur füllt das Feld. Der gelbe Hinweis «Teile fehlen» ist weg.

**Spanische Zeile.** Live. Spanisch «es» («ist») gilt nicht als deutsches «es». Ein übrig gebliebenes Wort wie «Frühstück» verwirft den Satz nicht. Scheitert eine Zeile im Paket, geht sie einmal allein nochmal. Bleibt sie offen, heisst die Meldung «Zeile 9 (Opa) fehlt noch». Birkenbihl läuft für jede Zeile, die schon Zielsprache hat.

**Bleibt:** Dialog, Zielsprache/Deutsch/Birkenbihl, Stimmen, Erzähler, Geräusche, Musik, Diashow, Abspielen, KI-Punkte.

**Eingefroren (nicht löschen, nicht weiterbauen):** Regie-Agent, Regiebuch-Planung, Bildprüfung, Konfig-Regieseite, 3D-Bühne, FLUX-Nahaufnahmen. In der Oberfläche unter **«Experimentell (alter Weg)»**.

Bildproblem zuerst: «Lässt sich das auf der Bühne lösen?» Wenn ja, Bedienung — nicht die KI. Ein Schritt = ein PR. Vor jedem Deploy `npx tsx scripts/check-api-boot.ts`.

## Neue Ordnung (ab 7. Dez 2026)

**Geschichte** = Bilder (Bühne pro Bild), Figuren, Orte, Stil, Stammbilder. Gilt für alle Sprachen.
**Sprachfassung** = Ausgangssprache + Zielsprache, pro Zeile der Wortlaut (Zielsprache, Birkenbihl, Deutsch, Umschrift), dazu Stimmen und Ton. Die Zeile gehört zur Geschichte und zeigt auf ihr Bild. Der Wortlaut gehört zur Fassung.
Heute hat ein Dialog genau eine Ausgangs- und eine Zielsprache. Das bleibt bis B. Nichts davon umbauen, nichts löschen.

**A — Seite neu ordnen.** Nur Bedienung. Je ein PR, nach OK, in zwei Minuten sichtbar. «Experimentell (alter Weg)» bleibt zugeklappt und ist keiner der vier Schritte. Katalog bleibt ein kleiner Link.

1. Oben unter dem Titel ein Chip mit der einen Sprache — live. Daneben ausgegraut «+ Sprachfassung – kommt bald». Der Chip tut nichts.
2. Vier grosse Knöpfe: 1 Text · 2 Bilder · 3 Ton · 4 Abspielen. Auf jedem ein Stand in Worten («12 Zeilen», «9 von 15 verschönert», «Stimmen gewählt»). Schild «alle Sprachen» bei Bilder, «pro Sprache» bei Text, Ton und Abspielen.
3. Ton zeigt die Stimmen, die heute auf der Bilder-Seite stehen. Auf den Bildern stehen sie nicht mehr oben.
4. Text als Tabelle: Bild-Vorschau · Wer · Zielsprache · Birkenbihl · Deutsch. Speichern bleibt wie heute.
5. Bilder als Raster grosser Karten (16:9, «Bild 3 · Küche», Sprecher + Satz, Schild «Verschönert» / «Nur Bühne» / «Bühne geändert»). Die bisherige Liste bleibt vorerst darunter.
6. Klick auf eine Karte öffnet den Bild-Arbeitsplatz: alles, was heute pro Bild da ist (Bühne, Figuren, Pose, Handlung, Dinge, Kante, Verschönern, Übernehmen, Stammbild). Pfeile ← →, «Zurück zur Übersicht».
7. Rechts «Gilt für alle Bilder»: ein Knopf «Stil, Orte und Figuren bearbeiten» öffnet das bisherige Stil und Orte plus Figuren. «Als Nächstes» ist das erste Bild ohne Verschönern.
8. Rechtsklick auf die Karte: Öffnen, Verschönern, Löschen. Duplizieren und Verschieben bleiben weg: jedes Bild zeigt auf eine Textzeile. Eine Kopie bräuchte eine neue Zeile mit denselben Worten. Verschieben müsste dieselbe Zeile in der Szene mitziehen. Sonst laufen Bilder und Text auseinander.
9. Rechtsklick auf Figur oder Ding auf der Bühne: Pose, Gesicht, Spiegeln, Nach vorne, Nach hinten, Entfernen. «Vorschlag» und «Figur sitzt dahinter» liegen schon im Rechtsklick. Der Rest wartet.
10. Tasten auf der Bühne: Strg+Z und Strg+Y (20 Schritte, nur die Lage), Entf löscht die Auswahl, Pfeile schieben fein, Doppelklick öffnet. Mausrad ändert die Grösse nur bei einer angeklickten Figur. Ohne Auswahl scrollt die Seite normal. Strg+Mausrad zoomt die ganze Ansicht. Leertaste+Ziehen schiebt die Ansicht.

**Später, nicht bauen:**

- **B Sprachfassungen.** Geschichte und Fassungen getrennt speichern. Alte Dialoge werden eine Geschichte mit einer Fassung. Geteilte Links und Schülerzugang dürfen nicht brechen. Vor dem Bauen: erklären, wie es heute liegt, und einen Vorschlag machen.
- **C Stil wechseln.** Neuer Stil heisst nochmals verschönern, die Bühne bleibt. Zuerst ein Probebild, dann «alle Bilder in diesem Stil». Stammbilder und Figurenbögen pro Stil getrennt.
- **D Abspielen.** Schalter Untertitel, Birkenbihl, Umschrift, Mitmarkieren aus der Diashow wiederverwenden. Neu: Tempo 0.75 / 1 / 1.25, Zeile oder Abschnitt in Schleife, ganzer Dialog zum Mitlesen, Text als PDF oder Text herunterladen. Tasten: Leertaste, ← →, L für Schleife.
- **E Veröffentlichen.** In der Bibliothek Zielsprache und Ausgangssprache getrennt filtern. Ordner nach Lehrmittel und Lektion (zum Beispiel Dis donc 4, Unité 3).

## So ist die Stadt gebaut

1. **Geschichte = Ordner.** Dialog, Skript (Film-Prompt), Storyboard, Film und Diashow liegen zusammen. Neue Geschichte legt den Ordner selbst an.
2. **Welt-Regal** (`/library`): Figuren, Räume, Möbel, Skizzen — über allen Geschichten. Zeichnen nur, wenn etwas fehlt. Gleiche Person (Ramo 1 / Ramo 2) bleibt getrennt; Ernten aus einem Standbild ist kein zweites Gesicht. **Korrektur 27. Nov:** Bauteile aus Gruppenbildern schneiden scheitert als Wiedererkennung. Das Regal bleibt für die Bühne (oben).
3. **Meta-Blatt** auf der Dialog-Seite: wer spielt, Stimmen, Räume, Licht/Blick. Gilt für die ganze Geschichte.
4. **Standbilder zuerst.** Ein Bild je Zeile. Die Kamera trifft Regie-Entscheidungen — nicht immer der ganze Raum. Erstes Sprechen in einer Szene = **Grundbild** (wer wo sitzt). Wenn jemand spricht = **Nahaufnahme** dieser Person. Handlung dazwischen (Tee, Klopfen, Tür) = **Zwischenbild** (Insert), neues Standbild, nicht das Wohnzimmer kopieren. Nahaufnahme = **Kamera wechselt den Platz** (FLUX Kontext auf das Grundbild): man schaut der Person ins Gesicht. Gemini dreht nur den Kopf — deshalb nicht für Nahaufnahmen. Weit-Bilder bleiben Gemini. Laufen durchs Bild kommt später.
   **Dialog darf mehr als Dialog sein.** Zeilenart: Dialog / Handlung / Erzähler. Handlung ist still (Bild + Geräusch: Wasser, Kessel pfeift, Plätschern, Klopfen). Erzähler wird gesprochen — eigene Stimme unter «Stimmen anpassen», nicht die Kinderstimmen. Geschichte («Ramo hat Freunde eingeladen») ist Erzähler, nicht stille Handlung. Tee-Reihenfolge: Wasser in denselben Kessel an der Spüle, dann denselben vollen Kessel auf denselben Herd (Gas bleibt Gas, Induktion bleibt Induktion), dann Pfeifen, dann Eingießen. Vorige Küchenbilder gehen als Vorlage mit, damit Kanne und Herd gleich bleiben.
   **Ein Bild = ein Ort.** Küche und Wohnzimmer sind zwei Räume. Die Bild-KI bekommt Vorlagen mit Beschriftung: Raum (Küche oder Wohnzimmer), Stammbild der Figur (Khan bleibt Khan), Grundbild nur von diesem Ort. Zwischenbilder in der Küche bekommen das **vorige Küchenbild** mitgeschickt — dieselbe Kanne, derselbe Herd (Gas bleibt Gas, Induktion bleibt Induktion), nicht die leere Bibliotheks-Küche. Wasser in den Kessel an der Spüle **bevor** er auf den Herd kommt. Khan- und Schöme-Zeilen bekommen je ein eigenes Bild. Kein Mädchen erfinden, wenn nur Jungen genannt sind.
   **Szenen im Dialog, nicht auf dem Board.** «Dialog daraus machen» teilt den Prompt in Szenen mit Handlung und eigenem gesprochenen Text. Das Board malt nur diese Szenen — keine Extra-Szenen einfügen, keinen Dialog dort nachschreiben. Kopierter Dialog wird verworfen.
   **Board-Zeile und Text-Seite (Lesen zuerst):** pro Bild/Zeile getrennte Reihen **Deutsch** (ganzer Satz, keine Birkenbihl-Wortfolge; Namen lateinisch: Ramo, Ubai, Schöme) · **Zielsprache** (z. B. Persisch) · **Birkenbihl** · **Lautschrift** wenn nötig. Deutsch bleibt sichtbar, auch wenn Persisch da ist. Alte Filme ohne Deutsch: «Deutsch unter die Zeilen» (Bilder bleiben). Neue Filme: «Dialog daraus machen», dann Bilder → **«Bilder planen»** (Deutsch reicht, ohne auf Persisch zu warten). «Zielsprache machen» bleibt ein eigener Knopf unter Text. Jedes Standbild ist ein nummeriertes **Bild-Päckchen** (Bild 1, Bild 2, …): links das Foto, rechts **Sprecher** (oder keiner = stumm, kein Audio) · **Text** (die drei Sprachzeilen) · **Handlung** · **Regie**. Darunter der Änderungs-Hinweis; löschen oder ein neues Päckchen dazwischen. Bild ändern: ein Hinweis + «Bild ändern» — der **Hinweis zuerst**, höchste Priorität, einmal wiederholt (Hinweis ist die Regie; Fotos sind Aussehen). **«wie in Bild 3»** schickt genau dieses Foto an FLUX, nicht das aktuelle. Sitzplan vom Board nur wenn der Hinweis dazu schweigt. Stimmen jederzeit über «Stimmen anpassen» (auch Erzähler). Beim Abspielen: jedes gemalte Bild der Reihe nach — Zwischenbilder mit Geräusch, Erzähler spricht, Dialog spricht (Zielsprache). Die Zeilen kommen vom Bild (lineIds) oder vom Szenentitel, nicht nur von einer Abschnitts-Id (Gemini schreibt oft «1»). Stimme als lokale Datei; Probesatz und Stimme wählen pro Figur. Probe nacheinander ohne Seiten-Reload; ist Google voll, kurzer deutscher Satz («in einer Minute nochmal Probe»), keine englische Quota-URL. Bekannte Jungennamen bleiben männlich. Ton: leise persische KI-Musik (Lyria, Loop; kein Game-Boy-Piepsen, kein Stadtbrummen), plus die Geräusche aus der Ton-Regie.
5. **Diashow** bleibt die Lernansicht derselben Geschichte, kein zweites Produkt.
6. **Figuren stellen ohne KI.** Nach dem Ernten: ziehen und zoomen auf Film/Storyboard. Die Lage bleibt gespeichert.
7. **Freisteller sitzen im Raum.** Kontakt-Schatten unter den Figuren. In der Vorschau leichtes Atmen und Blinzeln (noch keine Lippen).
8. **Möbel-Ernte.** Stuhl, Bank, Tisch, Rolltreppe usw. aus dem Bildtext — nach der Szene ins Welt-Regal.

Teure Bewegung (sprechen/laufen als Film) **erst** wenn Board und Stil stimmen.

## Eingefroren: Inventar, Regie-Kette, FLUX

Der Weg «KI erfindet und prüft jedes Bild» ist **eingefroren**. Code bleibt. Nicht weiterbauen.

## Design (die «gleiche Holzart»)

Schon in `src/index.css` `:root`:

- Akzent teal `#0d9488` (wie Hub-Zebla)
- Radius 16 / 10 / Pille
- Fläche weiss, Hintergrund `#f6f7fb`, Text grau/dunkel
- Gefahr rot, Warnung gelb

Neue Screens: diese Variablen nutzen, nicht neue Paletten.

## Geld / Kontingent (wo nachschauen)

| Was | Wo |
|---|---|
| Cursor-Tokens | [cursor.com/dashboard/spending](https://cursor.com/dashboard/spending) |
| Weit-Bilder / erstes Malen (Gemini) | [Google AI Studio](https://aistudio.google.com) → Usage / Billing |
| Bild ändern + Nahaufnahmen (FLUX) | [Replicate Billing](https://replicate.com/account/billing) |
| Chor (ElevenLabs-Zeichen × Stimmen je Chor-Zeile) | [ElevenLabs](https://elevenlabs.io) |
| Gedanken-Schimmer (einmal in die Geräusch-Bibliothek) | ElevenLabs Sound Effects; Gedanken selbst ohne Aufpreis |
| Live/Deploy | [Vercel Zebla](https://vercel.com/zebojm-svgs-projects/zebla) · Anmeldung nur auf [zebla.zebotools.ch](https://zebla.zebotools.ch) — Vercel-Git-Vorschau (`…-git-….vercel.app`) darf Google nicht |
| Zebla intern | App oben **Pro** (Master = fast kein Limit) |

## Alter Weg — eingefroren

Katalog (Figuren, Räume, Geräusche) bleibt das Regal für die Bühne. Blinzeln der Freisteller bleibt.

**Eingefroren:** Regie liest die Geschichte, Regiebuch, Konfig-Chat, Bildprüfung, 3D-Hilfsbühne, FLUX-Nahaufnahme, «jedes Bild neu zeichnen lassen». Nicht löschen. Nicht die nächsten Schritte.

## Stand (2026-10)

**Live (main):** Projektordner, Welt-Regal, Meta-Blatt, Szene-für-Szene-Standbilder, «Bild neu malen», Figuren ziehen/zoomen, Schatten und Blinzeln, Möbel-Ernte, Bibliothek löschen, Deutsch unter den Zeilen, Szene abspielen mit Stimme, Board als Comic-Zeile, KI-Musik (Lyria), Szenen nur im Dialog aus dem Prompt, Kamera-Regie (Nahaufnahme wer spricht, Zwischenbilder, Handlung/Erzähler im Dialog), Geräusche zur Handlung (Wasser, Pfeifen, Plätschern, Klopfen), Erzählerstimme unter Stimmen anpassen, Ortssperre (Küche ≠ Wohnzimmer), Vorlagenpaket für die Bild-KI (Raum + Figuren + Grundbild dieses Ortes), eigenes Bild je Sprecher, gleiche Kanne und Herd über die Küchenbilder, Erzähler spricht auch wenn die KI «Handlung» geschrieben hat, zugeordnete Stimmen trotz Schreibweise (Schöme/Schoeme, Off/Erzähler), **Drehbuch → Inventar → Vorlagen** (jede wiederkehrende Sache behält dieselbe id und wandert mit dem vorigen Foto **dieser** Sache: Blumen an der Tür, später auf dem Tisch; Kanne/Tablett derselbe Mechanismus, keine Extra-Tee-Logik), Zwischenbilder auf Augenhöhe, **Bild ändern als Packzettel** (`planStillEditPackzettel` → `{ imagePrompt, imageIds[] }`: Katalog + Hinweis an die Drehbuch-KI, genau diese Fotos an die Bild-KI; keine Stichwörter `allein`/`am Herd` — PR #74 nicht mergen), **Bild ändern mit Vorlagen-Check** (voriges Ortsbild, Requisiten, Personen — spätere Bilder der Szene neu), **Bild ändern mit FLUX Kontext Max** (harte Restage-Regie; Pro hält Gruppen zu fest), **Dialog zuerst Muttersprache** («Dialog daraus machen» schreibt Deutsch; Zielsprache, Lautschrift und Birkenbihl erst mit «Zielsprache machen» unter Text), **drei Sprachzeilen** (Deutsch · Zielsprache · Birkenbihl · Lautschrift), **Anmeldung / API-Boot** (Hub-Kachel, sso_mint, `/api/health` — kaputter Typ in `lib/ai.ts` behoben), **Zielsprache in Paketen** (ein Klick «Zielsprache machen»: Abschnitt oder ~8 Zeilen plus Birkenbihl; Knopf «läuft», dann «noch X Zeilen»; fertige Zeilen bleiben), **ein Knopf «Bilder planen»** auf Bilder (kein zweiter Zielsprache-Knopf dort; fehlt die Übersetzung, Satz «Zielsprache machst du unter Text»), **erster Bildplan lokal** (`planBoardWithoutAi`, sofort gespeichert, ohne auf Gemini zu warten — kein 60s-Loch auf der leeren Seite). Nach dem Live-Deploy auf [zebla.zebotools.ch](https://zebla.zebotools.ch): alte Filme ohne Deutsch **«Deutsch unter die Zeilen»**; neue Filme **Dialog daraus machen**, unter Text **Zielsprache machen**, auf Bilder **Bilder planen**.

**Hotfix (28. Nov.):** Nach Konfig-MVP startete die Server-API nicht (`/api/health` 500, Login über Hub tot) — `film-konfig` importierte `portraitFor` aus der falschen Datei; Fix auf main.

**Live (Nov 2026):** **Bild ändern** plant neu mit Hinweis, malt mit Raumbild und Stammbildern wie erstes Malen; Regie prüft Schreibtisch, Kleidung, Bildschirm-Vorderseite, Haltung, Ausdruck; **Szene prüfen** (Gesamtschau) vergleicht Kleidung und Schreibtisch über die Szene. **Bildnummer** auf jedem Päckchen durch die ganze Geschichte (Bild 1, 2, …). Im Hinweis: **«wie in Bild 3»** = dieses Foto mit; **«ohne Referenz von Bild 5»** / **«Bild 5 nicht»** = dieses Päckchen nicht als Vorlage (Regie, Packzettel, gemalte Refs).
- **Vorlage freigeben (28. Nov.):** Pro fertigem Bild «Als Vorlage freigeben» / «Vorlage sperren». Neu gemalte Bilder starten gesperrt. Nur freigegebene Szenen-Stills gehen an Regie, Maler, Urteil und «wie in Bild N» — auch bei positivem Hinweis streng. Raumbild, Stammbild und Katalog ohne Extra-Klick. Szene: «Alle fertigen Bilder als Vorlage freigeben», «Vorlagen prüfen». Gesamtschau kann freigeben vorschlagen. Ansehen bleibt immer möglich. **Stopp statt Warnung:** braucht ein neues Bild ein noch gesperrtes Vorlagen-Bild, hört «Szene erzeugen» an — deutsche Meldung mit Bildnummer, markiertes Päckchen, dann «Szene weiter erzeugen».
- **Stammbilder:** Regie vergleicht Katalog-Stammbild mit Regiebuch; bei Abweichung «Stammbild neu zeichnen» im Regiebuch. An den Maler geht nur ein geprüftes Stammbild. **Höchstens zwei automatische Neuzeichnungen** je Person und Lauf — danach hält «Szene erzeugen» an mit deutscher Meldung (Regiebuch oder Katalog). Vorbereitung zeigt «Stammbild …», nicht «Bild 0». «Anhalten» bricht auch die laufende Anfrage ab; Schritte über 120 s sagen Zeitlimit.
- **Druckansicht (kompakt, live auf main):** Adresse `…/dialog/<Geschichte>/board/druck` (alte `…/druck` leitet um). Auf Bilder oben «Druckansicht», je Szene mit Seitenschätzung und denselben Knöpfen «Alle Details aufklappen / zuklappen». Standard ist kompakt: kleine Bilder (~300 px), knappe Schrift, oft zwei Spalten; Regie-Verlauf je Versuch eine Zeile. «Ausführlich drucken» nur mit Haken (volle Prompts). **Stammbild:** im Regiebuch «Stammbild passt nicht — neu zeichnen», wenn Kleidung nicht zum Buch passt. **Handlung / Regie / Ton** unter jedem Bild: kleine Felder, wachsen mit dem Text (nicht mehr die hohe Standard-Box).

**In Arbeit:** Neue Ordnung, Teil A (Seite neu ordnen). Schritte 1–10 oben, je ein PR, nach OK. B–E später. Alter Mal-Weg eingefroren.

**Nächste Baustellen (noch nicht hier):**

- Figur läuft / schiebt sich durchs Bild — **erst** wenn Board, Dialog und Stimmen stimmen
- Lippenbewegung zur Stimme
- Schatten weicher / lichtabhängig
- Möbel auf der Bühne schieben ist der Hauptweg (siehe oben), nicht «später»

**Offen, bewusst später:** echter Bewegungsfilm.

## Wie Jean-Marie redet

«Mach das live», «wo klicke ich», «das Bild stimmt nicht, der Prospekt fehlt». Kein Pflichtenheft nötig. Cursor übersetzt in Code und schreibt Änderungen **hierher** zurück.

## Wie wir mit Cursor arbeiten

Jean-Marie muss nicht im Voraus wissen, was er will. Ein Satz plus Screenshot reicht. Nachschauen, dann korrigieren («nein, Kamera näher, kein Ausschnitt») ist der normale Weg.

- **Ein Gespräch**, nicht fünf Agents. Mehrere Agents nur bei zwei fertigen, unabhängigen Aufträgen. Umdenken bleibt im selben Chat.
- **Dieser Stadtplan** ist die Ideendatei. Keine Extra-Dokumente «für später».
- **Cloud-Agent** (läuft im Hintergrund, macht einen Vorschlag zum Mergen): gut für «das Bild stimmt nicht» / «mach das so». Nicht für stundenlanges Suchen ohne Ziel.
- **Live-Test** nach dem Merge auf [zebla.zebotools.ch](https://zebla.zebotools.ch). Git-Vorschau: Google-Login geht nicht.
- **28. Nov.:** Nach «Raumbild/Gesamtschau» war login und Startseite tot (Fehler «Server-Zeitlimit» — in Wahrheit startete die API gar nicht). Fix auf main, `check-api-boot.ts` vor Deploy.
- **Nicht mergen**, bis Jean-Marie ja sagt.
