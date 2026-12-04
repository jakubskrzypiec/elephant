# Panel ELEPHANT — PHP 8.4

Właściwy panel `/panel/` zapisuje dane w bazie, publikuje realizacje, karuzelę,
galerie, artykuły i sitemapę. Korzysta z istniejących szablonów i arkuszy strony.
W wersji PHP formularze i własny kalendarz zastępują FormSubmit oraz Calendly.
Oddzielny `/admin-preview/` pozostaje prototypem działającym w localStorage.

## Lokalnie

Wymagane rozszerzenia PHP: PDO SQLite, PDO MySQL, GD/WebP, Fileinfo, OpenSSL, mbstring.
Ścieżkę PHP można ustawić w `ELEPHANT_PHP`.

```powershell
./panel-backend/local.ps1 -Action Start
```

Strona: http://127.0.0.1:4181/ . Panel: http://127.0.0.1:4181/panel/ .
Instalator generuje losowe hasło w `%LOCALAPPDATA%/ElephantPanel/local/local-login.txt`.
Konfiguracja, baza, przesłane zdjęcia i wiadomości testowe są poza repozytorium.
`local.ps1 -Action Mail` obsługuje lokalną kolejkę jako prywatne pliki `.eml`.
Transport `log` nie wysyła poczty; jej status to `simulated`, a nie `sent`.

## API i zapis

Endpoint: `api.php?action=NAZWA`.

| Akcja | Metoda | Dostęp |
| --- | --- | --- |
| session, public | GET | Sesja/CSRF i publiczna dostępność, bez danych klientów |
| login, logout | POST | CSRF, limit prób, rotacja sesji |
| slots&date=YYYY-MM-DD | GET | Wolne godziny bez danych klientów |
| contact, reserve | POST | CSRF, zgoda i walidacja serwerowa |
| state | GET, PUT | Administrator; PUT wymaga CSRF i aktualnej rewizji |
| upload | POST | Administrator, CSRF, pole `photo`, JPG/PNG/WebP do 2 MB |
| delivery | GET | Administrator; stan kolejki pocztowej |
| image&file=... | GET | Opublikowane zdjęcie lub administrator dla szkicu |

Treści są escapowane; artykuły przyjmują tekst, puste wiersze i `## Nagłówki`.
Zdjęcia są dekodowane i ponownie zapisywane jako WebP poza web rootem.
Zmiana adresu wpisu zachowuje przekierowanie 301. Konflikt rewizji 409 chroni nowe
zgłoszenia przed nadpisaniem starszą kartą panelu.

Treści, zapytania i kalendarz stanowią jedną wersjonowaną strukturę JSON w
`elephant_state`, blokowaną transakcyjnie podczas zapisu. Pozostałe tabele służą
kontom, limitom i kolejce pocztowej. Źródłem schematu jest `migrate.php`.
To panel jednej niewielkiej pracowni, nie wielodostępny CMS.

## Wdrożenie cyber_Folks

Potwierdzono DirectAdmin, PHP 8.4 i SSL. WordPress jest w
`domains/elephant.com.pl/public_html`. Główny skrót `public_html` konta prowadzi
do domeny technicznej, więc nie służy do wdrożenia ELEPHANT.

1. Wykonać i pobrać kopię plików WordPress i eksport jego bazy. Zachować obecną
   stronę oraz `.htaccess`; przygotować osobny katalog testowy i osobną bazę.
2. Potwierdzić wersję MySQL/MariaDB, InnoDB, wymagane rozszerzenia PHP i dostęp do
   zadań cron. Wgrać aplikację do katalogu testowego zablokowanego przed indeksowaniem.
3. `deploy/apache.htaccess` skopiować jako `.htaccess` wyłącznie nowej aplikacji.
   HTML musi przechodzić przez `site.php` mimo istnienia plików szablonów.
4. Utworzyć prywatny katalog poza web rootem. Skopiować tam `config.example.php`
   jako `config.php`, uzupełnić bazę, losowy sekret i autoryzowane SMTP. Domyślna
   ścieżka to `../elephant-private/config.php` względem web root; można użyć
   `ELEPHANT_CONFIG`. W podkatalogu ustawić `base_path` i `site_url` z jego adresem.
   Wersja testowa umieszczona bezpośrednio w podkatalogu `public_html` może odczytać
   konfigurację z `elephant-private` obok całego `public_html`; dane prywatne nadal
   muszą być poza publicznym katalogiem WWW.
5. Uruchomić CLI: `php panel-backend/migrate.php`, następnie
   `php panel-backend/create-admin.php EMAIL /prywatna/sciezka/haslo.txt`.
   Hasło 14–72 bajty. Nie ma domyślnego konta. Skrypty odmawiają działania przez HTTP.
   Przy nieaktywnym SSH można wykonać te polecenia jednorazowym zadaniem cron
   z właściwym katalogiem roboczym, konfiguracją i ścieżką PHP.
   Przy dostępie wyłącznie FTP można jednorazowo wgrać osobny `setup.php`.
   Wymaga HTTPS, losowego tokenu z prywatnego `install-token.txt` w nagłówku
   `X-Elephant-Install` i prywatnego `admin-password.txt`. Po instalacji znacznik
   `.installed` blokuje ponowne wykonanie. Usunąć instalator z katalogu WWW.
   Instalator nie jest częścią standardowej paczki.
6. Formularze po zapisaniu w bazie od razu próbują dostarczyć powiadomienia SMTP.
   Do automatycznego ponawiania nieudanych wysyłek ustawić cron co minutę: `php /sciezka/aplikacji/panel-backend/worker.php 20`.
   Kolejka ponawia błędy SMTP do 5 prób. `sent` oznacza sukces SMTP; sprawdzić też
   doręczenie na uzgodnioną skrzynkę. Odbiorca startowo: `elephant.kontakt@gmail.com`.
   Sam adres odbiorcy Gmail nie konfiguruje nadawcy SMTP.
7. Sprawdzić na hostingu: HTTPS, uprawnienia, publikację, upload, formularz → panel
   → mail i rezerwację → potwierdzenie/anulowanie → mail. Godziny Europe/Warsaw,
   początek i koniec spotkania zapisane także w UTC.
8. Po testach przełączyć domenę, zachowując kopię i możliwość powrotu. Przygotować
   przekierowania starych URL WordPress, canonical, robots i sitemapę.

## Testy

```powershell
node panel-backend/tests/integration.cjs
$env:PLAYWRIGHT_MODULE = '/sciezka/do/playwright'
node panel-backend/tests/browser.cjs
```

Testy używają odizolowanych lokalnych baz i nie wysyłają prawdziwych maili.
Sprawdzają logowanie, uprawnienia, CSRF, rewizje, formularze, rezerwacje i kolizje,
weekendy, upload, publikację/szkice, sitemapę oraz przepływ w Edge i WebKit.
Testy SQLite nie zastępują testów MySQL, Apache i SMTP na docelowym serwerze.

## Kalendarz Google i Google Meet

Wykonawca jednorazowo konfiguruje projekt Google Cloud, włącza Calendar API i tworzy
klienta OAuth typu aplikacja internetowa. Dokładny redirect URI dla produkcji:
`https://elephant.com.pl/panel/google.php`. JSON klienta zapisuje się jako
`google-client.json` w prywatnym katalogu obok `config.php`, nigdy w repo ani WWW.
Obsługiwany jest standardowy plik pobrany z Google z kluczem `web`.

Zakres `calendar.app.created` pozwala utworzyć osobny kalendarz „ELEPHANT — konsultacje”
i zarządzać tylko kalendarzami utworzonymi przez aplikację. Panel nie czyta prywatnego
kalendarza właścicielki. Pozostałe zakresy to `openid email` do identyfikacji konta.
Natasza wybiera swoje konto i akceptuje dostęp przyciskiem w ustawieniach panelu.
Godziny dostępności nadal określa panel, a nie prywatne wydarzenia w Google.

Przy potwierdzeniu konsultacji tworzony jest prywatny wpis i link Meet. Dopiero po
otrzymaniu poprawnego linku zapisywana jest zmiana i kolejkowany mail z linkiem.
Zmiana terminu aktualizuje ten sam wpis, anulowanie usuwa go z Google. Identyfikatory
zdarzeń są deterministyczne, aby ponowienie żądania nie tworzyło duplikatów. Konflikt
rewizji zatrzymuje zapis i wysyłkę; po odświeżeniu ponowienie używa istniejącego wpisu.
Przejściowy błąd Google lub oczekujący link Meet wymaga ponowienia zapisu, nie wysyła
potwierdzenia bez linku. Google może na chwilę zawierać wpis przed zatwierdzeniem
lokalnej transakcji; nie wysyła on osobnego zaproszenia ani powiadomienia Google.

Tokeny i mapa wydarzeń są szyfrowane AES-GCM poza WWW. OAuth ma jednorazowy state,
PKCE i krótki dodatkowy cookie SameSite=Lax; główna sesja pozostaje SameSite=Strict.
Callback nie tworzy konta ani sesji panelu. Utrata zgody wymaga ponownego połączenia.
Zmiana sekretu szyfrowania również wymaga ponownego połączenia.

Przed oddaniem sprawdzić status publikacji aplikacji i wymagania weryfikacyjne Google.
Tryb zewnętrzny Testing daje krótkotrwałe refresh tokeny dla dostępu do kalendarza;
nie traktować go jako docelowego stałego połączenia. Konto musi obsługiwać tworzenie
konferencji Google Meet. Realny test zgody na koncie właścicielki pozostaje konieczny.

Test bez wywołań Google i bez prawdziwych maili:
`php panel-backend/tests/google-calendar.php`.

## Paczka plików

`node panel-backend/build-package.cjs` tworzy czysty katalog do wgrania, bez haseł,
lokalnej bazy i danych klientów. Następnie użyć:

```
node panel-backend/pack-tar.cjs KATALOG PACZKA.tar.gz
```

Archiwum jawnie ustawia katalogi 755 i pliki 644. Nie używać domyślnego ZIP
tworzonego przez Windows tar: zapisuje prawa 777/666, które hosting może odrzucać
przy wykonywaniu PHP. Tryb `--private` ustawia 700/600 dla osobnej paczki prywatnej.

## Załączniki w formularzu kontaktowym

Formularze na stronie głównej i w kontakcie obsługują opcjonalne załączniki: maksymalnie 5 plików JPG/PNG/PDF po 20 MB. Serwer sprawdza rzeczywisty MIME i rozszerzenie, a w zdjęciach sprawdza również wymiary (maks. 100 MP). Oryginały są przechowywane bez ponownego dekodowania i kompresji, aby zachować jakość oraz nie przekroczyć pamięci PHP przy dużych zdjęciach. Pliki są w `private_dir/attachments`, poza katalogiem publicznym; pobieranie wymaga aktywnej sesji administratora oraz powiązania z istniejącym zapytaniem. PDF jest pobierany jako załącznik, nigdy wykonywany ani osadzany w panelu. Łączny limit magazynu wynosi 200 MB.

Powiadomienie e-mail zawiera nazwy plików i odsyłacz do panelu, bez publicznych linków do załączników. Usunięcie zapytania usuwa również pliki; błąd zapisu zapytania sprząta nowo przesłane pliki. Załączniki są zachowywane po edycji statusu lub notatki i nie można podmienić ich metadanych przez zapis stanu. Kopia JSON panelu zawiera metadane, nie zawartość plików; kopia hostingu powinna obejmować prywatny katalog załączników.

Testy: `node panel-backend/tests/attachments.cjs` (osobne SQLite i transport mailowy log, bez prawdziwych maili).

Hosting produkcyjny sprawdzony 30 listopada 2026: `upload_max_filesize=128M`, `post_max_size=128M`, `max_file_uploads=20`, `memory_limit=128M`. Formularz przyjmuje maks. 100 MB plików łącznie; aplikacyjny limit całego żądania kontaktowego to 105 MB, pozostałych żądań 8 MB. Przy migracji PHP wymaga co najmniej 20 MB na plik i 105 MB na POST.

## Zapis statusów i otwieranie załączników

Przy konflikcie rewizji edytor pojedynczego wpisu pobiera świeży stan i jednokrotnie ponawia zapis wyłącznie zmienionych pól. Nowe zapytanie nie blokuje już zmiany statusu otwartej wiadomości. Jeśli ten sam wpis i to samo pole zmieniono w drugiej karcie, panel pokazuje błąd bez nadpisywania cudzej zmiany. Błędy zapisu są widoczne również wewnątrz okna edycji.

Załączniki mają rzeczywisty typ MIME i prawidłowe rozszerzenie w nazwie zapasowej oraz oryginalną nazwę UTF-8. Obrazy można otworzyć w nowej karcie (`preview=1`); PDF-y są pobierane. Obie operacje wymagają sesji administratora. Testy Edge i Safari obejmują zmianę wszystkich statusów z odświeżaniem, nowe zgłoszenie podczas edycji oraz otwarcie zdjęcia i nazwę pobranego pliku.
