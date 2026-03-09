# 🍔 BertiClick - Software Gestione Sagra

**BertiClick** è un sistema gestionale completo, moderno e multipiattaforma progettato specificamente per l'amministrazione degli ordini e dei pagamenti all'interno di sagre, festival ed eventi gastronomici (es. Sagra di San Mariano, Utopian Festival).

Sviluppato per essere distribuito sia come applicazione Desktop (**Windows .exe**) che come applicazione Mobile (**Android .apk**), offre un'interfaccia di cassa (POS) altamente personalizzabile, unita a un solido sistema backend.

L'infrastruttura è progettata per la massima affidabilità: funziona perfettamente sia **online** (tramite server remoto) sia **offline** (appoggiandosi a un PC-server locale).

---

## ✨ Caratteristiche Principali

### 🖥️ Punto Cassa (POS) Avanzato
* **Interfaccia Intuitiva:** Schermata di cassa ottimizzata per la velocità, con ricerca rapida dei piatti e categorizzazione (Primi, Secondi, Bevande, ecc.).
* **Personalizzazione UI Estrema:** Ogni operatore può personalizzare la propria postazione. Supporto per Tema Chiaro/Scuro/Auto, colori d'accento, layout a griglia o a lista, densità degli elementi e ridimensionamento dinamico dei pannelli.
* **Gestione Ordini e Asporto:** Inserimento nome cliente, flag "Asporto" e aggiunta di note personalizzate o rapide per la cucina.
* **Buoni Sconto:** Sistema integrato per l'applicazione di codici sconto (fissi o in percentuale) con limiti di spesa e di utilizzo.
* **Stampa Scontrini (In arrivo):** È in fase di implementazione il supporto per la stampa fisica degli scontrini per i clienti e delle comande per la cucina.

### 🍳 Monitor Cucina (Display)
* **Pannello Aggregatore:** Tramite l'interfaccia dedicata (`display.html`), i cuochi hanno a disposizione un monitor riepilogativo in tempo reale. Il sistema calcola e mostra le quantità totali di cibo richieste in quel momento, ottimizzando i tempi di produzione e riducendo gli sprechi.

### 🤖 Integrazione Telegram (In Sviluppo)
* **Scontrino Digitale e Feedback:** È in fase di sviluppo avanzato un Bot Telegram ufficiale. I clienti potranno collegare il proprio ordine tramite un codice univoco per ricevere lo scontrino digitale sul telefono e lasciare una recensione (voto e commento) sulla loro esperienza.

### ⚙️ Amministrazione e Sicurezza
* **Tracciabilità Operatori:** Gestione dei permessi (Amministratore/Operatore) e login dedicato.
* **Log Eventi:** Tracciamento automatico di tutte le azioni critiche (pagamenti, annullamenti, creazione ordini) per un controllo totale sugli incassi.
* **Statistiche e Storico:** Pannelli dedicati per il monitoraggio dell'andamento in tempo reale dell'evento.

---

## 🛠️ Architettura e Stack Tecnologico

Il progetto adotta un'architettura client-server sicura: i client non dialogano mai direttamente con il database, ma passano attraverso API RESTful intermedie.

* **Frontend:** HTML5, CSS3 (con variabili CSS per i temi), JavaScript (Vanilla). FontAwesome per l'iconografia.
* **App Wrapper:** * [Electron](https://www.electronjs.org/) (v1.8.8) e Electron-Builder per la generazione degli installer Desktop (Windows).
  * Predisposizione per porting Mobile (APK Android).
* **Backend (API):** PHP, ospitato su server remoto (Altervista) o su server web locale (es. XAMPP) per la modalità offline.
* **Database:** SQL (MySQL/MariaDB) strutturato con chiavi esterne per garantire l'integrità referenziale.
* **Aggiornamenti OTA:** Sistema di auto-update per l'app desktop integrato tramite `electron-updater`, collegato direttamente ai server di produzione.
* **Bot Telegram:** Python con libreria `telebot` (`pyTelegramBotAPI`).
