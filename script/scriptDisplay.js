/**
 * BertiClick - Display Script (Versione con Impostazioni Funzionanti)
 */

let privilegi = 0;
const urlProxy = "https://mtbg.altervista.org/sagra/proxy.php";
const NOME_PAGINA = 'display'; 

let isGridInitialized = false;

// --- MODIFICA: Variabile globale per il fattore di zoom del testo (Default 1.0)
let textScaleFactor = 1.0; 

document.addEventListener('DOMContentLoaded', () => {
    initPreferenze();

    if (bloccoLoginFinoA > Date.now()) {
        attivaBloccoUI();
    }
    
    // --- MODIFICA: Spostiamo il caricamento preferenze PRIMA di tutto il resto
    caricaPreferenzeAllAvvio();

    const sessioneSalvata = sessionStorage.getItem('operatore');
    if (sessioneSalvata) {
        const op = JSON.parse(sessioneSalvata);
        document.getElementById("login-overlay").classList.add("hidden");
        privilegi = op.privilegi || 0;
        mostraInterfacciaUtente(op.nome);
    } else {
        document.getElementById("login-overlay").classList.remove("hidden");
    }

    const btnLogin = document.getElementById("btn-esegui-login");
    if (btnLogin) btnLogin.onclick = tentaLogin;
    document.getElementById("login-password").addEventListener("keypress", (e) => { 
        if (e.key === "Enter") tentaLogin(); 
    });

    const userDisplay = document.getElementById("user-display");
    const dropdownMenu = document.getElementById("dropdown-menu");
    if(userDisplay) {
        userDisplay.onclick = (e) => { 
            e.stopPropagation(); 
            dropdownMenu.classList.toggle("hidden"); 
        };
        window.onclick = () => { 
            if (!dropdownMenu.classList.contains("hidden")) dropdownMenu.classList.add("hidden"); 
        };
    }
    
    document.getElementById("logout-btn").onclick = () => { 
        sessionStorage.clear(); 
        location.reload(); 
    };

    fetchRecap();
    setInterval(fetchRecap, 5000); 
    
    updateLiveClock();
    setInterval(updateLiveClock, 1000); 

    window.addEventListener('resize', () => {
        requestAnimationFrame(adattaTestoAlContenitore);
    });
});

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
    document.getElementById("user-display").innerHTML = `<i class='fa-solid fa-user-check'></i>`;
    if (privilegi == 1) {
        const adminLink = document.getElementById("admin-link");
        if(adminLink) adminLink.classList.remove("hidden");
    }
}

function updateLiveClock() {
    const el = document.getElementById('live-clock');
    if (!el) return;
    const now = new Date();
    el.innerText = now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/* --- LOGICA GRIGLIA & DATI --- */

async function fetchRecap() {
    try {
        const res = await fetch('https://mtbg.altervista.org/sagra/api_riepilogo.php');
        const data = await res.json();
        const container = document.getElementById("table-container");
        
        if (!container) return;

        if (!isGridInitialized || container.innerHTML.trim() === "") {
            inizializzaGriglia(container, data);
        } else {
            aggiornaValoriGriglia(data);
        }

    } catch (err) { console.error("Errore fetch recap:", err); }
}

function inizializzaGriglia(container, data) {
    container.innerHTML = `
        <div class="grid-header">
            <div class="col-header header-primi"><i class="fa-solid fa-bowl-food"></i> Primi</div>
            <div class="col-header header-secondi"><i class="fa-solid fa-drumstick-bite"></i> Secondi</div>
            <div class="col-header header-contorni"><i class="fa-solid fa-carrot"></i> Contorni</div>
        </div>
        <div class="grid-body">
            ${createGridRowsHtml(data)}
        </div>
    `;
    
    isGridInitialized = true;
    setTimeout(adattaTestoAlContenitore, 50);
}

function createGridRowsHtml(data) {
    const maxLength = Math.max(data.primi_piatti.length, data.secondi_piatti.length, data.contorni.length);
    let rowsHtml = '';

    for (let i = 0; i < maxLength; i++) {
        const p = data.primi_piatti[i] || { descrizione: '', quantita: 0 };
        const s = data.secondi_piatti[i] || { descrizione: '', quantita: 0 };
        const c = data.contorni[i] || { descrizione: '', quantita: 0 };

        rowsHtml += `
            <div class="grid-row">
                ${generateCellHtml(p, 'primi')}
                ${generateCellHtml(s, 'secondi')}
                ${generateCellHtml(c, 'contorni')}
            </div>
        `;
    }
    return rowsHtml;
}

function generateCellHtml(item, styleType) {
    if (!item.descrizione) {
        return `<div class="grid-cell empty-cell" style="opacity:0; pointer-events:none; border:none; box-shadow:none; background:transparent;"></div>`;
    }

    const isZero = item.quantita == 0;
    const descUpper = item.descrizione.toUpperCase();
    const isSpecial = descUpper.includes('COPERTO') || descUpper.includes('ASPORTO');
    
    let cellClass = "grid-cell";
    let descClass = "cell-desc";
    
    if (isSpecial) {
        cellClass += " special-bg";
        descClass += " special-text";
    }

    return `
        <div class="${cellClass}">
            <div class="${descClass}">${item.descrizione}</div>
            <div class="cell-qty qty-${styleType} ${isZero ? 'qty-zero' : ''}">
                ${item.quantita}
            </div>
        </div>
    `;
}

function aggiornaValoriGriglia(data) {
    const rows = document.querySelectorAll('.grid-row');
    const maxLength = Math.max(data.primi_piatti.length, data.secondi_piatti.length, data.contorni.length);
    const gridBody = document.querySelector('.grid-body');

    if (rows.length !== maxLength) {
        gridBody.innerHTML = createGridRowsHtml(data);
        setTimeout(adattaTestoAlContenitore, 50);
        return;
    }

    for (let i = 0; i < maxLength; i++) {
        const row = rows[i];
        if (!row) continue;

        const p = data.primi_piatti[i] || { descrizione: '', quantita: 0 };
        const s = data.secondi_piatti[i] || { descrizione: '', quantita: 0 };
        const c = data.contorni[i] || { descrizione: '', quantita: 0 };

        aggiornaDomCella(row.children[0], p);
        aggiornaDomCella(row.children[1], s);
        aggiornaDomCella(row.children[2], c);
    }
}

function aggiornaDomCella(cellElement, itemData) {
    if (!cellElement) return;
    const descDiv = cellElement.querySelector('.cell-desc');
    const qtyDiv = cellElement.querySelector('.cell-qty');

    if (!descDiv || !qtyDiv) return;

    if (descDiv.textContent !== itemData.descrizione) {
        descDiv.textContent = itemData.descrizione;
        const upper = itemData.descrizione.toUpperCase();
        if (upper.includes('COPERTO') || upper.includes('ASPORTO')) {
            cellElement.classList.add('special-bg');
            descDiv.classList.add('special-text');
        } else {
            cellElement.classList.remove('special-bg');
            descDiv.classList.remove('special-text');
        }
    }

    const oldQty = qtyDiv.textContent.trim();
    const newQty = String(itemData.quantita);

    if (oldQty !== newQty) {
        qtyDiv.textContent = newQty;
        if (itemData.quantita == 0) {
            qtyDiv.classList.add('qty-zero');
        } else {
            qtyDiv.classList.remove('qty-zero');
        }
    }
}

/* --- LAYOUT ADATTIVO E GESTIONE ZOOM TESTO --- */
function adattaTestoAlContenitore() {
    const rows = document.querySelectorAll('.grid-row');
    if (rows.length === 0) return;

    // Altezza reale della riga
    const rowHeight = rows[0].offsetHeight;
    
    // --- MODIFICA: Calcolo base * fattore utente (textScaleFactor)
    // Base: 32% per descrizione, 55% per quantità
    let baseDesc = rowHeight * 0.32;
    let baseQty = rowHeight * 0.55;

    // Applichiamo il moltiplicatore scelto nelle impostazioni
    let descSize = Math.max(10, Math.min(baseDesc * textScaleFactor, 60)); 
    let qtySize = Math.max(14, Math.min(baseQty * textScaleFactor, 80));

    requestAnimationFrame(() => {
        document.querySelectorAll('.cell-desc').forEach(el => {
            el.style.fontSize = descSize + 'px';
        });
        document.querySelectorAll('.cell-qty').forEach(el => {
            el.style.fontSize = qtySize + 'px';
        });
    });
}

/* --- UI COMPONENTS --- */
function showNotification(msg, type) {
    const esistente = document.querySelector('.toast-notification');
    if (esistente) esistente.remove();

    const div = document.createElement("div");
    div.className = "toast-notification";
    div.style.cssText = `background: ${type === 'error' ? '#EF4444' : '#10B981'};`;
    
    const icona = type === 'error' ? '<i class="fa-solid fa-circle-exclamation"></i>' : '<i class="fa-solid fa-circle-check"></i>';
    div.innerHTML = `${icona} ${msg}`;
    
    document.body.appendChild(div);
    
    setTimeout(() => {
        div.style.transition = "all 0.4s ease";
        div.style.opacity = "0";
        div.style.transform = "translate(-50%, 20px)";
        setTimeout(() => div.remove(), 400);
    }, 3000);
}

/* --- PREFERENZE --- */
function initPreferenze() {
    const prefsBtn = document.getElementById("preferenze-btn");
    const closePrefsBtn = document.getElementById("close-prefs-btn");
    const prefsOverlay = document.getElementById("prefs-overlay");
    const prefsSidebar = document.getElementById("prefs-sidebar");

    if(prefsBtn) prefsBtn.onclick = () => { prefsSidebar.classList.add("open"); prefsOverlay.classList.remove("hidden"); };
    
    const chiudi = () => { 
        prefsSidebar.classList.remove("open"); 
        setTimeout(() => prefsOverlay.classList.add("hidden"), 300);
    };

    if(closePrefsBtn) closePrefsBtn.onclick = chiudi;
    if(prefsOverlay) prefsOverlay.onclick = chiudi;

    const customColorPicker = document.getElementById("custom-color-picker");
    if(customColorPicker) {
        customColorPicker.addEventListener("input", (e) => cambiaColore(e.target.value));
    }
}

function caricaPreferenzeAllAvvio() {
    const savedTheme = getPref("sagra_theme_pref", "system");
    applicaTema(savedTheme);

    const savedColor = getPref("sagra_accent", "#1E293B");
    cambiaColore(savedColor);

    // --- MODIFICA: Carichiamo lo slider come moltiplicatore
    // Default è 16 (che consideriamo 1.0x)
    const savedFont = getPref("sagra_fontSize", 16);
    // Impostiamo il valore dello slider UI
    const rangeFont = document.getElementById("font-size-range");
    if(rangeFont) rangeFont.value = savedFont;
    // Applichiamo il fattore
    applicaDimensioneTesto(savedFont);

    const savedDensity = getPref("sagra_density", "normal");
    applicaDensita(savedDensity);
    
    const radDensity = document.querySelector(`input[name="density_mode"][value="${savedDensity}"]`);
    if(radDensity) radDensity.checked = true;
}

function salvaEApplicaPreferenzeDaLogin(prefs) {
    setPref("sagra_theme_pref", prefs.tema);
    setPref("sagra_accent", prefs.colore);
    setPref("sagra_density", prefs.densita); 
    setPref("sagra_fontSize", prefs.fontSize || 16); 
    caricaPreferenzeAllAvvio();
}

function applicaTema(tema) {
    if (tema === 'system') {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
    } else {
        document.documentElement.setAttribute('data-theme', tema);
    }
    const radio = document.getElementById(`theme-${tema}`);
    if(radio) radio.checked = true;
    setPref("sagra_theme_pref", tema);
}

function cambiaColore(colore) {
    const root = document.documentElement;
    root.style.setProperty('--accent-color', colore);
    if(colore.toUpperCase() === '#1E293B') {
        root.style.setProperty('--accent-orange', '#F59E0B'); 
    } else {
        root.style.setProperty('--accent-orange', colore); 
    }
    const picker = document.getElementById('custom-color-picker');
    if(picker && colore.toUpperCase() !== '#1E293B') picker.value = colore;
    setPref("sagra_accent", colore);
}

// --- MODIFICA: Funzione Densità Aggiornata
function applicaDensita(mode) {
    if (mode === 'compact') document.body.classList.add('view-compact');
    else document.body.classList.remove('view-compact');
    
    setPref("sagra_density", mode);

    const radioBtn = document.querySelector(`input[name="density_mode"][value="${mode}"]`);
    if (radioBtn) {
        radioBtn.checked = true;
    }
    
    // Forziamo il ricalcolo perché cambiando densità cambiano le altezze delle righe
    setTimeout(adattaTestoAlContenitore, 300); // 300ms per attendere la transizione CSS se presente
}

// --- MODIFICA: Funzione Dimensione Testo che agisce da Moltiplicatore
function applicaDimensioneTesto(val) {
    // Il range slider va da 12 a 28 (come nel tuo HTML)
    // Usiamo 16 come base "1.0"
    // Esempio: val=16 -> factor=1.0. val=24 -> factor=1.5
    textScaleFactor = val / 16;
    
    // Aggiorna l'etichetta visuale
    const display = document.getElementById('font-size-value');
    if(display) display.innerText = `${val}`; // Mostriamo il valore "grezzo" all'utente come riferimento
    
    setPref("sagra_fontSize", val);
    
    // Applica subito
    adattaTestoAlContenitore();
}

// --- MODIFICA: Reset corretti
function resetAspetto() { applicaTema('system'); cambiaColore('#1E293B'); }

function resetTesto() { 
    applicaDensita('normal'); 
    const range = document.getElementById('font-size-range');
    if(range) {
        range.value = 16;
        applicaDimensioneTesto(16);
    }
}

function setPref(chiave, valore) {
    localStorage.setItem(NOME_PAGINA + "_" + chiave, valore);
    salvaPreferenzaDB(chiave, valore);
}

function getPref(chiave, def) {
    const val = localStorage.getItem(NOME_PAGINA + "_" + chiave);
    return val !== null ? val : def;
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
    } catch (e) { console.error(e); }
}

// Espone funzioni per l'HTML
window.applicaTema = applicaTema;
window.cambiaColore = cambiaColore;
window.applicaDensita = applicaDensita;
window.applicaDimensioneTesto = applicaDimensioneTesto; // Importante: riesporre questa
window.resetAspetto = resetAspetto;
window.resetTesto = resetTesto;