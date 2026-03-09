/* =========================================
   SCRIPT PAGAMENTI - SECURE & SERVER-FIRST
   ========================================= */

const NOME_PAGINA = 'pagamenti';
const urlProxy = "https://mtbg.altervista.org/sagra/proxy.php";
const urlRecupero = "https://mtbg.altervista.org/sagra/api_recupera_preferenze.php";

let isLoadingPreferences = false;
let privilegi = 0;
let currentTabMode = 'todo'; 
let ordersInterval = null; // Variabile per gestire il loop di aggiornamento

// --- INIT PAGINA ---
document.addEventListener('DOMContentLoaded', () => {
    initPreferenzeUI();

    if (bloccoLoginFinoA > Date.now()) {
        attivaBloccoUI();
    }
    
    // Assicuriamoci che il contenitore sia vuoto all'avvio
    const container = document.getElementById('ordersContainer');
    if(container) container.innerHTML = '';

    // 1. Controllo Sessione
    const sessioneSalvata = sessionStorage.getItem('operatore');
    if (sessioneSalvata) {
        const op = JSON.parse(sessioneSalvata);
        document.getElementById("login-overlay").classList.add("hidden");
        privilegi = op.privilegi || 0; 
        mostraInterfacciaUtente(op.nome);
        
        // SERVER-FIRST: Scarica preferenze fresche dal DB
        forzaAggiornamentoPreferenze(op.username);

        // SECURITY: Avvia il caricamento dati SOLO se l'utente è loggato
        startOrderPolling();
    } else {
        // Nessun utente: Carica default preferenze e NON carica dati
        caricaPreferenzeUI(null);
    }

    // 2. Listeners Base
    const btnLogin = document.getElementById("btn-esegui-login");
    if(btnLogin) btnLogin.onclick = tentaLogin;
    
    document.getElementById("login-password").addEventListener("keypress", (e) => {
        if (e.key === "Enter") tentaLogin();
    });

    document.getElementById("logout-btn").onclick = eseguiLogoutCompleto;

    // 3. Date Picker Logic
    const dateInput = document.getElementById('data-ricerca');
    if (dateInput) {
        const today = new Date();
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, '0');
        const dd = String(today.getDate()).padStart(2, '0');
        dateInput.value = `${yyyy}-${mm}-${dd}`;
        dateInput.max = `${yyyy}-${mm}-${dd}`;
        dateInput.addEventListener('change', fetchOrders);
    }

    // 4. Delegazione Eventi per la lista ordini
    const ordersContainer = document.getElementById('ordersContainer');
    if(ordersContainer) {
        ordersContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('button');
            if (!btn) return;
            const action = btn.getAttribute('data-action');
            const orderId = btn.getAttribute('data-order-id');

            if (action === 'paga') popupPagamento(orderId);
            else if (action === 'dettagli') showOrderDetails(orderId);
            else if (action === 'stampa') stampaDettagliOrdine(orderId);
            else if (action === 'annulla') popupConfermaAnnullamento(orderId);
        });
    }

    initSidebarClock();
});

// --- FUNZIONE DI SICUREZZA PER AVVIO DATI ---
function startOrderPolling() {
    // Esegue subito la prima chiamata
    fetchOrders();
    
    // Pulisce eventuali intervalli precedenti per evitare duplicati
    if (ordersInterval) clearInterval(ordersInterval);
    
    // Avvia il loop ogni 3 secondi
    ordersInterval = setInterval(fetchOrders, 3000);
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
        console.error("Sync error:", e);
        caricaPreferenzeUI(null);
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

        let layout = val('layout', 'layout', 'grid');
        if (layout === 'auto' || !isNaN(layout)) layout = 'grid'; 
        applicaLayout(layout);
        aggiornaRadioUI("layout_mode", layout);

        const cols = val('colonne', 'columns', 'auto');
        applicaColonne(cols);
        aggiornaRadioUI("layout_cols", cols);

        const density = val('densita', 'density', 'normal');
        applicaDensita(density);
        aggiornaRadioUI("density_mode", density);

        const font = val('fontSize', 'fontSize', 16);
        applicaDimensioneTesto(font);
        if (document.getElementById("font-size-range")) document.getElementById("font-size-range").value = font;

        const sbW = val('sidebarW', 'sidebar_w', '260');
        const gap = val('sidebarGap', 'sidebar_gap', '10');
        regolaLarghezza('sidebar', sbW);
        regolaSpaziaturaSidebar(gap);
        if (document.getElementById("range-sidebar")) document.getElementById("range-sidebar").value = sbW;
        if (document.getElementById("range-sidebar-gap")) document.getElementById("range-sidebar-gap").value = gap;

    } finally {
        isLoadingPreferences = false;
    }
}

// --- UTILS SALVATAGGIO ---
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
    } catch (err) { console.error("Save Error", err); }
}

function eseguiLogoutCompleto() {
    // 1. Ferma il loop di aggiornamento dati
    if (ordersInterval) clearInterval(ordersInterval);
    
    // 2. Svuota il contenitore dati per sicurezza visiva immediata
    const container = document.getElementById('ordersContainer');
    if(container) container.innerHTML = '';

    // 3. Pulisce la sessione
    sessionStorage.clear();

    // 4. Pulisce cache locale
    const prefix = ['cassa_', 'pagamenti_', 'admin_', 'sagra_'];
    Object.keys(localStorage).forEach(key => {
        if (prefix.some(p => key.startsWith(p))) localStorage.removeItem(key);
    });

    // 5. Ricarica
    window.location.reload(); 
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

function mostraInterfacciaUtente(nome) {
    const userDisplay = document.getElementById("user-name-display");
    if(userDisplay) userDisplay.innerText = nome.toUpperCase();
    if (privilegi == 1) {
        const adminLink = document.getElementById("admin-link");
        if(adminLink) adminLink.classList.remove("hidden");
    }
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

    const customColorPicker = document.getElementById("custom-color-picker");
    if(customColorPicker) customColorPicker.addEventListener("input", (e) => cambiaColore(e.target.value));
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

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
    if(document.getElementById('theme-system') && document.getElementById('theme-system').checked) applicaTema('system');
});

function cambiaColore(colore) {
    const root = document.documentElement;
    root.style.setProperty('--accent-color', colore);
    root.style.setProperty('--accent-orange', colore.toUpperCase() === '#1E293B' ? '#F59E0B' : colore);
    const picker = document.getElementById('custom-color-picker');
    if(picker && colore.toUpperCase() !== '#1E293B') picker.value = colore;
    setPref("accent", colore);
}

function resetAspetto() { const auto = document.getElementById('theme-system'); if(auto) auto.checked = true; applicaTema('system'); cambiaColore('#1E293B'); }
function aggiornaRadioUI(name, value) { const radio = document.querySelector(`input[name="${name}"][value="${value}"]`); if(radio) radio.checked = true; }

function applicaLayout(mode) {
    const container = document.getElementById("ordersContainer");
    if (!container) return;
    if (mode === 'auto' || !isNaN(mode)) { applicaColonne(mode); return; }
    if (mode === 'list') container.classList.add('view-list'); else container.classList.remove('view-list');
    setPref("layout", mode);
}

function resetVisualizzazione() {
    const radioAuto = document.querySelector('input[name="layout_cols"][value="auto"]'); if (radioAuto) radioAuto.checked = true; applicaLayout('auto');
    const densityNormal = document.getElementById('density-normal'); if (densityNormal) densityNormal.checked = true; applicaDensita('normal');
}

function applicaDensita(mode) {
    if (mode === 'compact') document.body.classList.add('view-compact'); else document.body.classList.remove('view-compact');
    setPref("density", mode);
}

function regolaLarghezza(target, val) {
    if(target === 'sidebar') {
        document.documentElement.style.setProperty('--sidebar-width', `${val}px`);
        const display = document.getElementById('sidebar-width-val'); if(display) display.innerText = `${val}px`;
        setPref("sidebar_w", val);
    } 
}

function regolaSpaziaturaSidebar(val) {
    document.documentElement.style.setProperty('--sidebar-gap', `${val}px`);
    const display = document.getElementById('sidebar-gap-val'); if(display) display.innerText = `${val}px`;
    setPref("sidebar_gap", val);
}

function resetDimensioni() {
    regolaLarghezza('sidebar', 260); const r1 = document.getElementById('range-sidebar'); if(r1) r1.value = 260;
    regolaSpaziaturaSidebar(10); const r2 = document.getElementById('range-sidebar-gap'); if(r2) r2.value = 10;
}

function applicaDimensioneTesto(val) {
    document.documentElement.style.setProperty('--app-font-size', `${val}px`);
    const display = document.getElementById('font-size-value'); if(display) display.innerText = `${val}px`;
    setPref("fontSize", val);
}

function resetTesto() { applicaDimensioneTesto(16); const r = document.getElementById('font-size-range'); if(r) r.value = 16; }

function applicaColonne(val) {
    const container = document.getElementById("ordersContainer");
    if (!container) return;
    if (val === 'auto') container.style.gridTemplateColumns = "repeat(auto-fill, minmax(280px, 1fr))"; 
    else container.style.gridTemplateColumns = `repeat(${val}, 1fr)`;
    aggiornaRadioUI('layout_cols', val);
    setPref("columns", val);
}

// --- LOGICA ORDINI ---
function switchTab(mode) {
    currentTabMode = mode;
    const navTodo = document.getElementById('nav-todo'); const navDone = document.getElementById('nav-done');
    if(navTodo) navTodo.classList.remove('active'); if(navDone) navDone.classList.remove('active');
    const activeNav = document.getElementById(`nav-${mode}`); if(activeNav) activeNav.classList.add('active');
    const pageTitle = document.getElementById('page-title'); if(pageTitle) pageTitle.innerText = (mode === 'todo') ? 'Ordini Da Pagare' : 'Storico Pagati';
    const dateCont = document.getElementById('date-container'); if(dateCont) dateCont.style.display = (mode === 'done') ? 'flex' : 'none';
    filtraCard(); 
}

function filtraCard() {
    const searchInput = document.getElementById('searchInput');
    const val = searchInput ? searchInput.value.toLowerCase() : '';
    const cards = document.querySelectorAll('.portata-card');
    let visibleCount = 0;
    cards.forEach(card => {
        const isDoneCard = card.classList.contains('paid');
        const shouldShowByTab = (currentTabMode === 'todo' && !isDoneCard) || (currentTabMode === 'done' && isDoneCard);
        if (!shouldShowByTab) { card.style.display = 'none'; return; }
        if(card.innerText.toLowerCase().includes(val)) { card.style.display = 'flex'; visibleCount++; } 
        else { card.style.display = 'none'; }
    });
    const container = document.getElementById('ordersContainer');
    const emptyState = document.getElementById('empty-state-msg');
    if(visibleCount === 0 && container) {
        if(!emptyState) container.insertAdjacentHTML('beforeend', `<div id="empty-state-msg" class="empty-state"><i class="fa-regular ${currentTabMode === 'todo' ? 'fa-face-smile-wink' : 'fa-folder-open'}"></i><h3>${currentTabMode === 'todo' ? 'Tutti gli ordini sono stati saldati!' : 'Nessun ordine trovato per questa data.'}</h3></div>`);
    } else if (emptyState) emptyState.remove();
}

async function fetchOrders() {
    try {
        const dateInput = document.getElementById('data-ricerca');
        const dataSelezionata = dateInput && dateInput.value ? dateInput.value : new Date().toISOString().split('T')[0];
        const response = await fetch(`${urlProxy}?api_type=ordini&data=${dataSelezionata}`);
        if (!response.ok) throw new Error("Network error");
        const data = await response.json();
        if (!Array.isArray(data)) return;

        const container = document.getElementById('ordersContainer');
        if(!container) return;
        let html = ''; let countDaPagare = 0;

        data.forEach(ordine => {
            const isPagato = ordine.Pagato == 1;
            const prezzo = parseFloat(ordine.Totale || 0).toFixed(2);
            if (!isPagato) countDaPagare++;
            let badgeClass = 'tag-table'; let badgeIcon = 'fa-utensils'; let badgeText = 'Tavolo';
            if (ordine.Asporto == 1 || ordine.Asporto === "1") { badgeClass = 'tag-asporto'; badgeIcon = 'fa-bag-shopping'; badgeText = 'Asporto'; }
            else if (ordine.Coperti && ordine.Coperti > 0) { badgeIcon = 'fa-users'; badgeText = `${ordine.Coperti} Coperti`; }

            const cardClass = isPagato ? 'portata-card paid' : 'portata-card';
            const displayStyle = ((currentTabMode === 'todo' && !isPagato) || (currentTabMode === 'done' && isPagato)) ? 'flex' : 'none';
            const statusHtml = isPagato ? `<div class="status-pill paid"><i class="fa-solid fa-check"></i> Pagato</div>` : `<div class="status-pill unpaid"><i class="fa-regular fa-clock"></i> In Attesa</div>`;
            
            const actionsHtml = isPagato 
                ? `<div class="card-actions-modern"><div class="action-row-horizontal"><button class="btn-modern btn-secondary-action" style="flex:1;" data-action="stampa" data-order-id="${ordine.IDOrdine}"><i class="fa-solid fa-print"></i> Stampa</button><button class="btn-modern btn-outline" style="flex:1;" data-action="dettagli" data-order-id="${ordine.IDOrdine}">Dettagli</button></div><button class="btn-modern btn-ghost-danger" data-action="annulla" data-order-id="${ordine.IDOrdine}"><i class="fa-solid fa-rotate-left"></i> Annulla Pagamento</button></div>`
                : `<div class="card-actions-modern"><button class="btn-modern btn-primary-action" data-action="paga" data-order-id="${ordine.IDOrdine}"><i class="fa-solid fa-money-bill-wave"></i> Procedi al Pagamento</button><button class="btn-modern btn-outline" data-action="dettagli" data-order-id="${ordine.IDOrdine}">Vedi Dettagli</button></div>`;

            html += `<div class="${cardClass}" style="display: ${displayStyle}; border-left: none;"><div class="card-header-modern"><span class="modern-id-badge">#${ordine.IDOrdine}</span>${statusHtml}</div><h4 class="card-customer-name" title="${ordine.Cliente || 'Cliente'}">${ordine.Cliente || 'Cliente'}</h4><div class="price-wrapper"><span class="price-big">${prezzo}</span><span class="price-currency">€</span></div><div class="meta-row"><span class="tag ${badgeClass}"><i class="fa-solid ${badgeIcon}"></i> ${badgeText}</span><span class="tag tag-time"><i class="fa-regular fa-clock"></i> ${ordine.DataOrdine.split(' ')[1] || ordine.DataOrdine}</span></div>${actionsHtml}</div>`;
        });

        container.innerHTML = html;
        const badge = document.getElementById('badge-todo'); if(badge) badge.innerText = countDaPagare;
        filtraCard();
    } catch (err) { console.error("Errore fetchOrders:", err); }
}

async function popupPagamento(idOrdine) {
    try {
        const response = await fetch(`${urlProxy}?api_type=ordine&id=${idOrdine}`);
        const ordine = await response.json();
        
        let totaleOriginale = parseFloat(ordine.Totale);
        let totaleScontato = totaleOriginale;
        let scontoApplicato = null; // Oggetto contenente i dati del buono se valido
        let scontoEuro = 0.00;

        const modal = document.createElement('div');
        modal.className = 'popup';
        
        // HTML del modale con la nuova sezione sconto
        modal.innerHTML = `
            <div class="popup-content">
                <div id="step-1">
                    <div class="popup-icon info"><i class="fa-solid fa-money-check-dollar"></i></div>
                    <h3>Ordine #${idOrdine}</h3>
                    
                    <div id="price-display-area" style="margin-bottom: 20px;">
                        <div id="original-price" class="original-price-strike hidden">€ ${totaleOriginale.toFixed(2)}</div>
                        <div id="main-price" style="font-size:3.5rem; font-weight:900; color:var(--text-primary); letter-spacing: -2px;">€ ${totaleOriginale.toFixed(2)}</div>
                    </div>

                    <div class="discount-section" id="discount-section">
                        <div class="discount-input-wrapper" id="discount-input-box">
                            <input type="text" id="input-codice-sconto" placeholder="Codice Sconto...">
                            <button class="btn-apply-discount" id="btn-applica-sconto">Applica</button>
                        </div>
                        
                        <div id="discount-error-msg" class="hidden" style="color: var(--danger); font-size: 0.85rem; font-weight: 700; text-align: left; padding-left: 5px;"></div>

                        <div class="discount-applied-badge hidden" id="discount-success-box">
                            <div class="discount-info">
                                <i class="fa-solid fa-tags"></i>
                                <span id="discount-success-text">Sconto</span>
                            </div>
                            <button class="btn-remove-discount" id="btn-rimuovi-sconto" title="Rimuovi sconto"><i class="fa-solid fa-xmark"></i></button>
                        </div>
                    </div>

                    <div class="payment-methods">
                        <div class="method-card pos-accent" id="pay-pos"><i class="fa-regular fa-credit-card"></i><span>Carta / POS</span></div>
                        <div class="method-card cash-accent" id="pay-cash"><i class="fa-solid fa-coins"></i><span>Contanti</span></div>
                    </div>
                    <button class="btn-cancel" style="width:100%; padding:14px; border-radius:14px; font-weight:bold; cursor:pointer;" onclick="this.closest('.popup').remove()">Chiudi Finestra</button>
                </div>
                
                <div id="step-pos" class="hidden">
                    <div class="popup-icon info"><i class="fa-regular fa-credit-card"></i></div>
                    <h3>Pagamento Elettronico</h3>
                    <p style="margin-bottom:30px; font-size: 1.1rem; color: var(--text-secondary);">Confermi di aver ricevuto <strong id="pos-confirm-amount">€ ${totaleOriginale.toFixed(2)}</strong> tramite POS?</p>
                    <div class="popup-buttons" style="margin-top: 0;">
                        <button id="back-from-pos" class="btn-cancel">Indietro</button>
                        <button id="confirm-pos" class="btn-confirm"><i class="fa-solid fa-check"></i> Conferma Transazione</button>
                    </div>
                </div>
                
                <div id="step-cash" class="hidden">
                    <div style="display: flex; justify-content:space-between; align-items:center; margin-bottom: 15px;">
                        <h3 style="margin:0;"><i class="fa-solid fa-coins" style="color:var(--text-muted);"></i> Contanti</h3>
                        <div id="cash-target-amount" style="font-weight: 800; color: var(--text-primary); font-size: 1.3rem;">€ ${totaleOriginale.toFixed(2)}</div>
                    </div>
                    <div id="cash-display-container">
                        <div style="font-size:0.85rem; font-weight:600; color:var(--text-muted); text-align:left; text-transform:uppercase;">Importo Ricevuto</div>
                        <div id="cash-display" style="font-size:2.5rem; font-weight:900; color:var(--text-primary);">0</div>
                        <div id="change-display" style="font-size:1.2rem; color:var(--success); font-weight:800; height:1.5em; text-align:left; margin-top:5px;"></div>
                    </div>
                    <div class="touch-numpad">
                        <button class="num-btn">7</button><button class="num-btn">8</button><button class="num-btn">9</button>
                        <button class="num-btn">4</button><button class="num-btn">5</button><button class="num-btn">6</button>
                        <button class="num-btn">1</button><button class="num-btn">2</button><button class="num-btn">3</button>
                        <button class="num-btn">0</button><button class="num-btn">.</button><button id="num-clear" style="color:var(--danger);"><i class="fa-solid fa-delete-left"></i></button>
                    </div>
                    <button id="cash-exact" style="width:100%; padding:14px; background:var(--text-muted); color:white; border:none; border-radius:14px; font-weight:bold; margin-bottom:15px; cursor:pointer; font-size:1rem; transition: background 0.2s;"><i class="fa-solid fa-bullseye"></i> IMPORTO ESATTO</button>
                    <div class="popup-buttons" style="margin-top: 0;">
                        <button id="back-to-1-cash" class="btn-cancel">Indietro</button>
                        <button id="confirm-cash" class="btn-confirm hidden"><i class="fa-solid fa-check"></i> Emetti Resto</button>
                    </div>
                </div>
            </div>`;
        
        document.body.appendChild(modal);

        // Riferimenti UI Sconto
        const inputSconto = modal.querySelector('#input-codice-sconto');
        const btnApplicaSconto = modal.querySelector('#btn-applica-sconto');
        const boxInputSconto = modal.querySelector('#discount-input-box');
        const boxSuccessSconto = modal.querySelector('#discount-success-box');
        const errorScontoDisp = modal.querySelector('#discount-error-msg');
        const txtSuccessSconto = modal.querySelector('#discount-success-text');
        const mainPriceDisp = modal.querySelector('#main-price');
        const oldPriceDisp = modal.querySelector('#original-price');

        // Funzione per aggiornare l'interfaccia dopo applicazione/rimozione sconto
        const aggiornaTotaliUI = () => {
            mainPriceDisp.innerText = `€ ${totaleScontato.toFixed(2)}`;
            modal.querySelector('#pos-confirm-amount').innerText = `€ ${totaleScontato.toFixed(2)}`;
            modal.querySelector('#cash-target-amount').innerText = `€ ${totaleScontato.toFixed(2)}`;
            updateCashUI(); // Ricalcola il resto se era già stato digitato qualcosa
            
            if (scontoApplicato) {
                oldPriceDisp.classList.remove('hidden');
                boxInputSconto.classList.add('hidden');
                boxSuccessSconto.classList.remove('hidden');
                txtSuccessSconto.innerText = `${scontoApplicato.Codice} (-€${scontoEuro.toFixed(2)})`;
            } else {
                oldPriceDisp.classList.add('hidden');
                boxInputSconto.classList.remove('hidden');
                boxSuccessSconto.classList.add('hidden');
                inputSconto.value = "";
            }
        };

        // EVENTO: Applica Sconto
        // EVENTO: Applica Sconto
        btnApplicaSconto.onclick = async () => {
            const codice = inputSconto.value.trim().toUpperCase();
            if (!codice) return;

            // Reset UI caricamento e nascondi errori precedenti
            btnApplicaSconto.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
            btnApplicaSconto.disabled = true;
            errorScontoDisp.classList.add('hidden'); 

            try {
                const res = await fetch(`${urlProxy}?api_type=valida_buono&codice=${codice}&totale=${totaleOriginale}`);
                const data = await res.json();

                if (data.success) {
                    scontoApplicato = data.buono;
                    scontoEuro = parseFloat(data.sconto_euro);
                    totaleScontato = Math.max(0, totaleOriginale - scontoEuro);
                    aggiornaTotaliUI();
                } else {
                    // MOSTRA ERRORE INLINE
                    errorScontoDisp.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> ${data.message}`;
                    errorScontoDisp.classList.remove('hidden');
                }
            } catch (e) {
                // MOSTRA ERRORE CONNESSIONE INLINE
                errorScontoDisp.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Errore di rete. Riprova.`;
                errorScontoDisp.classList.remove('hidden');
            } finally {
                btnApplicaSconto.innerHTML = 'Applica';
                btnApplicaSconto.disabled = false;
            }
        };

        // Pulisce l'errore se l'utente ricomincia a digitare
        inputSconto.addEventListener('input', () => {
            errorScontoDisp.classList.add('hidden');
        });

        // EVENTO: Rimuovi Sconto
        modal.querySelector('#btn-rimuovi-sconto').onclick = () => {
            scontoApplicato = null;
            scontoEuro = 0;
            totaleScontato = totaleOriginale;
            aggiornaTotaliUI();
        };

        // Navigazione Modale (POS / Cash)
        const step1 = modal.querySelector('#step-1');
        const stepPos = modal.querySelector('#step-pos');
        const stepCash = modal.querySelector('#step-cash');

        modal.querySelector('#pay-pos').onclick = () => { step1.classList.add('hidden'); stepPos.classList.remove('hidden'); };
        modal.querySelector('#back-from-pos').onclick = () => { stepPos.classList.add('hidden'); step1.classList.remove('hidden'); };
        
        // Conferma Pagamento (Passiamo l'ID del buono se c'è)
        modal.querySelector('#confirm-pos').onclick = () => { 
            const idBuono = scontoApplicato ? scontoApplicato.IDBuono : null;
            modal.remove(); 
            setPaid(idOrdine, idBuono, scontoEuro); 
        };

        modal.querySelector('#pay-cash').onclick = () => { step1.classList.add('hidden'); stepCash.classList.remove('hidden'); };
        modal.querySelector('#back-to-1-cash').onclick = () => { inputVal=""; updateCashUI(); stepCash.classList.add('hidden'); step1.classList.remove('hidden'); };

        let inputVal = "";
        const updateCashUI = () => {
            const display = modal.querySelector('#cash-display');
            const changeDisp = modal.querySelector('#change-display');
            const confBtn = modal.querySelector('#confirm-cash');
            display.innerText = inputVal === "" ? "0" : inputVal;
            const ricevuto = parseFloat(inputVal) || 0;
            if (ricevuto >= totaleScontato) { 
                changeDisp.innerText = `Resto: € ${(ricevuto - totaleScontato).toFixed(2)}`; 
                confBtn.classList.remove('hidden'); 
            } else { 
                changeDisp.innerText = ""; 
                confBtn.classList.add('hidden'); 
            }
        };

        modal.querySelectorAll('.num-btn').forEach(btn => {
            btn.onclick = () => { if (btn.innerText === "." && inputVal.includes(".")) return; inputVal += btn.innerText; updateCashUI(); };
        });
        modal.querySelector('#num-clear').onclick = () => { inputVal = inputVal.slice(0, -1); updateCashUI(); };
        
        // Conferma Pagamento Contanti (Passiamo l'ID del buono se c'è)
        modal.querySelector('#cash-exact').onclick = () => { 
            const idBuono = scontoApplicato ? scontoApplicato.IDBuono : null;
            modal.remove(); 
            setPaid(idOrdine, idBuono, scontoEuro); 
        };
        modal.querySelector('#confirm-cash').onclick = () => { 
            const idBuono = scontoApplicato ? scontoApplicato.IDBuono : null;
            modal.remove(); 
            setPaid(idOrdine, idBuono, scontoEuro); 
        };

    } catch(e) { showNotification("Errore recupero dati ordine", "error"); }
}

async function setPaid(idOrdine, idBuono = null, scontoEuro = 0) {
    const op = JSON.parse(sessionStorage.getItem('operatore'));
    try {
        const payload = { 
            id: idOrdine, 
            operatore: op ? op.username : null,
            id_buono: idBuono,
            sconto_applicato: scontoEuro
        };

        const res = await fetch('https://mtbg.altervista.org/sagra/api_set_paid.php', { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json' }, 
            body: JSON.stringify(payload) 
        });
        
        const result = await res.json();
        
        if (result.success) { 
            showNotification(`Ordine #${idOrdine} pagato`, 'success', 5000, idOrdine, false); 
            fetchOrders(); 
        } else {
            showNotification(result.message, 'error');
        }
    } catch (err) { 
        showNotification("Errore server durante il pagamento", 'error'); 
    }
}

function popupConfermaAnnullamento(idOrdine) {
    const modal = document.createElement('div');
    modal.className = 'popup';
    modal.innerHTML = `<div class="popup-content"><div class="popup-icon warning"><i class="fa-solid fa-triangle-exclamation"></i></div><h3>Attenzione</h3><p id="popup-text" style="margin-bottom: 20px;">Sei sicuro di voler annullare il pagamento dell'ordine <strong>#${idOrdine}</strong>?</p><div class="popup-buttons"><button class="btn-cancel" onclick="this.closest('.popup').remove();">Annulla</button><button style="background:var(--danger); color:white;" onclick="this.closest('.popup').remove(); eseguiAnnullamento(${idOrdine});">Conferma Annullamento</button></div></div>`;
    document.body.appendChild(modal);
}

async function eseguiAnnullamento(idOrdine) {
    const op = JSON.parse(sessionStorage.getItem('operatore'));
    try {
        const res = await fetch('https://mtbg.altervista.org/sagra/api_set_unpaid.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: idOrdine, operatore: op ? op.username : null }) });
        const result = await res.json();
        if (result.success) { showNotification(`Pagamento #${idOrdine} annullato`, 'warning', 5000, idOrdine, true); fetchOrders(); } 
        else showNotification(result.message, 'error');
    } catch(e) { showNotification("Errore server", "error"); }
}

async function showOrderDetails(idOrdine) {
    try {
        const response = await fetch(`${urlProxy}?api_type=ordine&id=${idOrdine}`);
        const ordine = await response.json();
        if (!ordine || !ordine.IDOrdine) return showNotification("Dati non trovati", "error");
        let tipo = "🍽️ TAVOLO";
        if (ordine.Asporto == 1) tipo = "🥡 ASPORTO";
        else if (ordine.Coperti > 0) tipo = `🍽️ TAVOLO (${ordine.Coperti} COPERTI)`;

        const renderSection = (title, items) => {
            if (!items || !items.length) return '';
            let itemsHtml = items.map(i => `<div class="receipt-item"><div><span class="item-qty">${i.quantita}x</span><span style="font-weight:600">${i.descrizione}</span></div><div style="font-weight:700">€ ${parseFloat(i.prezzo).toFixed(2)}</div></div>${i.nota ? `<div class="item-note"><i class="fa-solid fa-info-circle"></i> ${i.nota}</div>` : ''}`).join('');
            return `<div class="receipt-section"><h3>${title}</h3>${itemsHtml}</div>`;
        };

        const modal = document.createElement('div');
        modal.className = 'popup';
        modal.innerHTML = `<div class="popup-content" style="max-width: 550px; padding: 0; overflow: hidden; text-align: left;"><div style="background: var(--bg-surface-alt); padding: 20px 25px; border-bottom: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center;"><h2 style="margin:0; font-size: 1.3rem; color: var(--text-primary);">Dettagli Ordine #${ordine.IDOrdine}</h2><button style="background:transparent; border:none; font-size:1.5rem; color:var(--text-muted); cursor:pointer;" onclick="this.closest('.popup').remove()">&times;</button></div><div class="modal-body" style="padding: 25px; max-height: 60vh; overflow-y: auto;"><div class="order-meta-grid"><div><div class="meta-label">Cliente</div><div class="meta-value">${ordine.Cliente||'---'}</div></div><div><div class="meta-label">Data e Ora</div><div class="meta-value">${ordine.DataOrdine}</div></div><div><div class="meta-label">Servizio</div><div class="meta-value">${tipo}</div></div>${ordine.Note ? `<div><div class="meta-label">Note</div><div class="meta-value" style="color:var(--accent-orange)">${ordine.Note}</div></div>` : ''}</div>${renderSection('Primi / Secondi', ordine.portate)}${renderSection('Bevande', ordine.bevande)}${renderSection('Altro', ordine.varie)}</div><div style="padding: 20px 25px; background: var(--bg-surface); border-top: 1px solid var(--border-color);"><div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; font-size:1.5rem; font-weight:800; color:var(--text-primary);"><span>TOTALE</span><span>€ ${parseFloat(ordine.Totale).toFixed(2)}</span></div><div style="display:flex; gap:15px;"><button class="btn-cancel" style="flex:1; padding:14px; border-radius:14px; font-weight:bold; cursor:pointer;" onclick="this.closest('.popup').remove()">Chiudi</button><button style="flex:2; background:var(--accent-blue); color:white; border:none; padding:14px; border-radius:14px; font-weight:bold; cursor:pointer; box-shadow:0 4px 10px rgba(59,130,246,0.3);" onclick="stampaDettagliOrdine(${ordine.IDOrdine})"><i class="fa-solid fa-print"></i> Stampa Scontrino</button></div></div></div>`;
        document.body.appendChild(modal);
        modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    } catch(e) { showNotification("Errore rendering dettagli", "error"); }
}

function stampaDettagliOrdine(id) {
    const modalStampa = document.createElement('div');
    modalStampa.className = 'popup';
    modalStampa.id = 'modal-anteprima-stampa';
    modalStampa.innerHTML = `<div class="popup-content" style="max-width: 95%; width: 900px; height: 95vh; padding: 0; display: flex; flex-direction: column; overflow: hidden; border-radius: 12px;"><div style="background: #1e293b; padding: 15px 25px; display: flex; justify-content: space-between; align-items: center; color: white;"><h3 style="margin:0; font-size: 1.2rem;"><i class="fa-solid fa-print"></i> Anteprima di Stampa</h3><button style="background:#ef4444; color:white; border:none; padding: 8px 15px; border-radius: 6px; font-weight:bold; cursor:pointer;" onclick="document.getElementById('modal-anteprima-stampa').remove()"><i class="fa-solid fa-xmark"></i> CHIUDI</button></div><div style="flex: 1; background: #555; overflow: auto; display: flex; justify-content: center; align-items: flex-start; padding: 0px;"><iframe src="ricevutaOrdine.html?id=${id}" id="iframe-stampa" style="width: 100%; height: 100%; border: none; min-height: 600px; background: #555;"></iframe></div><div style="padding: 15px 25px; background: #1e293b; text-align: right;"><button id="btn-avvia-stampa-manuale" style="background:#10b981; color:white; border:none; padding: 12px 25px; border-radius: 8px; font-weight:bold; cursor:pointer; font-size:1rem;"><i class="fa-solid fa-print"></i> AVVIA STAMPA</button></div></div>`;
    document.body.appendChild(modalStampa);
    document.getElementById('btn-avvia-stampa-manuale').onclick = () => {
        const iframe = document.getElementById('iframe-stampa');
        if (iframe) { try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) { iframe.contentWindow.postMessage('print', '*'); } }
    };
}

function showNotification(message, type = 'success', duration = 5000, orderId = null, isUndoUnpaid = false) {
    const area = document.getElementById('notification-area');
    if(!area) return;
    const notif = document.createElement('div');
    notif.className = `notification ${type}`;
    let icon = type === 'success' ? 'fa-check-circle' : (type === 'error' ? 'fa-circle-xmark' : 'fa-triangle-exclamation');
    let undoHtml = (orderId && (type === 'success' || isUndoUnpaid)) ? `<button class="notification-undo">ANNULLA</button>` : '';
    notif.innerHTML = `<i class="fa-solid ${icon}" style="font-size: 1.3rem;"></i><div>${message}</div>${undoHtml}`;
    area.appendChild(notif);
    const undoBtn = notif.querySelector('.notification-undo');
    if (undoBtn) {
        let timeLeft = duration; const step = 50;
        const timer = setInterval(() => {
            timeLeft -= step; const pct = (timeLeft / duration) * 100;
            undoBtn.style.background = `linear-gradient(to right, rgba(255,255,255,0.3) ${pct}%, transparent ${pct}%)`;
            if (timeLeft <= 0) { clearInterval(timer); if (notif.parentElement) notif.remove(); }
        }, step);
        undoBtn.onclick = (e) => { clearInterval(timer); notif.remove(); if (isUndoUnpaid) setPaid(orderId); else eseguiAnnullamento(orderId); };
    } else if (duration > 0) setTimeout(() => { if(notif.parentElement) notif.remove(); }, duration);
}

// --- CALCOLATRICE FLOATING ---
let calcVal = "0"; let calcPrev = ""; let calcOp = null; let calcReset = false;
function toggleCalculator() { document.getElementById('rest-calculator').classList.toggle('calc-hidden'); }
function updateCalcDisp() {
    document.getElementById('calc-main-display').innerText = calcVal.length > 10 ? parseFloat(calcVal).toExponential(4) : calcVal;
    document.getElementById('calc-history').innerText = calcOp ? `${calcPrev} ${calcOp}` : "";
}
function appendNum(num) {
    if (calcReset) { calcVal = num === "." ? "0." : num; calcReset = false; }
    else if (num === ".") { if (!calcVal.includes(".")) calcVal += num; }
    else { calcVal = calcVal === "0" ? num : calcVal + num; }
    updateCalcDisp();
}
function appendOp(op) { if (calcOp !== null) compute(); calcPrev = calcVal; calcOp = op; calcReset = true; updateCalcDisp(); }
function clearAll() { calcVal = "0"; calcPrev = ""; calcOp = null; updateCalcDisp(); }
function deleteLast() { if (calcReset) return; calcVal = calcVal.slice(0, -1); if (calcVal === "" || calcVal === "-") calcVal = "0"; updateCalcDisp(); }
function compute() {
    if (calcOp === null || calcReset) return;
    const prev = parseFloat(calcPrev); const curr = parseFloat(calcVal); let res;
    switch(calcOp) { case '+': res=prev+curr; break; case '-': res=prev-curr; break; case '*': res=prev*curr; break; case '/': res=curr===0?"Err":prev/curr; break; }
    calcVal = res === "Err" ? "0" : parseFloat(res.toFixed(8)).toString();
    calcOp = null; calcPrev = ""; calcReset = true; updateCalcDisp();
}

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