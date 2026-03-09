/* ==========================================================================
   CONFIGURAZIONE & VARIABILI GLOBALI
   ========================================================================== */
const urlProxy = "https://mtbg.altervista.org/sagra/proxy.php";
const urlRecupero = "https://mtbg.altervista.org/sagra/api_recupera_preferenze.php";
const NOME_PAGINA = 'cassa';

// Variabile Semaforo
let isLoadingPreferences = false;

// DEFINIZIONE PRIORITÀ ORDINE CATEGORIE (Ibrido Sagra + Festa Giovani)
// Le categorie presenti qui appariranno in questo ordine.
// Quelle non presenti nel DB verranno ignorate.
// Quelle presenti nel DB ma non qui, appariranno in fondo in ordine alfabetico.
const customCategoryOrder = [
    'home', 
    'primo', 'primi',
    'secondo', 'secondi',
    'panini', 'burger',
    'pinse', 'pizze',
    'contorno', 'contorni',
    'bevande', 'bibite',
    'drinks', 'cocktail',
    'varie', 'dolci', 'caffetteria'
];

// Lista delle note predefinite
const predefinedNotesList = [
    "No Formaggio", "No Cipolla", "No Aglio", "No Salsa",
    "Ben Cotto", "Al Sangue", "Media Cottura",
    "Dividere a metà", "Per Bambino", "Poco Sale", 
    "Senza Ghiaccio", "Portare Subito"
];

const categoryColorPalette = ['#F59E0B', '#3B82F6', '#10B981', '#EC4899', '#8B5CF6', '#EF4444', '#06B6D4', '#84CC16'];

let categorie = { "home": "Home" };
let prodottiPerCategoria = {};
let scontrino = {};
let privilegi = 0;
let operatoreCorrente = null;
let colorIndex = 0;
let currentNoteId = null;
const assignedCategoryColors = {};

// Variabili di stato visualizzazione
let currentSortMode = "index";
let currentStockMode = "all";

const dom = {
  portateContainer: document.getElementById("portate-container"),
  titoloCategoria: document.getElementById("titolo-categoria"),
  contaPiatti: document.getElementById("conta-piatti"),
  sidebarNav: document.getElementById("sidebar-nav-container"),
  cartContainer: document.getElementById("cart-items-list"),
  totaleElement: document.getElementById("totale"),
  clienteInput: document.getElementById("cliente"),
  salvaBtn: document.getElementById("salva-ordine"),
  searchInput: document.getElementById("search-input"),
  loginOverlay: document.getElementById("login-overlay"),
  userDisplay: document.getElementById("user-name-display"),
  popupNote: document.getElementById("popup-note"),
  notificationArea: document.getElementById("notification-area")
};

document.addEventListener("DOMContentLoaded", () => {
    initPreferenzeUI();

    if (bloccoLoginFinoA > Date.now()) {
        attivaBloccoUI();
    }

    const btnLogin = document.getElementById("btn-esegui-login");
    if (btnLogin) btnLogin.onclick = tentaLogin;
    
    document.getElementById("login-password").addEventListener("keypress", (e) => {
        if (e.key === "Enter") tentaLogin();
    });

    const sessioneSalvata = sessionStorage.getItem('operatore');
    if (sessioneSalvata) {
        const op = JSON.parse(sessioneSalvata);
        dom.loginOverlay.classList.add("hidden");
        privilegi = op.privilegi || 0;
        
        mostraInterfacciaUtente(op.nome);
        
        // SERVER-FIRST: Scarica preferenze fresche dal DB
        forzaAggiornamentoPreferenze(op.username);
        
        caricaTuttiIDati();
    } else {
        caricaPreferenzeUI(null);
        dom.loginOverlay.classList.remove("hidden");
    }
    
    // Nota: Qui il browser mostrerà obbligatoriamente il suo messaggio standard
    window.addEventListener('beforeunload', (e) => {
        if (Object.keys(scontrino).length > 0) {
            e.preventDefault();
            e.returnValue = ''; // Attiva l'alert di sistema del browser
        }
    });

    // 2. Intercetta i click sui link della sidebar (Sposta tra pagine del sito)
    // Qui usiamo il TUO popup personalizzato
    document.querySelectorAll('a.nav-item-bottom, .brand-logo, .sidebar-nav a').forEach(link => {
        link.addEventListener('click', (e) => {
            if (Object.keys(scontrino).length > 0) {
                const targetUrl = link.href || link.closest('a')?.href;
                if (targetUrl && !targetUrl.includes('#')) {
                    e.preventDefault(); // Blocca l'apertura immediata
                    popupConferma(
                        "Ci sono portate nello scontrino. Uscendo perderai l'ordine attuale. Continuare?", 
                        () => { 
                            // Se conferma, svuotiamo virtualmente lo scontrino per non triggerare beforeunload
                            scontrino = {}; 
                            window.location.href = targetUrl; 
                        }
                    );
                }
            }
        });
    });

    // 3. Gestione Logout con popup personalizzato
    document.getElementById("logout-btn").onclick = () => {
        if (Object.keys(scontrino).length > 0) {
            popupConferma("Carrello non vuoto. Effettuare il logout e perdere l'ordine?", () => {
                scontrino = {}; // Pulizia preventiva
                eseguiLogoutCompleto();
            });
        } else {
            eseguiLogoutCompleto();
        }
    };

    document.getElementById("logout-btn").onclick = eseguiLogoutCompleto;

    dom.salvaBtn.onclick = gestisciSalvataggioOrdine;
    document.getElementById("reset-scontrino").onclick = () => popupConferma("Svuotare il carrello?", resetScontrino);
    document.getElementById("note-save").onclick = salvaNote;
    document.getElementById("note-cancel").onclick = chiudiPopupNote;
    dom.searchInput.addEventListener("input", (e) => filtraProdotti(e.target.value));

    aggiornaScontrino();

    initSidebarClock();
});

// --- FUNZIONE ICONE INTELLIGENTI ---
// Assegna l'icona in base al nome della categoria (contiene stringa?)
function getCategoryIcon(catKey) {
    const k = catKey.toLowerCase();
    
    if (k === 'home') return 'fa-house';
    
    // Cibo
    if (k.includes('primo') || k.includes('pasta') || k.includes('zuppa')) return 'fa-utensils';
    if (k.includes('secondo') || k.includes('carne') || k.includes('griglia')) return 'fa-drumstick-bite';
    if (k.includes('panin') || k.includes('burger')) return 'fa-burger';
    if (k.includes('pizza') || k.includes('pinsa')) return 'fa-pizza-slice';
    if (k.includes('contorn') || k.includes('fritt') || k.includes('insalat')) return 'fa-carrot';
    if (k.includes('dolc') || k.includes('gelat') || k.includes('dessert') || k.includes('vari')) return 'fa-ice-cream';
    
    // Bere
    if (k.includes('bevand') || k.includes('bibit') || k.includes('acqua')) return 'fa-wine-glass';
    if (k.includes('vino') || k.includes('birra')) return 'fa-wine-glass';
    if (k.includes('drink') || k.includes('cocktail') || k.includes('bar')) return 'fa-martini-glass-citrus';
    if (k.includes('caff')) return 'fa-mug-hot';

    // Default
    return 'fa-layer-group';
}

// --- SERVER FIRST LOGIC ---
async function forzaAggiornamentoPreferenze(username) {
    try {
        const response = await fetch(`${urlRecupero}?username=${username}&pagina=${NOME_PAGINA}`);
        const data = await response.json();

        if (data.success && data.preferenze) {
            caricaPreferenzeUI(data.preferenze);
        } else {
            resetPreferenzeLocali();
            caricaPreferenzeUI(null);
        }
    } catch (e) {
        console.error("Errore sync preferenze:", e);
        caricaPreferenzeUI(null); // Fallback locale
    }
}

function caricaPreferenzeUI(datiDiretti = null) {
    isLoadingPreferences = true;

    try {
        const val = (chiaveDB, chiaveLocal, def) => {
            if (datiDiretti && datiDiretti[chiaveDB] !== undefined && datiDiretti[chiaveDB] !== null) {
                localStorage.setItem(NOME_PAGINA + "_" + chiaveLocal, datiDiretti[chiaveDB]);
                return datiDiretti[chiaveDB];
            }
            const local = localStorage.getItem(NOME_PAGINA + "_" + chiaveLocal);
            return local !== null ? local : def;
        };

        const tema = val('tema', 'theme_pref', 'system');
        applicaTema(tema);

        const colore = val('colore', 'accent', '#1E293B');
        cambiaColore(colore);

        const layout = val('layout', 'layout', 'grid');
        applicaLayout(layout);
        aggiornaRadioUI("layout_mode", layout);

        const cols = val('colonne', 'columns', 'auto');
        applicaColonne(cols);
        
        const density = val('densita', 'density', 'normal');
        applicaDensita(density);
        aggiornaRadioUI("density_mode", density);

        const font = val('fontSize', 'fontSize', 16);
        applicaDimensioneTesto(font);
        if(document.getElementById("font-size-range")) document.getElementById("font-size-range").value = font;

        const sbW = val('sidebarW', 'sidebar_w', '260');
        const gap = val('sidebarGap', 'sidebar_gap', '10');
        regolaLarghezza('sidebar', sbW);
        regolaSpaziaturaSidebar(gap);
        if (document.getElementById("range-sidebar")) document.getElementById("range-sidebar").value = sbW;
        if (document.getElementById("range-sidebar-gap")) document.getElementById("range-sidebar-gap").value = gap;

        const ctW = val('cartW', 'cart_w', '380');
        regolaLarghezza('cart', ctW);
        if (document.getElementById("range-cart")) document.getElementById("range-cart").value = ctW;

        currentSortMode = val('ordinamento', 'sort', 'index');
        currentStockMode = val('giacenze', 'stock', 'all');
        aggiornaRadioUI("sort_mode", currentSortMode);
        aggiornaRadioUI("stock_mode", currentStockMode);

    } finally {
        isLoadingPreferences = false;
    }
}

function setPref(chiave, valore) {
    localStorage.setItem(NOME_PAGINA + "_" + chiave, valore);
    if (!isLoadingPreferences) salvaPreferenzaDB(chiave, valore);
}

function getPref(chiave, valoreDiDefault) {
    const val = localStorage.getItem(NOME_PAGINA + "_" + chiave);
    return val !== null ? val : valoreDiDefault;
}

async function salvaPreferenzaDB(tipoJS, valore) {
    const sessioneSalvata = sessionStorage.getItem('operatore');
    if (!sessioneSalvata) return; 
    const operatore = JSON.parse(sessioneSalvata);
    try {
        await fetch('https://mtbg.altervista.org/sagra/api_salva_preferenze.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: operatore.username,
                tipo: tipoJS,
                valore: valore.toString(),
                pagina: NOME_PAGINA 
            })
        });
    } catch (e) { console.warn("Save error", e); }
}

function eseguiLogoutCompleto() {
    sessionStorage.clear();
    const prefix = ['cassa_', 'pagamenti_', 'admin_', 'sagra_'];
    Object.keys(localStorage).forEach(key => {
        if (prefix.some(p => key.startsWith(p))) localStorage.removeItem(key);
    });
    location.reload();
}

function resetPreferenzeLocali() {
    Object.keys(localStorage).forEach(key => {
        if (key.startsWith(NOME_PAGINA + '_')) localStorage.removeItem(key);
    });
}

// Variabili per sicurezza Login (salvate nel browser per resistere al ricaricamento)
let tentativiLogin = parseInt(localStorage.getItem('tentativi_login')) || 0;
let bloccoLoginFinoA = parseInt(localStorage.getItem('blocco_fino_a')) || 0;
let timerBloccoLogin = null;

async function tentaLogin() {
    const userField = document.getElementById("login-username");
    const passField = document.getElementById("login-password");
    const errorDiv = document.getElementById("login-error");

    // Evita l'esecuzione se siamo in blocco
    if (Date.now() < bloccoLoginFinoA) return; 

    const username = userField.value.trim();
    const password = passField.value.trim();

    if (!username || !password) {
        errorDiv.textContent = "Inserisci username e password";
        errorDiv.classList.remove("hidden");
        return;
    }

    try {
        const response = await fetch(`${urlProxy}?api_type=login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username, password, pagina: NOME_PAGINA })
        });
        const data = await response.json();

        if (data.success) {
            // Reset in caso di successo
            tentativiLogin = 0;
            bloccoLoginFinoA = 0;
            localStorage.removeItem('tentativi_login');
            localStorage.removeItem('blocco_fino_a');
            if (timerBloccoLogin) clearInterval(timerBloccoLogin);

            resetPreferenzeLocali();

            privilegi = data.privilegi;
            operatoreCorrente = { username: username, nome: data.nome, privilegi: data.privilegi };
            sessionStorage.setItem('operatore', JSON.stringify(operatoreCorrente));

            caricaPreferenzeUI(data.preferenze);

            document.getElementById("login-overlay").classList.add("hidden");
            mostraInterfacciaUtente(data.nome);
            caricaTuttiIDati();
            showNotification("Benvenuto/a " + data.nome + "!", "success");
        } else {
            // Salva il tentativo fallito nel browser
            tentativiLogin++;
            localStorage.setItem('tentativi_login', tentativiLogin);
            
            if (tentativiLogin >= 5) {
                // Imposta il blocco e salvalo
                bloccoLoginFinoA = Date.now() + 30000;
                localStorage.setItem('blocco_fino_a', bloccoLoginFinoA);
                attivaBloccoUI();
            } else {
                const tentativiRimasti = 5 - tentativiLogin;
                errorDiv.textContent = `${data.error || "Credenziali errate"}. (Tentativi rimasti: ${tentativiRimasti})`;
                errorDiv.classList.remove("hidden");
            }
            
            passField.value = "";
        }
    } catch (err) {
        errorDiv.textContent = "Errore di connessione: " + err.message;
        errorDiv.classList.remove("hidden");
    }
}

function attivaBloccoUI() {
    const btnLogin = document.getElementById("btn-esegui-login");
    const errorDiv = document.getElementById("login-error");

    btnLogin.disabled = true;
    btnLogin.style.opacity = "0.5";
    btnLogin.style.cursor = "not-allowed";
    
    if (timerBloccoLogin) clearInterval(timerBloccoLogin);
    
    // Mostra subito il messaggio
    const secondiIniziali = Math.ceil((bloccoLoginFinoA - Date.now()) / 1000);
    if (secondiIniziali > 0) {
        errorDiv.textContent = `Troppi tentativi falliti. Riprova tra ${secondiIniziali} secondi.`;
        errorDiv.classList.remove("hidden");
    }
    
    timerBloccoLogin = setInterval(() => {
        const ora = Date.now();
        if (ora >= bloccoLoginFinoA) {
            // Tempo scaduto: ripristina tutto
            clearInterval(timerBloccoLogin);
            btnLogin.disabled = false;
            btnLogin.style.opacity = "1";
            btnLogin.style.cursor = "pointer";
            errorDiv.classList.add("hidden");
            
            // Resetta i tentativi per dare una nuova chance
            tentativiLogin = 0;
            bloccoLoginFinoA = 0;
            localStorage.removeItem('tentativi_login');
            localStorage.removeItem('blocco_fino_a');
        } else {
            // Aggiorna i secondi visualizzati
            const secondiRimasti = Math.ceil((bloccoLoginFinoA - ora) / 1000);
            errorDiv.textContent = `Troppi tentativi falliti. Riprova tra ${secondiRimasti} secondi.`;
        }
    }, 1000);
}

// --- CARICAMENTO DATI DINAMICO ---
async function caricaTuttiIDati() {
    try {
        // Recuperiamo solo le portate. Le categorie le deduciamo dalle portate.
        const portateData = await fetch(`${urlProxy}?api_type=portate`).then(r => r.json());

        categorie = { "home": "Home" };
        prodottiPerCategoria = {};

        portateData.forEach(p => {
            if (p?.IDPortata && p.Descrizione) {
                const prod = { id: p.IDPortata, descrizione: p.Descrizione, prezzo: parseFloat(p.Prezzo), categoria: p.Categoria, disponibile: p.Disponibile, allergeni: p.Allergeni };
                
                // Determina categoria sicura (minuscolo)
                const catRaw = determinaCategoriaProdotto(prod);
                const catKey = catRaw.toLowerCase();
                const catLabel = p.Categoria || "Varie"; // Usa il nome originale dal DB come etichetta

                // Se non è home (gestita a parte) e non esiste ancora, aggiungila
                if (catKey !== 'home') {
                    if (!categorie[catKey]) {
                        categorie[catKey] = catLabel; // Mappa chiave -> Label visualizzata
                    }
                }

                (prodottiPerCategoria[catKey] ||= []).push(prod);
            }
        });

        assegnaColoriCategorie();
        popolaNavbarCategorie();
        mostraProdotti("home");
    } catch (err) { console.error(err); }
}

function mostraInterfacciaUtente(nome) {
    document.getElementById("user-name-display").innerText = nome.toUpperCase();
    if (privilegi == 1) document.getElementById("admin-link").classList.remove("hidden");
}

function determinaCategoriaProdotto(prodotto) {
    const descLower = prodotto.descrizione.toLowerCase();
    if (descLower === "coperto" || descLower === "asporto") return "home";
    // Se la categoria nel DB è vuota, mettila in varie
    return (prodotto.categoria) || "varie";
}

function assegnaColoriCategorie() {
    Object.keys(prodottiPerCategoria).forEach(catKey => {
        if (!assignedCategoryColors[catKey]) {
            assignedCategoryColors[catKey] = categoryColorPalette[colorIndex % categoryColorPalette.length];
            colorIndex++;
        }
    });
}

// --- RENDER SIDEBAR FLESSIBILE ---
function popolaNavbarCategorie() {
    dom.sidebarNav.innerHTML = "";
    
    // Recupera tutte le chiavi dal DB
    const availableKeys = Object.keys(categorie);
    
    // Ordina usando la lista customCategoryOrder come priorità
    const orderedKeys = availableKeys.sort((a, b) => {
        let indexA = customCategoryOrder.indexOf(a.toLowerCase());
        let indexB = customCategoryOrder.indexOf(b.toLowerCase());
        
        // Se non è nella lista, mettilo in fondo
        if (indexA === -1) indexA = 999;
        if (indexB === -1) indexB = 999;
        
        if (indexA !== indexB) return indexA - indexB;
        
        // Ordine alfabetico per quelle non in lista (es. nuove categorie impreviste)
        return categorie[a].localeCompare(categorie[b]);
    });

    orderedKeys.forEach(catKey => {
        const btn = document.createElement("button");
        btn.className = "nav-item";
        btn.dataset.cat = catKey;
        
        const colore = assignedCategoryColors[catKey] || '#ccc';
        btn.style.setProperty('--cat-accent', colore);
        
        // Usa la funzione intelligente per l'icona
        const iconClass = getCategoryIcon(catKey);
        
        // Nome visualizzato (con prima lettera maiuscola)
        let nomeCat = categorie[catKey];
        if (catKey === 'home') nomeCat = 'Home'; // Forza Home

        btn.innerHTML = `<i class="fa-solid ${iconClass}"></i> <span>${nomeCat}</span>`;
        btn.onclick = () => mostraProdotti(catKey);
        dom.sidebarNav.appendChild(btn);
    });
}

function mostraProdotti(catKey) {
    document.querySelectorAll(".nav-item").forEach(btn => {
        if (btn.dataset.cat === catKey) btn.classList.add("active"); else btn.classList.remove("active");
    });
    const nomeCat = categorie[catKey] || catKey;
    dom.titoloCategoria.textContent = nomeCat.charAt(0).toUpperCase() + nomeCat.slice(1);
    dom.searchInput.value = "";
    dom.portateContainer.scrollTop = 0;
    renderizzaGriglia(prodottiPerCategoria[catKey] || []);
}

function renderizzaGriglia(listaProdotti) {
    dom.portateContainer.innerHTML = "";
    if (!listaProdotti || listaProdotti.length === 0) {
        dom.portateContainer.innerHTML = '<p style="grid-column: 1/-1; text-align: center; color:#94a3b8;">Nessun prodotto trovato.</p>';
        dom.contaPiatti.textContent = `0 Piatti`;
        return;
    }

    listaProdotti.forEach((p, index) => {
        const card = document.createElement("div");
        card.className = "portata-card";
        card.setAttribute('data-original-index', index);
        if (p.disponibile == 0) card.classList.add("disabled");

        // Creiamo l'html degli allergeni solo se esistono nel database per questo piatto
        // Badge minimalista con evento onclick per il touch
        const allergeniHtml = p.allergeni 
            ? `<div class="card-allergens has-tooltip" data-tooltip="${p.allergeni}" onclick="mostraAllergeniTouch(event, '${p.descrizione.replace(/'/g, "\\'")}', '${p.allergeni}')">
                 <i class="fa-solid fa-triangle-exclamation"></i> Allergeni
               </div>` 
            : '';

        card.innerHTML = `
            <div class="card-top">
                <h4 class="portata-nome">${p.descrizione}</h4>
                <span class="card-cat-label">${p.categoria || 'Varie'}</span>
                ${allergeniHtml}
            </div>
            <div class="card-bottom">
                <span class="price portata-prezzo-box">€ ${p.prezzo.toFixed(2)}</span>
                <button class="btn-add"><i class="fa-solid fa-plus"></i></button>
            </div>
        `;
        card.onclick = () => aggiungiAlCarrello(p);
        dom.portateContainer.appendChild(card);
    });
    
    aggiornaVisualizzazioneProdotti();
}

// Funzione sicura per visualizzare gli allergeni su Touch e Desktop
function mostraAllergeniTouch(evento, nomePiatto, allergeni) {
    // Impedisce l'aggiunta al carrello
    evento.stopPropagation(); 
    
    // Ora usiamo 'info' per farla apparire azzurra con l'icona (i)
    showNotification(`<b>${nomePiatto}:</b> ${allergeni}`, 'info');
}
function filtraProdotti(query) {
    query = query.toLowerCase();
    let risultati = [];
    Object.values(prodottiPerCategoria).forEach(lista => {
        lista.forEach(p => { if (p.descrizione.toLowerCase().includes(query)) risultati.push(p); });
    });
    if (query === "") {
        const activeBtn = document.querySelector(".nav-item.active");
        if(activeBtn) mostraProdotti(activeBtn.dataset.cat);
    } else {
        dom.titoloCategoria.textContent = "Risultati Ricerca";
        renderizzaGriglia(risultati);
    }
}

// --- CARRELLO E SCONTRINO ---
function aggiungiAlCarrello(prodotto) {
    if (prodotto.disponibile == 0) return;
    const nome = prodotto.descrizione.toLowerCase();
    const itemsCart = Object.values(scontrino);
    if (nome === 'coperto' && itemsCart.some(i => i.descrizione.toLowerCase() === 'asporto')) {
        showNotification("Rimuovi 'Asporto' prima di aggiungere 'Coperto'", "error"); return;
    }
    if (nome === 'asporto' && itemsCart.some(i => i.descrizione.toLowerCase() === 'coperto')) {
        showNotification("Rimuovi 'Coperto' prima di aggiungere 'Asporto'", "error"); return;
    }

    let targetId = null;
    for (const key in scontrino) {
        if (scontrino[key].idPortataDB === prodotto.id && scontrino[key].nota === "") { 
            targetId = key; break; 
        }
    }

    if (targetId) { 
        scontrino[targetId].quantita++; 
    } else {
        targetId = `item-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
        scontrino[targetId] = { 
            idPortataDB: prodotto.id, descrizione: prodotto.descrizione, prezzo: prodotto.prezzo, 
            quantita: 1, categoria: determinaCategoriaProdotto(prodotto), itemId: targetId, nota: "" 
        };
    }
    aggiornaScontrino(targetId);
}

function aggiornaScontrino(activeItemId = null, effectType = 'add') {
    dom.cartContainer.innerHTML = "";
    let total = 0;
    const items = Object.values(scontrino);

    if (items.length === 0) {
        dom.cartContainer.innerHTML = `<div class="empty-cart"><i class="fa-solid fa-bag-shopping"></i><p>Carrello Vuoto</p></div>`;
        dom.totaleElement.textContent = "€ 0.00";
        dom.salvaBtn.disabled = true;
        aggiornaVisualizzazioneProdotti();
        return;
    }

    dom.salvaBtn.disabled = false;
    
    // Ordinamento (invariato)
    items.sort((a, b) => {
        const catA = (a.categoria || "varie").toLowerCase();
        const catB = (b.categoria || "varie").toLowerCase();
        let idxA = customCategoryOrder.indexOf(catA);
        let idxB = customCategoryOrder.indexOf(catB);
        if (idxA === -1) idxA = 999;
        if (idxB === -1) idxB = 999;
        if (idxA !== idxB) return idxA - idxB;
        return a.descrizione.localeCompare(b.descrizione);
    });

    let ultimaCategoria = null;
    items.forEach(item => {
        total += item.quantita * item.prezzo;
        const catKey = (item.categoria || "ALTRO").toLowerCase();
        const catNomeVisualizzato = (item.categoria || "ALTRO").toUpperCase();

        if (catNomeVisualizzato !== ultimaCategoria) {
            const catHeader = document.createElement("div");
            catHeader.className = "scontrino-category-group";
            const coloreCategoria = assignedCategoryColors[catKey] || '#64748b';
            catHeader.style.setProperty('--cat-accent', coloreCategoria);
            const iconClass = getCategoryIcon(catKey);
            catHeader.innerHTML = `<i class="fa-solid ${iconClass}"></i> ${catNomeVisualizzato}`;
            dom.cartContainer.appendChild(catHeader);
            ultimaCategoria = catNomeVisualizzato;
        }

        const el = document.createElement("div");
        el.className = "cart-item";
        el.setAttribute('data-item-id', item.itemId);
        
        // --- LOGICA FLASH AGGIORNATA ---
        if (activeItemId === item.itemId) {
            if (effectType === 'remove') {
                el.classList.add('just-removed'); // Flash Rosso
            } else {
                el.classList.add('just-added');   // Flash Verde
            }
        }

        el.innerHTML = `
            <div class="cart-item-info" onclick="apriPopupNoteRiga('${item.itemId}')" style="cursor:pointer">
                <span class="cart-item-name">${item.descrizione} ${item.nota ? '<i class="fa-solid fa-note-sticky" style="color:#f59e0b; margin-left:5px;"></i>' : ''}</span>
                <span class="cart-item-meta">€ ${item.prezzo.toFixed(2)} cad.</span>
                ${item.nota ? `<div style="font-size:0.75rem; color:#f59e0b; font-style:italic;">${item.nota}</div>` : ''}
            </div>
            <div class="cart-item-controls">
                <button class="btn-qty-mini" onclick="modificaQuantita('${item.itemId}', -1)">-</button>
                <span class="qty-val">${item.quantita}</span>
                <button class="btn-qty-mini" onclick="modificaQuantita('${item.itemId}', 1)">+</button>
            </div>
        `;
        dom.cartContainer.appendChild(el);
    });

    dom.totaleElement.textContent = `€ ${total.toFixed(2)}`;
    aggiornaVisualizzazioneProdotti();

    if (activeItemId) {
        setTimeout(() => {
            const activeElement = dom.cartContainer.querySelector(`[data-item-id="${activeItemId}"]`);
            if (activeElement) {
                // Non scrolliamo se stiamo rimuovendo, è fastidioso, scrolliamo solo se aggiungiamo o modifichiamo
                if (effectType !== 'remove') {
                    activeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                // Rimuoviamo entrambe le classi per sicurezza
                setTimeout(() => activeElement.classList.remove('just-added', 'just-removed'), 2000); 
            }
        }, 50);
    }
}

function modificaQuantita(itemId, delta) {
    if (scontrino[itemId]) {
        scontrino[itemId].quantita += delta;
        
        if (scontrino[itemId].quantita <= 0) {
            delete scontrino[itemId];
            // Se l'elemento è cancellato, non passiamo ID perché non esiste più da flashare
            aggiornaScontrino(null); 
        } else {
            // Se delta è negativo (-1), passiamo 'remove', altrimenti 'add'
            const effect = delta < 0 ? 'remove' : 'add';
            aggiornaScontrino(itemId, effect);
        }
    }
}

function resetScontrino() { scontrino = {}; dom.clienteInput.value = ""; aggiornaScontrino(); mostraProdotti("home"); showNotification("Scontrino resettato", "success"); }

function gestisciSalvataggioOrdine() {
    const cliente = dom.clienteInput.value.trim();
    if (!cliente) {
        showNotification("Inserisci il nome del cliente!", "error");
        dom.clienteInput.focus();
        dom.clienteInput.parentElement.style.border = "1px solid #ef4444";
        dom.clienteInput.addEventListener('input', function() { this.parentElement.style.border = ""; }, { once: true });
        return;
    }
    dom.clienteInput.parentElement.style.border = "";
    popupConferma(`Salvare l'ordine per ${cliente}?`, inviaOrdine);
}

function inviaOrdine() {
    const cliente = dom.clienteInput.value.trim();
    const portate = Object.values(scontrino).map(i => ({ 
        idPortata: i.idPortataDB, 
        descrizione: i.descrizione, 
        quantita: i.quantita, 
        prezzo: i.prezzo, 
        nota: i.nota 
    }));
    const operatoreData = JSON.parse(sessionStorage.getItem('operatore'));

    fetch(urlProxy, {
        method: "POST", 
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
            cliente, 
            portate, 
            operatore: operatoreData ? operatoreData.username : null 
        })
    })
    .then(r => r.json())
    .then(data => {
        if (data.success) { 
            showNotification(`Ordine #${data.idOrdine} salvato`, "success"); 
            
            // Svuota lo scontrino
            scontrino = {}; 
            dom.clienteInput.value = ""; 
            aggiornaScontrino();
            
            // Ritorna alla categoria Home automaticamente
            mostraProdotti("home");
        }
        else showNotification("Errore: " + data.error, "error");
    })
    .catch(err => showNotification("Errore: " + err.message, "error"));
}

function apriPopupNoteRiga(id) { 
    currentNoteId = id; 
    const textArea = document.getElementById("note-text");
    // Recupera nota esistente
    textArea.value = scontrino[id].nota || ""; 
    
    // Funzione interna per rigenerare le chips in base al testo attuale
    const renderChips = () => {
        const container = document.getElementById("quick-notes-grid");
        container.innerHTML = ""; 

        // Analizziamo il testo attuale: dividiamo per virgola, puliamo spazi
        const currentText = textArea.value.trim();
        // Creiamo un array delle note attuali (tutto minuscolo per confronto facile)
        // Esempio: "No Cipolla, Ben Cotto" -> ["no cipolla", "ben cotto"]
        const currentNotesArray = currentText 
            ? currentText.split(',').map(s => s.trim().toLowerCase()) 
            : [];

        predefinedNotesList.forEach(noteLabel => {
            const chip = document.createElement("button");
            // Controlliamo se questa nota è già presente nel testo
            const isActive = currentNotesArray.includes(noteLabel.toLowerCase());

            if (isActive) {
                // STATO ATTIVO: Icona Meno, Classe Active
                chip.className = "note-chip active";
                chip.innerHTML = `<i class="fa-solid fa-minus"></i> ${noteLabel}`;
            } else {
                // STATO INATTIVO: Icona Più
                chip.className = "note-chip";
                chip.innerHTML = `<i class="fa-solid fa-plus"></i> ${noteLabel}`;
            }
            
            chip.onclick = () => {
                let parts = textArea.value.split(',').map(s => s.trim()).filter(s => s.length > 0);
                
                if (isActive) {
                    // RIMUOVI: Filtra via la nota cliccata (case insensitive)
                    parts = parts.filter(p => p.toLowerCase() !== noteLabel.toLowerCase());
                } else {
                    // AGGIUNGI: Pusha la nuova nota
                    parts.push(noteLabel);
                }

                // Ricostruisci la stringa unendo con virgola e spazio
                textArea.value = parts.join(', ');
                
                // Rigenera le chips per aggiornare icone e colori
                renderChips();
                textArea.focus();
            };

            container.appendChild(chip);
        });
    };

    // Primo render all'apertura
    renderChips();

    // Aggiungiamo un listener alla textarea: se l'utente scrive a mano, le chips devono aggiornarsi
    textArea.oninput = renderChips;

    dom.popupNote.classList.remove("hidden"); 
    setTimeout(() => textArea.focus(), 100);
}

function chiudiPopupNote() { dom.popupNote.classList.add("hidden"); currentNoteId = null; }
function salvaNote() { if (currentNoteId && scontrino[currentNoteId]) { scontrino[currentNoteId].nota = document.getElementById("note-text").value.trim(); aggiornaScontrino(); showNotification("Nota salvata", "success"); } chiudiPopupNote(); }

function popupConferma(msg, callback) {
    document.getElementById("popup-text").textContent = msg; document.getElementById("popup").classList.remove("hidden");
    const closePopup = () => { document.getElementById("popup").classList.add("hidden"); document.removeEventListener("click", outsideClickListener); };
    const outsideClickListener = (e) => { if (!e.target.closest(".popup-content")) closePopup(); };
    setTimeout(() => document.addEventListener("click", outsideClickListener), 50);
    document.getElementById("popup-confirm").onclick = () => { closePopup(); callback(); };
    document.getElementById("popup-cancel").onclick = closePopup;
}

function showNotification(msg, type = 'success') {
    const esistente = document.querySelector('.toast-notification');
    if (esistente) esistente.remove();
    
    const div = document.createElement("div");
    div.className = "toast-notification";
    
    // Determina il colore e l'icona in base al tipo
    let bgColor = 'var(--success)';
    let iconHtml = '<i class="fa-solid fa-circle-check"></i>';
    
    if (type === 'error') {
        bgColor = 'var(--danger)';
        iconHtml = '<i class="fa-solid fa-circle-exclamation"></i>';
    } else if (type === 'info') {
        bgColor = 'var(--accent-blue)'; // L'azzurro del tuo tema
        iconHtml = '<i class="fa-solid fa-circle-info"></i>';
    } else if (type === 'warning') {
        bgColor = 'var(--accent-orange)';
        iconHtml = '<i class="fa-solid fa-triangle-exclamation"></i>';
    }

    div.style.cssText = `position: fixed; bottom: 30px; left: 50%; transform: translateX(-50%); background: ${bgColor}; color: white; padding: 12px 30px; border-radius: 30px; box-shadow: 0 10px 25px rgba(0,0,0,0.2); font-size: 1rem; font-weight: 600; z-index: 999999; animation: slideUpCenter 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275); display: flex; align-items: center; gap: 10px; pointer-events: none;`;
    div.innerHTML = `${iconHtml} <span>${msg}</span>`;
    
    document.body.appendChild(div);
    setTimeout(() => { 
        div.style.opacity = "0"; 
        div.style.transform = "translate(-50%, 20px)"; 
        setTimeout(() => div.remove(), 400); 
    }, 4000); // Aumentato a 4 secondi per dare tempo di leggere gli allergeni
}

// --- FUNZIONI APPLICAZIONE GRAFICA ---
function initPreferenzeUI() {
    const prefsBtn = document.getElementById("preferenze-btn");
    const closePrefsBtn = document.getElementById("close-prefs-btn");
    const prefsOverlay = document.getElementById("prefs-overlay");
    const prefsSidebar = document.getElementById("prefs-sidebar");
    if(prefsBtn) prefsBtn.onclick = () => { prefsSidebar.classList.add("open"); prefsOverlay.classList.remove("hidden"); };
    const chiudi = () => { prefsSidebar.classList.remove("open"); prefsOverlay.classList.add("hidden"); };
    if(closePrefsBtn) closePrefsBtn.onclick = chiudi;
    if(prefsOverlay) prefsOverlay.onclick = chiudi;

    const themeSelect = document.getElementById("theme-select");
    if(themeSelect) {
        themeSelect.addEventListener("change", (e) => applicaTema(e.target.value));
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => { if (themeSelect.value === 'system') applicaTema('system'); });
    }
    const customColorPicker = document.getElementById("custom-color-picker");
    if(customColorPicker) {
        customColorPicker.addEventListener("input", (e) => cambiaColore(e.target.value));
    }
    initDropdowns(); 
}

function initDropdowns() {
    const trigger = document.getElementById("col-dropdown-trigger");
    const menu = document.getElementById("col-dropdown-menu");
    if(trigger && menu) {
        trigger.addEventListener("click", (e) => { e.stopPropagation(); menu.classList.toggle("show"); trigger.classList.toggle("open"); });
        document.addEventListener("click", (e) => { if (!e.target.closest("#col-dropdown")) { menu.classList.remove("show"); trigger.classList.remove("open"); } });
        menu.querySelectorAll(".dropdown-option").forEach(opt => {
            opt.addEventListener("click", () => {
                applicaColonne(opt.getAttribute("data-value")); menu.classList.remove("show"); trigger.classList.remove("open");
            });
        });
    }
}

function applicaTema(tema) {
    if (tema === 'system') {
        if (window.matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.setAttribute('data-theme', 'dark');
        else document.documentElement.removeAttribute('data-theme');
    } else if (tema === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    
    document.getElementById('theme-dark').checked = (tema === 'dark');
    document.getElementById('theme-light').checked = (tema === 'light');
    if (document.getElementById('theme-system')) document.getElementById('theme-system').checked = (tema === 'system');
    setPref("theme_pref", tema);
}

function cambiaColore(colore) {
    const root = document.documentElement;
    root.style.setProperty('--accent-color', colore);
    root.style.setProperty('--accent-orange', colore.toUpperCase() === '#1E293B' ? '#F59E0B' : colore);
    const picker = document.getElementById('custom-color-picker');
    if(picker && colore.toUpperCase() !== '#1E293B') picker.value = colore;
    setPref("accent", colore);
}

function applicaDimensioneTesto(val) {
    document.documentElement.style.setProperty('--app-font-size', `${val}px`);
    document.getElementById('font-size-value').innerText = `${val}px`;
    setPref("fontSize", val);
}

function applicaLayout(mode) {
    const container = document.getElementById("portate-container");
    if (!container) return;
    if (mode === 'list') container.classList.add('view-list');
    else container.classList.remove('view-list');
    setPref("layout", mode);
}

function applicaDensita(mode) {
    if (mode === 'compact') document.body.classList.add('view-compact');
    else document.body.classList.remove('view-compact');
    setPref("density", mode);
}

function regolaLarghezza(target, val) {
    if(target === 'sidebar') {
        document.documentElement.style.setProperty('--sidebar-width', `${val}px`);
        document.getElementById('sidebar-width-val').innerText = `${val}px`;
        setPref("sidebar_w", val);
    } else if (target === 'cart') {
        document.documentElement.style.setProperty('--cart-width', `${val}px`);
        document.getElementById('cart-width-val').innerText = `${val}px`;
        setPref("cart_w", val);
    }
}

function applicaColonne(val) {
    const container = document.getElementById("portate-container");
    if (!container) return;
    if (val === 'auto') container.style.gridTemplateColumns = "repeat(auto-fill, minmax(280px, 1fr))"; 
    else container.style.gridTemplateColumns = `repeat(${val}, 1fr)`;
    aggiornaUIDropdown('col-dropdown', val);
    setPref("columns", val);
}

function regolaSpaziaturaSidebar(val) {
    document.documentElement.style.setProperty('--sidebar-gap', `${val}px`);
    document.getElementById('sidebar-gap-val').innerText = `${val}px`;
    setPref("sidebar_gap", val);
}

function applicaOrdinamento(mode) { 
    currentSortMode = mode; aggiornaVisualizzazioneProdotti(); setPref("sort", mode); 
}
function applicaFiltroGiacenza(mode) { 
    currentStockMode = mode; aggiornaVisualizzazioneProdotti(); setPref("stock", mode); 
}

function aggiornaVisualizzazioneProdotti() {
    const container = document.getElementById("portate-container");
    if (!container) return;
    const itemsCart = Object.values(scontrino);
    const haCoperto = itemsCart.some(i => i.descrizione.toLowerCase() === 'coperto');
    const haAsporto = itemsCart.some(i => i.descrizione.toLowerCase() === 'asporto');
    let items = Array.from(container.children);
    let visibleCount = 0;

    items.forEach(item => {
        if (!item.classList.contains('disabled')) { item.style.opacity = "1"; item.style.pointerEvents = "auto"; item.style.filter = "none"; }
        const nomePiatto = item.querySelector('.portata-nome').innerText.toLowerCase();
        if ((nomePiatto === 'asporto' && haCoperto) || (nomePiatto === 'coperto' && haAsporto)) { item.style.opacity = "0.4"; item.style.pointerEvents = "none"; item.style.filter = "grayscale(100%)"; }
        const isNotAvailable = item.classList.contains('disabled');
        if (currentStockMode === 'available' && isNotAvailable) { item.style.display = 'none'; } else { item.style.display = 'flex'; visibleCount++; }
    });
    dom.contaPiatti.textContent = `${visibleCount} Piatti`;
    items.sort((a, b) => {
        const nomeA = a.querySelector('.portata-nome').innerText.toLowerCase();
        const nomeB = b.querySelector('.portata-nome').innerText.toLowerCase();
        const priceA = parseFloat(a.querySelector('.portata-prezzo-box').innerText.replace('€', '').trim()) || 0;
        const priceB = parseFloat(b.querySelector('.portata-prezzo-box').innerText.replace('€', '').trim()) || 0;
        const indexA = parseInt(a.getAttribute('data-original-index'));
        const indexB = parseInt(b.getAttribute('data-original-index'));
        switch (currentSortMode) {
            case 'name': return nomeA.localeCompare(nomeB);
            case 'price_asc': return priceA - priceB;
            case 'price_desc': return priceB - priceA;
            case 'index': default: return indexA - indexB;
        }
    });
    items.forEach(item => container.appendChild(item));
}

function aggiornaRadioUI(name, value) { const radio = document.querySelector(`input[name="${name}"][value="${value}"]`); if(radio) radio.checked = true; }
function aggiornaUIDropdown(id, val) {
    const label = document.getElementById(id + "-label");
    const menu = document.getElementById(id + "-menu");
    if(!menu || !label) return;
    menu.querySelectorAll('.dropdown-option').forEach(opt => {
        if (opt.getAttribute('data-value') === val) { opt.classList.add('selected'); label.textContent = opt.querySelector('span').textContent; }
        else opt.classList.remove('selected');
    });
}

function resetAspetto() { const auto = document.getElementById('theme-system'); if(auto) auto.checked = true; applicaTema('system'); cambiaColore('#1E293B'); }
function resetVisualizzazione() { applicaLayout("grid"); applicaColonne("auto"); applicaDensita("normal"); }
function resetDimensioni() { regolaLarghezza('sidebar', 260); regolaLarghezza('cart', 380); regolaSpaziaturaSidebar(10); if(document.getElementById("range-sidebar")) document.getElementById("range-sidebar").value = 260; if(document.getElementById("range-cart")) document.getElementById("range-cart").value = 380; if(document.getElementById("range-sidebar-gap")) document.getElementById("range-sidebar-gap").value = 10; }
function resetTesto() { applicaDimensioneTesto(16); if(document.getElementById("font-size-range")) document.getElementById("font-size-range").value = 16; }
function resetFiltri() { applicaOrdinamento("index"); applicaFiltroGiacenza("all"); }

// --- ELECTRON UPDATE ---
document.addEventListener("DOMContentLoaded", () => {

    /* ==========================================================================
       SISTEMA DI AGGIORNAMENTO UNIVERSALE (HYBRID: LOCAL + REMOTE)
       ========================================================================== */
    const versionDisplay = document.getElementById('app-version');
    const popupUpdate = document.getElementById('popup-update');
    const updateTitle = document.getElementById('update-title');
    const updateVersionText = document.getElementById('update-version-text');
    const updateNotesText = document.getElementById('update-notes-text');
    const updateConfirmBtn = document.getElementById('update-confirm');
    const updateCancelBtn = document.getElementById('update-cancel-btn');

    // 1. CONFIGURAZIONE
    const CURRENT_VERSION = '1.2.3'; 
    const VERSION_CHECK_URL = 'https://mtbg.altervista.org/sagra/updates/check_version.php'; 

    // 2. NOTE DI RILASCIO LOCALI (Per la versione attuale installata)
    const CURRENT_RELEASE_NOTES_HTML = `
    <ul>
        <<li><b>Opzione Codice Sconto:</b> Inserita la possibilità di inserire un codice sconto.</li>
        <li><b>Lista Allergeni:</b> Da ora è possibile visualizzare la lista allergeni di ciascun piatto.</li>
        <li><b>Data/Ora Attuale:</b> Inserita la data e l'ora attuale in basso nelle pagine.</li>
        <li><b>Sicurezza Informatica:</b> Inserito un blocco per 30 secondi nel caso di 5 tentativi di password errate.</li>
        <li>Miglioramenti generali e correzione di bug.</li>
    </ul>
    `;

    // Stato
    let latestReleaseData = null;
    let isUpdateAvailable = false;
    let isElectron = false;
    let ipcRenderer = null;

    // Imposta versione nel footer
    if(versionDisplay) {
        versionDisplay.setAttribute('data-version', CURRENT_VERSION);
        versionDisplay.innerText = `v. ${CURRENT_VERSION}`;
    }

    // --- RILEVAMENTO PIATTAFORMA ---
    try {
        if (typeof require !== 'undefined') {
            const electron = require('electron');
            ipcRenderer = electron.ipcRenderer;
            isElectron = true;
        }
    } catch (e) { isElectron = false; }

    const isAndroid = /android/i.test(navigator.userAgent);

    // --- FUNZIONE: MOSTRA POPUP ---
    const showPopup = (mode) => {
        // mode: 'update' (nuova versione trovata) oppure 'info' (clic utente su footer)
        
        if (mode === 'update' && latestReleaseData) {
            // SCENARIO 1: NUOVO AGGIORNAMENTO DISPONIBILE
            updateTitle.innerText = "Nuova Versione Disponibile!";
            updateTitle.style.color = "var(--accent-orange)";
            updateVersionText.innerText = `Versione in arrivo: v.${latestReleaseData.version}`;
            
            // Note dal JSON remoto (gestisce sia HTML inline che \n)
            let notesHtml = latestReleaseData.notes;
            if (!notesHtml.includes('<')) {
                notesHtml = notesHtml.replace(/\n/g, '<br>');
            }
            updateNotesText.innerHTML = notesHtml;
            
            updateConfirmBtn.style.display = "block";
            updateConfirmBtn.disabled = false;
            updateConfirmBtn.style.opacity = "1";
            updateConfirmBtn.style.background = "var(--success)";
            updateCancelBtn.innerText = "Più tardi";

            // Azione Bottone
            if (isElectron) {
                updateConfirmBtn.innerText = "AGGIORNA e RIAVVIA";
                updateConfirmBtn.onclick = () => {
                    // Se l'URL exe è nel JSON usiamo quello, altrimenti logica standard electron
                    if(latestReleaseData.exeUrl) window.open(latestReleaseData.exeUrl, '_blank');
                    else ipcRenderer.send('install-update-now');
                };
            } else {
                updateConfirmBtn.innerText = "SCARICA";
                updateConfirmBtn.onclick = () => window.open(latestReleaseData.apkUrl, '_blank');
            }

        } else {
            // SCENARIO 2: INFO VERSIONE CORRENTE (Nessun update o clic manuale)
            updateTitle.innerText = "Informazioni Software";
            updateTitle.style.color = "var(--text-primary)";
            updateVersionText.innerText = `Versione installata: ${CURRENT_VERSION}`;
            
            // Qui usiamo la TUA costante HTML locale
            updateNotesText.innerHTML = CURRENT_RELEASE_NOTES_HTML;
            
            updateConfirmBtn.style.display = "none";
            updateCancelBtn.innerText = "Chiudi";
        }

        popupUpdate.classList.remove('hidden');
    };

    // --- LOGICA DI CONTROLLO AGGIORNAMENTI ---
    const compareVersions = (v1, v2) => {
        const p1 = v1.split('.').map(Number);
        const p2 = v2.split('.').map(Number);
        for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
            const n1 = p1[i] || 0; const n2 = p2[i] || 0;
            if (n1 > n2) return 1; if (n2 > n1) return -1;
        }
        return 0;
    };

    const checkUpdates = async () => {
        // Se siamo su Electron, usiamo il suo sistema nativo se disponibile, 
        // altrimenti fallback su JSON per avere le note
        if (isElectron) {
            ipcRenderer.on('update-notify', (event, data) => {
                isUpdateAvailable = true;
                // Adattiamo i dati di Electron al nostro formato oggetto
                latestReleaseData = {
                    version: data.version,
                    date: new Date().toLocaleDateString(),
                    notes: data.notes || "Aggiornamento automatico rilevato.",
                    exeUrl: null // Electron gestisce il download internamente di solito
                };
                if(versionDisplay) {
                    versionDisplay.classList.add('update-available');
                    versionDisplay.innerText = `Aggiornamento v.${data.version} disponibile`;
                }
            });
            // Ascoltiamo eventi download electron
            ipcRenderer.on('update-progress', (e, p) => { 
                if(!popupUpdate.classList.contains('hidden')) {
                    updateConfirmBtn.disabled = true; 
                    updateConfirmBtn.innerText = `Scaricamento: ${Math.round(p)}%...`; 
                }
            });
            ipcRenderer.on('update-ready', () => { 
                if(!popupUpdate.classList.contains('hidden')) {
                    updateConfirmBtn.disabled = false; 
                    updateConfirmBtn.innerText = "RIAVVIA ORA"; 
                    updateConfirmBtn.onclick = () => ipcRenderer.send('install-update-now');
                }
            });
        }

        // Controllo JSON (Web/Android o Electron custom)
        try {
            const res = await fetch(`${VERSION_CHECK_URL}?t=${Date.now()}`);
            if (!res.ok) return;
            const data = await res.json();
            
            // Prendiamo la release più recente dall'array
            const latest = data.releases && data.releases.length > 0 ? data.releases[0] : null;

            if (latest && compareVersions(latest.version, CURRENT_VERSION) > 0) {
                latestReleaseData = latest;
                isUpdateAvailable = true;
                if(versionDisplay) {
                    versionDisplay.classList.add('update-available');
                    versionDisplay.innerText = `Aggiornamento v.${latest.version} disponibile`;
                }
                // Opzionale: Mostra popup subito
                // showPopup('update'); 
            }
        } catch (e) { console.warn("Check version manuale fallito", e); }
    };

    // --- EVENT LISTENERS ---
    if (versionDisplay) {
        versionDisplay.addEventListener('click', () => {
            if (isUpdateAvailable) {
                showPopup('update');
            } else {
                showPopup('info');
            }
        });
    }

    if (updateCancelBtn) {
        updateCancelBtn.addEventListener('click', () => popupUpdate.classList.add('hidden'));
    }

    // Avvia controllo
    checkUpdates();
});

// --- OROLOGIO LIVE SIDEBAR ---
function initSidebarClock() {
    const clockEl = document.getElementById('sidebar-clock-pagamenti');
    if (!clockEl) return;
    
    function updateClock() {
        const now = new Date();
        const options = { 
            day: '2-digit', month: '2-digit', year: 'numeric', 
            hour: '2-digit', minute: '2-digit', second: '2-digit' 
        };
        // Formatta e sostituisce la virgola standard con un trattino per un look più pulito
        clockEl.textContent = now.toLocaleDateString('it-IT', options).replace(',', ' -');
    }
    
    setInterval(updateClock, 1000);
    updateClock(); // Esecuzione immediata per non attendere il primo secondo
}