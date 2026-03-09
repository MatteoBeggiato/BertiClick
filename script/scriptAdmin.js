const urlProxy = "https://mtbg.altervista.org/sagra/proxy.php";
const urlRecupero = "https://mtbg.altervista.org/sagra/api_recupera_preferenze.php";
const NOME_PAGINA = 'admin'; 

let isLoadingPreferences = false;
let privilegi = 0;
let operatoreCorrente = null;
let intervalGuadagno;

// Variabili Grafici Chart.js
let chartCategorie = null;
let chartTipoOrdine = null;
let chartAfflusso = null;
let chartPrezzoMedio = null;

if (typeof Chart !== 'undefined') {
    Chart.defaults.font.family = "'Inter', 'Segoe UI', 'sans-serif'";
    Chart.defaults.font.size = 14; 
}

// 1. Animazione per Barre e Linee (Effetto a cascata)
const ANIMAZIONE_GRAFICI = {
    duration: 900,
    easing: 'easeOutQuart',
    delay: (ctx) => ctx.dataIndex * 40
};

// 2. Animazione specifica per Torte (Effetto apertura/rotazione)
const ANIMAZIONE_TORTA = {
    animateRotate: true, 
    animateScale: true,  
    duration: 1200,      
    easing: 'easeOutQuart'
};

// --- INIT APP ---
document.addEventListener('DOMContentLoaded', () => {
    initPreferenzeUI();

    if (bloccoLoginFinoA > Date.now()) {
        attivaBloccoUI();
    }
    
    // 1. Controllo Sessione
    const sessioneSalvata = sessionStorage.getItem('operatore');

    if (sessioneSalvata) {
        const op = JSON.parse(sessioneSalvata);
        privilegi = op.privilegi || 0;
        
        // Protezione Admin
        if(privilegi == 0) {
            alert("Accesso Negato: Non sei un amministratore.");
            window.location.href = "index.html";
            return;
        }

        document.getElementById("login-overlay").classList.add("hidden");
        if(document.getElementById("user-name-display")) {
            document.getElementById("user-name-display").innerText = op.nome.toUpperCase();
        }
        
        const targetUserField = document.getElementById("target-username");
        if(targetUserField) targetUserField.value = op.username;

        // SERVER-FIRST: Recupero immediato preferenze
        forzaAggiornamentoPreferenze(op.username);
        
        inizializzaApplicazione(); 
    } else {
        // Fallback default
        caricaPreferenzeUI(null); 
        document.getElementById("login-overlay").classList.remove("hidden");
    }

    // 2. Event Listeners Base
    document.getElementById("btn-esegui-login").onclick = tentaLogin;
    document.getElementById("login-password").onkeypress = (e) => { if (e.key === "Enter") tentaLogin(); };
    document.getElementById("logout-btn").onclick = eseguiLogoutCompleto;
    
    const formReg = document.getElementById("formRegistrazione");
    if(formReg) formReg.onsubmit = registraNuovoOperatore;
    const formPass = document.getElementById("formCambiaPassword");
    if(formPass) formPass.onsubmit = eseguiCambioPassword;

    const formBuono = document.getElementById("formBuonoSconto");
    if(formBuono) formBuono.addEventListener('submit', salvaBuonoSconto);

    const closePopupBtn = document.getElementById('close-popup-dettagli');
    if (closePopupBtn) closePopupBtn.onclick = () => document.getElementById('popup-dettagli').classList.add('hidden');

    setupResizer();
    setupAdminPasswordToggle();

    initSidebarClock();
});

// --- FUNZIONE DI AVVIO BUSINESS LOGIC ---
function inizializzaApplicazione() {
    setupFiltriOperatori();
    setupFiltriResoconto();
    setupFiltriAnalisi();
    caricaTuttePortate();
    caricaTabellaBuoni();
    
    // Caricamento dati iniziale
    aggiornaKPILive(); 
    caricaStatisticheGenerali();  
    caricaStatisticheOperatori(); 
    caricaStatisticheAnalisi();   

    clearInterval(intervalGuadagno);
    intervalGuadagno = setInterval(() => {
        aggiornaKPILive(); 
        const histOp = document.getElementById('filtro-storico-operatori');
        if (!histOp || !histOp.checked) caricaStatisticheOperatori();
    }, 10000);
}

// --- SERVER FIRST LOGIC (Preferenze) ---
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

        const sbW = val('sidebarW', 'sidebar_w', '260');
        const gap = val('sidebarGap', 'sidebar_gap', '10');
        regolaLarghezza('sidebar', sbW);
        regolaSpaziaturaSidebar(gap);
        
        if (document.getElementById("range-sidebar")) document.getElementById("range-sidebar").value = sbW;
        if (document.getElementById("range-sidebar-gap")) document.getElementById("range-sidebar-gap").value = gap;

        const font = val('fontSize', 'fontSize', 16);
        applicaDimensioneTesto(font);
        if (document.getElementById("font-size-range")) document.getElementById("font-size-range").value = font;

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
    } catch (e) { console.warn("Save error", e); }
}

function eseguiLogoutCompleto() {
    sessionStorage.clear();
    const prefix = ['cassa_', 'pagamenti_', 'admin_', 'sagra_'];
    Object.keys(localStorage).forEach(key => {
        if (prefix.some(p => key.startsWith(p))) localStorage.removeItem(key);
    });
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
            // Controllo permessi Admin prima di farli entrare
            if (data.privilegi == 0) {
                errorDiv.textContent = "Accesso Negato: Non sei un amministratore.";
                errorDiv.classList.remove("hidden");
                return;
            }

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
            
            // AGGIORNAMENTO UI SPECIFICO PER ADMIN
            if(document.getElementById("user-name-display")) {
                document.getElementById("user-name-display").innerText = data.nome.toUpperCase();
            }
            const targetUserField = document.getElementById("target-username");
            if(targetUserField) targetUserField.value = username;

            inizializzaApplicazione();
            showNotification("Benvenuto/a " + data.nome + "!", "success");
        } else {
            // Salva il tentativo fallito nel browser
            tentativiLogin++;
            localStorage.setItem('tentativi_login', tentativiLogin);
            
            if (tentativiLogin >= 5) {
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
    
    const secondiIniziali = Math.ceil((bloccoLoginFinoA - Date.now()) / 1000);
    if (secondiIniziali > 0) {
        errorDiv.textContent = `Troppi tentativi falliti. Riprova tra ${secondiIniziali} secondi.`;
        errorDiv.classList.remove("hidden");
    }
    
    timerBloccoLogin = setInterval(() => {
        const ora = Date.now();
        if (ora >= bloccoLoginFinoA) {
            clearInterval(timerBloccoLogin);
            btnLogin.disabled = false;
            btnLogin.style.opacity = "1";
            btnLogin.style.cursor = "pointer";
            errorDiv.classList.add("hidden");
            
            tentativiLogin = 0;
            bloccoLoginFinoA = 0;
            localStorage.removeItem('tentativi_login');
            localStorage.removeItem('blocco_fino_a');
        } else {
            const secondiRimasti = Math.ceil((bloccoLoginFinoA - ora) / 1000);
            errorDiv.textContent = `Troppi tentativi falliti. Riprova tra ${secondiRimasti} secondi.`;
        }
    }, 1000);
}

// --- APPLICAZIONE GRAFICA ---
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
    
    if(document.getElementById('theme-dark')) document.getElementById('theme-dark').checked = (tema === 'dark');
    if(document.getElementById('theme-light')) document.getElementById('theme-light').checked = (tema === 'light');
    if(document.getElementById('theme-system')) document.getElementById('theme-system').checked = (tema === 'system');

    setTimeout(() => {
        [chartCategorie, chartTipoOrdine, chartAfflusso, chartPrezzoMedio].forEach(c => { if(c) c.resize(); });
    }, 150);

    setPref("theme_pref", tema);
}

function cambiaColore(colore) {
    document.documentElement.style.setProperty('--accent-color', colore);
    if(colore.toUpperCase() === '#1E293B') document.documentElement.style.setProperty('--accent-orange', '#F59E0B');
    else document.documentElement.style.setProperty('--accent-orange', colore);

    const picker = document.getElementById('custom-color-picker');
    if(picker && colore.toUpperCase() !== '#1E293B') picker.value = colore;
    setPref("accent", colore);
}

function applicaDimensioneTesto(val) {
    document.documentElement.style.setProperty('--app-font-size', `${val}px`);
    if(document.getElementById('font-size-value')) document.getElementById('font-size-value').innerText = `${val}px`;
    setPref("fontSize", val);
}

function regolaLarghezza(target, val) {
    if(target === 'sidebar') {
        document.documentElement.style.setProperty('--sidebar-width', `${val}px`);
        if(document.getElementById('sidebar-width-val')) document.getElementById('sidebar-width-val').innerText = `${val}px`;
        setPref("sidebar_w", val);
    }
}

function regolaSpaziaturaSidebar(val) {
    document.documentElement.style.setProperty('--sidebar-gap', `${val}px`);
    if(document.getElementById('sidebar-gap-val')) document.getElementById('sidebar-gap-val').innerText = `${val}px`;
    setPref("sidebar_gap", val);
}

function resetAspetto() {
    applicaTema('system');
    cambiaColore('#1E293B');
    const auto = document.getElementById('theme-system'); if(auto) auto.checked = true;
}

function resetDimensioni() { 
    regolaLarghezza('sidebar', 260); regolaSpaziaturaSidebar(10); 
    if(document.getElementById("range-sidebar")) document.getElementById("range-sidebar").value = 260; 
    if(document.getElementById("range-sidebar-gap")) document.getElementById("range-sidebar-gap").value = 10; 
}

function resetTesto() { 
    applicaDimensioneTesto(16); 
    if(document.getElementById("font-size-range")) document.getElementById("font-size-range").value = 16; 
}

// --- LOGICA BUSINESS ADMIN ---

function setupFiltriResoconto() {
    const inputDal = document.getElementById("resoconto-dal");
    const inputAl = document.getElementById("resoconto-al");
    const btnOggi = document.getElementById("btn-resoconto-oggi");
    const switchHist = document.getElementById("filtro-storico-resoconto");
    const today = new Date().toISOString().split('T')[0];

    if (inputDal && !inputDal.value) {
        const date = new Date();
        inputDal.value = new Date(date.getFullYear(), date.getMonth(), 1).toISOString().split('T')[0];
    }
    if (inputAl && !inputAl.value) inputAl.value = today;

    const refresh = () => {
        if (switchHist) switchHist.checked = false;
        if(inputDal.value > inputAl.value) inputAl.value = inputDal.value;
        caricaStatisticheGenerali();
    };

    if(inputDal && inputAl) { inputDal.onchange = refresh; inputAl.onchange = refresh; }

    if (switchHist) {
        switchHist.onchange = (e) => {
            const isChecked = e.target.checked;
            if (inputDal) inputDal.disabled = isChecked;
            if (inputAl) inputAl.disabled = isChecked;
            if (btnOggi) btnOggi.disabled = isChecked;
            caricaStatisticheGenerali();
        };
    }

    if (btnOggi) {
        btnOggi.onclick = () => {
            inputDal.value = today; inputAl.value = today;
            if (switchHist) switchHist.checked = false;
            inputDal.disabled = false; inputAl.disabled = false;
            caricaStatisticheGenerali();
            btnOggi.classList.add('active-click');
            setTimeout(() => btnOggi.classList.remove('active-click'), 200);
        };
    }
}

function setupFiltriOperatori() {
    const dal = document.getElementById('filtro-operatori-dal');
    const al = document.getElementById('filtro-operatori-al');
    const btn = document.getElementById('btn-operatori-oggi');
    const hist = document.getElementById('filtro-storico-operatori');
    const today = new Date().toISOString().split('T')[0];

    if (dal && al) {
        dal.value = today; dal.max = today; al.value = today; al.max = today;
        const refresh = () => { if (hist) hist.checked = false; if(dal.value > al.value) al.value = dal.value; caricaStatisticheOperatori(); };
        dal.onchange = refresh; al.onchange = refresh;
    }
    if (btn) btn.onclick = () => { dal.value = today; al.value = today; if(hist) hist.checked=false; dal.disabled=false; al.disabled=false; caricaStatisticheOperatori(); btn.classList.add('active-click'); setTimeout(()=>btn.classList.remove('active-click'),200); };
    if (hist) hist.onchange = (e) => { const chk = e.target.checked; dal.disabled=chk; al.disabled=chk; btn.disabled=chk; caricaStatisticheOperatori(); };
}

function getParametriOperatori() {
    const h = document.getElementById('filtro-storico-operatori');
    if (h && h.checked) return { mode: 'all' };
    const dal = document.getElementById('filtro-operatori-dal');
    const al = document.getElementById('filtro-operatori-al');
    const today = new Date().toISOString().split('T')[0];
    return { mode: 'range', dal: dal ? dal.value : today, al: al ? al.value : today };
}

async function caricaStatisticheGenerali() {
    const inputDal = document.getElementById("resoconto-dal");
    const inputAl = document.getElementById("resoconto-al");
    const switchHist = document.getElementById("filtro-storico-resoconto");
    
    let queryString = "";
    if (switchHist && switchHist.checked) queryString = "&storico=true";
    else if (inputDal && inputAl) queryString = `&dal=${inputDal.value}&al=${inputAl.value}`;

    try {
        const response = await fetch(`${urlProxy}?api_type=statistiche_guadagno${queryString}`);
        const data = await response.json();
        const fmtVal = new Intl.NumberFormat('it-IT', { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const fmtNum = new Intl.NumberFormat('it-IT', { useGrouping: true });
        const tbody = document.getElementById("tableBodyGuadagno");
        if(tbody) tbody.innerHTML = '';

        let tG=0, tF=0, tO=0, tC=0, tA=0;

        if (data.statistiche_giorno && data.statistiche_giorno.length > 0) {
            data.statistiche_giorno.forEach(s => {
                tG++;
                const fatt = parseFloat(s.Guadagno) || 0;
                const nOrd = parseInt(s.NumOrdini) || 0;
                const nCop = parseInt(s.NumCoperti) || 0;
                const nAsp = parseInt(s.NumAsporto) || 0;
                const sMed = nOrd > 0 ? (fatt / nOrd) : 0;
                tF += fatt; tO += nOrd; tC += nCop; tA += nAsp;
                if(tbody) tbody.innerHTML += `<tr><td>${s.Data}</td><td class="text-right font-weight-bold">${fmtVal.format(fatt)} €</td><td class="text-center">${fmtNum.format(nOrd)}</td><td class="text-right">${fmtVal.format(sMed)} €</td><td class="text-center">${fmtNum.format(nCop)}</td><td class="text-center">${fmtNum.format(nAsp)}</td></tr>`;
            });
        } else if(tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">Nessun dato</td></tr>';

        const medTot = tO > 0 ? (tF / tO) : 0;
        if(document.getElementById("foot-count-data")) document.getElementById("foot-count-data").textContent = `${tG} gg`;
        if(document.getElementById("foot-tot-fatturato")) document.getElementById("foot-tot-fatturato").textContent = `${fmtVal.format(tF)} €`;
        if(document.getElementById("foot-tot-ordini")) document.getElementById("foot-tot-ordini").textContent = fmtNum.format(tO);
        if(document.getElementById("foot-avg-scontrino")) document.getElementById("foot-avg-scontrino").textContent = `${fmtVal.format(medTot)} €`;
        if(document.getElementById("foot-tot-coperti")) document.getElementById("foot-tot-coperti").textContent = fmtNum.format(tC);
        if(document.getElementById("foot-tot-asporto")) document.getElementById("foot-tot-asporto").textContent = fmtNum.format(tA);
    } catch (e) { console.error(e); }
}

async function caricaStatisticheOperatori() {
    const params = getParametriOperatori();
    let qs = params.mode === 'all' ? `&storico=true` : `&dal=${params.dal}&al=${params.al}`;
    try {
        const response = await fetch(`${urlProxy}?api_type=operatori${qs}`);
        const data = await response.json();
        const tbody = document.getElementById('stats-operatori-body');
        if(!tbody) return;
        tbody.innerHTML = '';
        if(!data.operatori || data.operatori.length === 0) tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">Nessun dato</td></tr>';
        else {
            data.operatori.forEach(op => {
                tbody.innerHTML += `<tr><td><strong>${op.Username}</strong></td><td class="text-center"><span class="badge badge-blue clickable-badge" onclick="mostraDettagliOperatore('${op.Username}', 'creati')">${op.OrdiniCreati}</span></td><td class="text-center"><span class="badge badge-green clickable-badge" onclick="mostraDettagliOperatore('${op.Username}', 'incassati')">${op.OrdiniIncassati}</span></td><td class="text-right font-weight-bold">€ ${parseFloat(op.EuroIncassati).toFixed(2)}</td></tr>`;
            });
        }
        const log = document.getElementById('log-anomalie-list');
        log.innerHTML = '';
        if (data.anomalie && data.anomalie.length > 0) {
            data.anomalie.forEach(l => { log.innerHTML += `<div class="log-item"><i class="fa-solid fa-circle-exclamation text-danger"></i> <div><strong>${l.Operatore}</strong> ha annullato ordine #${l.IDOrdine} <br><small>${l.DataFormattata}</small></div></div>`; });
        } else log.innerHTML = '<div class="text-center p-3 text-muted">Nessuna anomalia.</div>';
    } catch (e) { console.error(e); }
}

async function mostraDettagliOperatore(username, tipo) {
    const popup = document.getElementById('popup-dettagli');
    const tbody = document.getElementById('popup-dettagli-body');
    const titolo = document.getElementById('popup-dettagli-titolo');
    popup.classList.remove('hidden');
    titolo.innerText = `Ordini ${tipo} da ${username}`;
    tbody.innerHTML = '<tr><td colspan="4" class="text-center">Caricamento...</td></tr>';
    
    const params = getParametriOperatori();
    let qs = `&user=${username}&type=${tipo}` + (params.mode === 'all' ? `&storico=true` : `&dal=${params.dal}&al=${params.al}`);
    
    try {
        const url = `https://mtbg.altervista.org/sagra/api_dettagli_operatore.php?${qs}`;
        const res = await fetch(url);
        const ordini = await res.json();
        tbody.innerHTML = '';
        if (!ordini || ordini.length === 0) tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">Nessun ordine.</td></tr>';
        else {
            ordini.forEach(o => { tbody.innerHTML += `<tr><td>#${o.IDOrdine}</td><td>${o.Cliente || '---'}</td><td>${o.DataFormattata}</td><td class="text-right"><strong>€ ${parseFloat(o.Totale).toFixed(2)}</strong></td></tr>`; });
        }
    } catch (e) { tbody.innerHTML = '<tr><td colspan="4" class="text-center text-danger">Errore.</td></tr>'; }
}

// 3. Analisi e Grafici
function setupFiltriAnalisi() {
    const inputDal = document.getElementById('filtro-analisi-dal');
    const inputAl = document.getElementById('filtro-analisi-al');
    const btnOggi = document.getElementById('btn-analisi-oggi');
    const switchHist = document.getElementById('filtro-storico-analisi');
    const today = new Date().toISOString().split('T')[0];

    if (inputDal && inputAl) {
        inputDal.value = today;
        inputAl.value = today;
        inputDal.max = today;
        inputAl.max = today;

        const refreshAnalisi = () => {
            if (switchHist) switchHist.checked = false;
            if(inputDal.value > inputAl.value) inputAl.value = inputDal.value;
            caricaStatisticheAnalisi();
        };

        inputDal.onchange = refreshAnalisi;
        inputAl.onchange = refreshAnalisi;
    }

    if (btnOggi) {
        btnOggi.onclick = () => {
            inputDal.value = today;
            inputAl.value = today;
            if (switchHist) switchHist.checked = false;
            inputDal.disabled = false;
            inputAl.disabled = false;
            caricaStatisticheAnalisi();
            
            btnOggi.classList.add('active-click');
            setTimeout(() => btnOggi.classList.remove('active-click'), 200);
        };
    }

    if (switchHist) {
        switchHist.onchange = (e) => {
            const isChecked = e.target.checked;
            if (inputDal) inputDal.disabled = isChecked;
            if (inputAl) inputAl.disabled = isChecked;
            if (btnOggi) btnOggi.disabled = isChecked;
            caricaStatisticheAnalisi();
        };
    }
}

function getParametriAnalisi() {
    const h = document.getElementById('filtro-storico-analisi');
    if (h && h.checked) return { mode: 'all' };
    const dal = document.getElementById('filtro-analisi-dal');
    const al = document.getElementById('filtro-analisi-al');
    const today = new Date().toISOString().split('T')[0];
    return { mode: 'range', dal: dal ? dal.value : today, al: al ? al.value : today };
}

function caricaStatisticheAnalisi() {
    if (typeof Chart !== 'undefined') {
        caricaGraficiTemporali();
        caricaApprofondimentiVendite();
    }
}

async function caricaGraficiTemporali() {
    const params = getParametriAnalisi();
    
    let queryString = "";
    if (params.mode === 'all') {
        queryString = "&storico=true";
    } else {
        queryString = `&dal=${params.dal}&al=${params.al}`;
    }

    try {
        const response = await fetch(`${urlProxy}?api_type=grafici${queryString}`);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();
        
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const gridColor = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
        const textColor = isDark ? '#94A3B8' : '#64748B';

        const ctxAff = document.getElementById('chartAfflusso');
        if (ctxAff) {
            if (chartAfflusso) chartAfflusso.destroy();

            if (data.orari && data.orari.length > 0) {
                const datiCoperto = data.conteggio_coperto || data.conteggio_ordini || [];
                const datiAsporto = data.conteggio_asporto || new Array(data.orari.length).fill(0);
                const datiTotali = datiCoperto.map((val, i) => parseInt(val) + parseInt(datiAsporto[i]));

                chartAfflusso = new Chart(ctxAff.getContext('2d'), {
                    type: 'line', 
                    data: {
                        labels: data.orari,
                        datasets: [
                            { label: 'Totale Ordini', data: datiTotali, borderColor: '#C084FC', backgroundColor: 'rgba(192, 132, 252, 0.2)', fill: true, tension: 0.4 },
                            { label: 'Coperto', data: datiCoperto, borderColor: '#60A5FA', backgroundColor: 'rgba(96, 165, 250, 0.2)', fill: true, tension: 0.4 },
                            { label: 'Asporto', data: datiAsporto, borderColor: '#FBBF24', backgroundColor: 'rgba(251, 191, 36, 0.2)', fill: true, tension: 0.4 }
                        ]
                    },
                    options: {
                        responsive: true, maintainAspectRatio: false,
                        interaction: { mode: 'index', intersect: false },
                        plugins: {
                            legend: { display: true, labels: { color: textColor } },
                            title: { display: true, text: 'AFFLUSSO ORARIO', color: textColor, font: { family: "'Segoe UI', sans-serif", size: 14, weight: '600' } },
                            tooltip: { mode: 'index', intersect: false }
                        },
                        scales: { 
                            y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor } }, 
                            x: { grid: { display: false }, ticks: { color: textColor } } 
                        }
                    }
                });
            } else { mostraMessaggioVuoto(ctxAff, "Nessun dato per il periodo"); }
        }

        const ctxPrz = document.getElementById('chartPrezzoMedio');
        if (ctxPrz) {
            if (chartPrezzoMedio) chartPrezzoMedio.destroy();
            
            if (data.orari && data.orari.length > 0) {
                const guadagniOrari = data.orari.map((_, i) => {
                    const pMedio = parseFloat(data.prezzi_medi[i]) || 0;
                    const nOrdini = parseInt(data.conteggio_ordini[i]) || 0;
                    return pMedio * nOrdini;
                });

                chartPrezzoMedio = new Chart(ctxPrz.getContext('2d'), {
                    type: 'bar', 
                    data: {
                        labels: data.orari,
                        datasets: [{ label: 'Fatturato Orario', data: guadagniOrari, backgroundColor: '#34D399', borderRadius: 4, barPercentage: 0.6 }]
                    },
                    options: { 
                        responsive: true, maintainAspectRatio: false,
                        plugins: { 
                            legend: { display: false }, 
                            title: { display: true, text: 'GUADAGNO TOTALE PER ORA', color: textColor, font: { family: "'Segoe UI', sans-serif", size: 14, weight: '600' } },
                            tooltip: {
                                callbacks: {
                                    label: function(context) {
                                        let label = context.dataset.label || '';
                                        if (label) { label += ': '; }
                                        if (context.parsed.y !== null) {
                                            label += new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(context.parsed.y);
                                        }
                                        return label;
                                    }
                                }
                            }
                        }, 
                        scales: { 
                            y: { grid: { color: gridColor }, ticks: { color: textColor } }, 
                            x: { grid: { display: false }, ticks: { color: textColor } } 
                        }
                    }
                });
            } else { mostraMessaggioVuoto(ctxPrz, "Nessun dato"); }
        }

    } catch (e) { 
        console.error("ERRORE GRAVE caricamento grafici:", e); 
        const ctxAff = document.getElementById('chartAfflusso');
        if(ctxAff) mostraMessaggioVuoto(ctxAff, "Errore Caricamento Dati");
    }
}

async function caricaApprofondimentiVendite() {
    const params = getParametriAnalisi();
    let queryString = "";
    if (params.mode === 'all') { queryString = "&storico=true"; } 
    else { queryString = `&dal=${params.dal}&al=${params.al}`; }

    try {
        const res = await fetch(`${urlProxy}?api_type=stat_avanzate${queryString}`);
        const data = await res.json();
        
        const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = isDarkMode ? '#94A3B8' : '#64748B';

        const ctxCat = document.getElementById('chartCategorie');
        if (ctxCat) {
            if (chartCategorie) chartCategorie.destroy();
            const haDati = data.categorie && data.categorie.some(x => parseFloat(x.Incasso) > 0);
            if (haDati) {
                chartCategorie = new Chart(ctxCat, {
                    type: 'pie',
                    data: {
                        labels: data.categorie.map(x => x.Categoria),
                        datasets: [{ data: data.categorie.map(x => parseFloat(x.Incasso)), backgroundColor: ['#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6', '#06B6D4'], borderWidth: 0, hoverOffset: 10 }]
                    },
                    options: {
                        responsive: true, maintainAspectRatio: false, animation: ANIMAZIONE_TORTA, 
                        plugins: {
                            legend: { position: 'right', labels: { color: textColor, font: { family: "'Inter', sans-serif", size: 13 } } },
                            tooltip: { callbacks: { label: function(context) { if (context.raw !== null) { return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(context.raw); } return ''; } } }
                        }
                    }
                });
            } else { mostraMessaggioVuoto(ctxCat, "Nessun dato"); }
        }

        const ctxTyp = document.getElementById('chartTipoOrdine');
        if (ctxTyp && data.tipo_ordine) {
            const vA = parseInt(data.tipo_ordine.Asporto) || 0;
            const vT = parseInt(data.tipo_ordine.Tavolo) || 0;
            const totale = vA + vT;

            if (chartTipoOrdine) chartTipoOrdine.destroy();

            const datasetData = totale > 0 ? [vT, vA] : [1];
            const datasetColors = totale > 0 ? ['#3B82F6', '#F59E0B'] : [isDarkMode ? '#334155' : '#E2E8F0'];
            const labels = totale > 0 ? ['Tavolo', 'Asporto'] : ['Nessun Ordine'];

            chartTipoOrdine = new Chart(ctxTyp, {
                type: 'doughnut',
                data: { labels: labels, datasets: [{ data: datasetData, backgroundColor: datasetColors, borderWidth: 0, hoverOffset: totale > 0 ? 4 : 0 }] },
                options: {
                    responsive: true, maintainAspectRatio: false, cutout: '70%', animation: ANIMAZIONE_TORTA,
                    plugins: {
                        legend: { position: 'bottom', display: totale > 0, labels: { color: textColor } },
                        tooltip: { enabled: totale > 0, callbacks: { label: function(context) { if (context.raw !== null) { return context.raw; } return ''; } } }, 
                        title: { display: totale === 0, text: 'Nessun Ordine', position: 'bottom', color: textColor }
                    }
                }
            });
        }

        const tb = document.getElementById('topPiattiBody');
        if(tb) {
            tb.innerHTML = '';
            if(!data.top_piatti || data.top_piatti.length === 0) {
                tb.innerHTML = '<tr><td colspan="2" class="text-center text-muted">Nessun dato</td></tr>';
            } else {
                data.top_piatti.forEach((i, idx) => {
                    const icon = idx === 0 ? '🥇' : (idx === 1 ? '🥈' : (idx === 2 ? '🥉' : ''));
                    tb.innerHTML += `<tr>
                        <td class="font-weight-bold">${icon} ${i.Portata}</td>
                        <td class="text-right font-weight-bold text-accent-blue">${i.Qta}</td>
                    </tr>`;
                });
            }
        }
    } catch (e) { console.error("Errore Caricamento Approfondimenti:", e); }
}

function mostraMessaggioVuoto(canvas, text) {
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94A3B8';
    ctx.font = "14px Inter";
    ctx.fillText(text, width / 2, height / 2);
}

// 4. Altro
function toggleCard(headerEl) {
    headerEl.classList.toggle('collapsed');
    const content = headerEl.nextElementSibling;
    content.classList.toggle('hide');
    setTimeout(() => {
        [chartCategorie, chartTipoOrdine, chartAfflusso, chartPrezzoMedio].forEach(c => { if(c) c.resize(); });
    }, 150);
}

async function caricaTuttePortate() {
    try {
        const res = await fetch(`${urlProxy}?api_type=portate`); const data = await res.json();
        data.forEach(p => {
            const input = document.querySelector(`input[name="${p.IDPortata}"]`);
            if(input) input.checked = (p.Disponibile == 1); else creaElementoPortata(p);
        });
    } catch (e) { console.error(e); }
}

function creaElementoPortata(p) {
    const div = document.createElement("div"); 
    div.className = "disponibilita";
    div.innerHTML = `<label>${p.Descrizione}</label><label class="switch"><input type="checkbox" name="${p.IDPortata}" ${p.Disponibile==1?'checked':''} onclick="cambiaDisponibilita(${p.IDPortata})"><span class="slider round"></span></label>`;
    
    const cat = (p.Categoria || 'varie').toLowerCase();
    let dest = ".portateContainer"; 

    if (cat.includes("bevan")) { dest = ".bevandeContainer"; } 
    else if (cat.includes("contor")) { dest = ".contorniContainer"; } 
    else if (cat.includes("varie")) { dest = ".varieContainer"; }

    const c = document.querySelector(dest) || document.querySelector(".portateContainer");
    if(c) c.appendChild(div);
}

async function cambiaDisponibilita(id) { 
    try {
        const res = await fetch(`${urlProxy}?api_type=modifica_disponibilita`, { method: 'POST', body: JSON.stringify({ IDPortata: id }) });
        const d = await res.json(); if(d.success) showNotification("Aggiornato!", "success");
    } catch(e) { showNotification("Errore", "error"); }
}

async function registraNuovoOperatore(e) {
    e.preventDefault();
    const u=document.getElementById("username").value.trim(), n=document.getElementById("nome").value.trim(), c=document.getElementById("cognome").value.trim(), p=document.getElementById("password").value.trim(), cp=document.getElementById("conf-password").value.trim(), r=document.getElementById("ruolo").value, ap=document.getElementById("admin-password").value.trim();
    if (!u||!n||!c||!p||!cp) return showNotification("Compila tutto", "warning");
    if (p!==cp) return showNotification("Password diverse", "error");
    const adminUser = JSON.parse(sessionStorage.getItem('operatore')).username;
    try {
        const res = await fetch(`${urlProxy}?api_type=inserisci_utente`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username:u, nome:n, cognome:c, password:p, privilegi:r, adminUser, adminPass:ap }) });
        const d = await res.json(); if(d.success) { showNotification("Utente creato!", "success"); document.getElementById("formRegistrazione").reset(); } else showNotification(d.message, "error");
    } catch(err) { showNotification("Errore", "error"); }
}

async function eseguiCambioPassword(e) {
    e.preventDefault();
    const u=document.getElementById("target-username").value.trim(), o=document.getElementById("old-password").value.trim(), n=document.getElementById("new-password").value.trim(), c=document.getElementById("conf-new-password").value.trim();
    if (!u||!o||!n||!c) return showNotification("Compila tutto", "warning");
    if (n!==c) return showNotification("Password diverse", "error");
    try {
        const res = await fetch(`${urlProxy}?api_type=cambia_password`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username:u, oldPass:o, newPass:n }) });
        const d = await res.json(); if(d.success) { showNotification("Password cambiata!", "success"); document.getElementById("formCambiaPassword").reset(); document.getElementById("target-username").value = u; } else showNotification(d.message, "error");
    } catch(err) { showNotification("Errore", "error"); }
}

function setupAdminPasswordToggle() {
    const role = document.getElementById("ruolo"); const box = document.getElementById("admin-confirm-box"); const inp = document.getElementById("admin-password");
    if(role) role.onchange = function() { if(this.value == "1") { box.classList.remove("hidden"); inp.required = true; } else { box.classList.add("hidden"); inp.required = false; inp.value=""; } };
}

function setupResizer() {
    const resizer = document.getElementById('dragMe');
    const left = document.getElementById('left-col');
    const grid = document.getElementById('resizable-grid');
    if(!resizer || !left || !grid) return;
    
    let startX, startW;
    const onMove = (e) => {
        const cx = e.touches ? e.touches[0].clientX : e.clientX;
        const nw = startW + (cx - startX);
        const totalWidth = grid.clientWidth;
        const minRightWidth = 280; 
        const maxLeftWidth = totalWidth - 20 - minRightWidth;
        if(nw > 400 && nw < maxLeftWidth) { grid.style.gridTemplateColumns = `${nw}px 20px 1fr`; }
    };
    
    const onUp = () => {
        resizer.classList.remove('resizing');
        document.body.classList.remove('resizing-cursor');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onUp);
    };
    
    const onDown = (e) => {
        if (e.button !== 0 && !e.touches) return; 
        startX = e.touches ? e.touches[0].clientX : e.clientX;
        startW = left.getBoundingClientRect().width;
        resizer.classList.add('resizing');
        document.body.classList.add('resizing-cursor');
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        document.addEventListener('touchmove', onMove, { passive: false });
        document.addEventListener('touchend', onUp);
    };
    resizer.addEventListener('mousedown', onDown);
    resizer.addEventListener('touchstart', onDown, { passive: false });
}

function showNotification(msg, type = 'success') {
    const esistente = document.querySelector('.toast-notification'); if (esistente) esistente.remove();
    const div = document.createElement("div"); div.className = "toast-notification";
    div.style.cssText = `position: fixed; bottom: 30px; left: 50%; transform: translateX(-50%); background: ${type === 'error' ? 'var(--danger)' : (type === 'warning' ? 'var(--accent-orange)' : 'var(--success)')}; color: white; padding: 12px 30px; border-radius: 30px; box-shadow: 0 10px 25px rgba(0,0,0,0.2); font-size: 1rem; font-weight: 600; z-index: 999999; animation: slideUpCenter 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275); display: flex; align-items: center; gap: 10px; pointer-events: none;`;
    div.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-circle-exclamation' : 'fa-triangle-exclamation')}"></i> <span>${msg}</span>`;
    document.body.appendChild(div); setTimeout(() => { div.style.opacity = "0"; div.style.transform = "translate(-50%, 20px)"; setTimeout(() => div.remove(), 400); }, 3000);
}

async function aggiornaKPILive() {
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = now.getFullYear();
    const oggiStr = `${d}/${m}/${y}`;

    try {
        const response = await fetch(`${urlProxy}?api_type=statistiche_guadagno`); 
        const data = await response.json();
        let targetFatturato = 0, targetOrdini = 0, targetCoperti = 0, targetAsporti = 0;

        if (data.statistiche_giorno) {
            const datiOggi = data.statistiche_giorno.find(g => g.Data === oggiStr);
            if (datiOggi) { 
                targetFatturato = parseFloat(datiOggi.Guadagno) || 0; 
                targetOrdini = parseInt(datiOggi.NumOrdini) || 0; 
                targetCoperti = parseInt(datiOggi.NumCoperti) || 0;
                targetAsporti = parseInt(datiOggi.NumAsporto) || 0;
            }
        }
        const targetMedia = targetOrdini > 0 ? (targetFatturato / targetOrdini) : 0;
        const parseCurrent = (id) => {
            const el = document.getElementById(id);
            if(!el) return 0;
            const val = el.textContent.replace('€', '').replace(/\./g, '').replace(',', '.').trim();
            return parseFloat(val) || 0;
        };

        animateValue("kpi-incasso", parseCurrent("kpi-incasso"), targetFatturato, 800, true);
        animateValue("kpi-ordini", parseCurrent("kpi-ordini"), targetOrdini, 800, false);
        animateValue("kpi-scontrino", parseCurrent("kpi-scontrino"), targetMedia, 800, true);
        animateValue("kpi-coperti", parseCurrent("kpi-coperti"), targetCoperti, 800, false);
        animateValue("kpi-asporto", parseCurrent("kpi-asporto"), targetAsporti, 800, false);
    } catch (e) { console.error("Errore KPI:", e); }
}

function animateValue(id, start, end, duration, isFloat = false) {
    const obj = document.getElementById(id);
    if (!obj) return;
    if (start === end) { obj.innerHTML = isFloat ? end.toFixed(2).replace('.', ',') : end; return; }
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        const val = progress * (end - start) + start;
        if (isFloat) { obj.innerHTML = val.toFixed(2).replace('.', ','); } else { obj.innerHTML = Math.floor(val); }
        if (progress < 1) { window.requestAnimationFrame(step); } else {
            if (isFloat) { obj.innerHTML = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2 }).format(end); } else { obj.innerHTML = end; }
        }
    };
    window.requestAnimationFrame(step);
}

// =========================================
// LOGICA GESTIONE BUONI SCONTO
// =========================================

async function caricaTabellaBuoni() {
    try {
        const response = await fetch(`${urlProxy}?api_type=lista_buoni`);
        const data = await response.json();
        const tbody = document.getElementById("tabella-buoni-body");
        if (!tbody) return;

        tbody.innerHTML = "";
        
        if (!data.success || !data.buoni || data.buoni.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">Nessun buono sconto presente.</td></tr>';
            return;
        }

        data.buoni.forEach(b => {
            const isAttivo = b.Attivo == 1;
            const scaduto = b.DataScadenza && new Date(b.DataScadenza) < new Date();
            const esaurito = b.LimiteUtilizzi !== null && b.UtilizziAttuali >= b.LimiteUtilizzi;
            
            let statusBadge = '';
            if (!isAttivo) statusBadge = '<span class="badge" style="background:var(--danger)">DISATTIVO</span>';
            else if (scaduto) statusBadge = '<span class="badge" style="background:var(--text-muted)">SCADUTO</span>';
            else if (esaurito) statusBadge = '<span class="badge" style="background:var(--accent-orange)">ESAURITO</span>';
            else statusBadge = '<span class="badge badge-green">ATTIVO</span>';

            const valoreStr = b.Tipo === 'PERCENTUALE' ? `${parseFloat(b.Valore)}%` : `€ ${parseFloat(b.Valore).toFixed(2)}`;
            const utilizziStr = b.LimiteUtilizzi ? `${b.UtilizziAttuali} / ${b.LimiteUtilizzi}` : `${b.UtilizziAttuali} / ∞`;
            const jsonB = JSON.stringify(b).replace(/'/g, "&#39;").replace(/"/g, "&quot;");
            
            const spesaMinStr = b.SpesaMinima > 0 ? `€ ${parseFloat(b.SpesaMinima).toFixed(2)}` : '-';
            const noteStr = b.Note ? b.Note : '-';

            tbody.innerHTML += `
                <tr style="${(!isAttivo || scaduto || esaurito) ? 'opacity: 0.6;' : ''}">
                    <td class="font-weight-bold">${b.Codice}</td>
                    <td class="text-right font-weight-bold text-accent-blue">${valoreStr}</td>
                    <td class="text-right text-muted">${spesaMinStr}</td>
                    <td class="text-center">${utilizziStr}</td>
                    <td class="text-muted" style="max-width: 150px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${noteStr}">${noteStr}</td>
                    <td class="text-center">${statusBadge}</td>
                    <td class="text-center">
                        <div style="display: flex; gap: 8px; justify-content: center;">
                            <button onclick="modificaBuono('${jsonB}')" class="btn-modern btn-outline btn-small" title="Modifica">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            <button onclick="eliminaBuono(${b.IDBuono}, '${b.Codice}')" class="btn-modern btn-outline btn-small" title="Elimina" style="color: var(--danger); border-color: rgba(239, 68, 68, 0.3);">
                                    <i class="fa-solid fa-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        });
    } catch (e) {
        console.error("Errore caricamento buoni:", e);
    }
}

// 1. Funzione Helper per il popup di Conferma (Pari pari da scriptIndex.js)
function popupConferma(msg, callback) {
    document.getElementById("popup-text").innerHTML = msg; // Uso innerHTML per supportare i tag <b>
    document.getElementById("popup").classList.remove("hidden");
    
    const closePopup = () => { 
        document.getElementById("popup").classList.add("hidden"); 
        document.removeEventListener("click", outsideClickListener); 
    };
    
    const outsideClickListener = (e) => { 
        if (!e.target.closest(".popup-content")) closePopup(); 
    };
    
    setTimeout(() => document.addEventListener("click", outsideClickListener), 50);
    
    document.getElementById("popup-confirm").onclick = () => { 
        closePopup(); 
        callback(); 
    };
    document.getElementById("popup-cancel").onclick = closePopup;
}

// 2. La funzione di eliminazione che usa il popup
function eliminaBuono(id, codice) {
    const messaggio = `Sei sicuro di voler eliminare definitivamente il buono <b style="color: var(--text-primary)">${codice}</b>?<br>L'operazione non è reversibile.`;
    
    popupConferma(messaggio, async () => {
        try {
            const response = await fetch(`${urlProxy}?api_type=elimina_buono`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: id })
            });
            
            const data = await response.json();
            
            if (data.success) {
                showNotification("Buono eliminato!", "success");
                caricaTabellaBuoni();
            } else {
                showNotification(data.message || "Errore durante l'eliminazione", "error");
            }
        } catch (e) {
            showNotification("Errore di connessione", "error");
            console.error(e);
        }
    });
}

async function salvaBuonoSconto(e) {
    e.preventDefault();
    
    let limVal = document.getElementById("buono-limite").value.trim();
    let scaVal = document.getElementById("buono-scadenza").value.trim();

    const payload = {
        id: document.getElementById("buono-id").value,
        codice: document.getElementById("buono-codice").value.trim().toUpperCase(),
        tipo: document.getElementById("buono-tipo").value,
        valore: parseFloat(document.getElementById("buono-valore").value) || 0,
        spesa_minima: parseFloat(document.getElementById("buono-spesa-minima").value) || 0,
        limite: limVal === "" ? null : parseInt(limVal),
        scadenza: scaVal === "" ? null : scaVal,
        attivo: document.getElementById("buono-attivo").checked ? 1 : 0,
        note: document.getElementById("buono-note").value.trim()
    };

    if (!payload.codice || !payload.valore) {
        return showNotification("Inserisci Codice e Valore", "warning");
    }

    try {
        const response = await fetch(`${urlProxy}?api_type=salva_buono`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await response.json();
        
        if (data.success) {
            showNotification(payload.id ? "Buono aggiornato!" : "Buono creato!", "success");
            resetFormBuono();
            caricaTabellaBuoni();
        } else {
            showNotification(data.message || "Errore durante il salvataggio", "error");
        }
    } catch (e) {
        showNotification("Errore di connessione", "error");
        console.error(e);
    }
}

function modificaBuono(jsonString) {
    const b = JSON.parse(jsonString);
    document.getElementById("titolo-form-buono").innerHTML = `<span class="text-accent-orange">Modifica:</span> ${b.Codice}`;
    document.getElementById("buono-id").value = b.IDBuono;
    document.getElementById("buono-codice").value = b.Codice;
    document.getElementById("buono-tipo").value = b.Tipo;
    document.getElementById("buono-valore").value = parseFloat(b.Valore);
    document.getElementById("buono-spesa-minima").value = parseFloat(b.SpesaMinima);
    document.getElementById("buono-limite").value = b.LimiteUtilizzi !== null ? b.LimiteUtilizzi : "";
    
    if (b.DataScadenza) {
        document.getElementById("buono-scadenza").value = b.DataScadenza.split(' ')[0]; // Prende solo YYYY-MM-DD
    } else {
        document.getElementById("buono-scadenza").value = "";
    }
    
    document.getElementById("buono-attivo").checked = (b.Attivo == 1);
    document.getElementById("buono-note").value = b.Note || "";
    
    // Scroll fluido al form
    document.getElementById("formBuonoSconto").scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function resetFormBuono() {
    document.getElementById("titolo-form-buono").innerText = "Nuovo Buono Sconto";
    document.getElementById("formBuonoSconto").reset();
    document.getElementById("buono-id").value = "";
    document.getElementById("buono-codice").readOnly = false; // Se lo stavi modificando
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

    // --- FUNZIONE: MOSTRA POPUP ---
    const showPopup = (mode) => {
        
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
        if (isElectron) {
            ipcRenderer.on('update-notify', (event, data) => {
                isUpdateAvailable = true;
                latestReleaseData = {
                    version: data.version,
                    date: new Date().toLocaleDateString(),
                    notes: data.notes || "Aggiornamento automatico rilevato.",
                    exeUrl: null 
                };
                if(versionDisplay) {
                    versionDisplay.classList.add('update-available');
                    versionDisplay.innerText = `Aggiornamento v.${data.version} disponibile`;
                }
            });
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

        try {
            const res = await fetch(`${VERSION_CHECK_URL}?t=${Date.now()}`);
            if (!res.ok) return;
            const data = await res.json();
            
            const latest = data.releases && data.releases.length > 0 ? data.releases[0] : null;

            if (latest && compareVersions(latest.version, CURRENT_VERSION) > 0) {
                latestReleaseData = latest;
                isUpdateAvailable = true;
                if(versionDisplay) {
                    versionDisplay.classList.add('update-available');
                    versionDisplay.innerText = `Aggiornamento v.${latest.version} disponibile`;
                }
            }
        } catch (e) { console.warn("Check version manuale fallito", e); }
    };

    // --- EVENT LISTENERS ---
    if (versionDisplay) {
        versionDisplay.addEventListener('click', () => {
            if (isUpdateAvailable) showPopup('update');
            else showPopup('info');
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