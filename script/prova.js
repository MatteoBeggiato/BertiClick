const urlProxy = "https://mtbg.altervista.org/sagra/proxy.php";
const urlRecupero = "https://mtbg.altervista.org/sagra/api_recupera_preferenze.php";
const NOME_PAGINA = 'admin'; 

let isLoadingPreferences = false;
let privilegi = 0;
let operatoreCorrente = null;
let intervalGuadagno;

let chartCategorie = null;
let chartTipoOrdine = null;
let chartAfflusso = null;
let chartPrezzoMedio = null;

if (typeof Chart !== 'undefined') {
    Chart.defaults.font.family = "'Inter', 'Segoe UI', 'sans-serif'";
    Chart.defaults.font.size = 14; // Opzionale: imposta la dimensione base
}

document.addEventListener('DOMContentLoaded', () => {
    initPreferenzeUI();
    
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

    // 2. Event Listeners
    document.getElementById("btn-esegui-login").onclick = tentaLogin;
    document.getElementById("login-password").onkeypress = (e) => { if (e.key === "Enter") tentaLogin(); };
    document.getElementById("logout-btn").onclick = eseguiLogoutCompleto;
    
    const formReg = document.getElementById("formRegistrazione");
    if(formReg) formReg.onsubmit = registraNuovoOperatore;
    const formPass = document.getElementById("formCambiaPassword");
    if(formPass) formPass.onsubmit = eseguiCambioPassword;

    const closePopupBtn = document.getElementById('close-popup-dettagli');
    if (closePopupBtn) closePopupBtn.onclick = () => document.getElementById('popup-dettagli').classList.add('hidden');

    setupResizer();
    setupAdminPasswordToggle();
});

// --- FUNZIONE DI AVVIO ---
function inizializzaApplicazione() {
    setupFiltriOperatori();
    // NUOVO: Setup per le altre sezioni
    setupFiltriResoconto();
    setupFiltriAnalisi();
    
    // Rimuovi la vecchia chiamata a setupVincoliDateResoconto() se presente, 
    // perché è inclusa nel nuovo setupFiltriResoconto
    
    caricaTuttePortate();
    
    // Caricamento dati iniziale
    aggiornaKPILive(); 
    caricaStatisticheGenerali();  
    caricaStatisticheOperatori(); 
    caricaStatisticheAnalisi();   

    clearInterval(intervalGuadagno);
    intervalGuadagno = setInterval(() => {
        aggiornaKPILive(); 
        // Nota: non ricarichiamo automaticamente Resoconto e Analisi 
        // perché potrebbero esserci filtri complessi o grafici pesanti
        const histOp = document.getElementById('filtro-storico-operatori');
        if (!histOp || !histOp.checked) caricaStatisticheOperatori();
    }, 10000);
}

// --- GESTIONE RESOCONTO ---
function setupFiltriResoconto() {
    const inputDal = document.getElementById("resoconto-dal");
    const inputAl = document.getElementById("resoconto-al");
    const btnOggi = document.getElementById("btn-resoconto-oggi");
    const switchHist = document.getElementById("filtro-storico-resoconto");
    const today = new Date().toISOString().split('T')[0];

    // Imposta default se vuoti
    if (inputDal && !inputDal.value) {
        const date = new Date();
        inputDal.value = new Date(date.getFullYear(), date.getMonth(), 1).toISOString().split('T')[0];
    }
    if (inputAl && !inputAl.value) {
        inputAl.value = today;
    }

    // Funzione di aggiornamento automatico
    const refreshResoconto = () => {
        // Se cambio data manuale, disattivo lo switch storico
        if (switchHist) switchHist.checked = false;
        
        // Controllo congruenza date
        if(inputDal.value > inputAl.value) inputAl.value = inputDal.value;
        
        // Carico i dati
        caricaStatisticheGenerali();
    };

    // Attach listeners
    if(inputDal && inputAl) {
        inputDal.onchange = refreshResoconto;
        inputAl.onchange = refreshResoconto;
    }

    // Gestione Switch Storico
    if (switchHist) {
        switchHist.onchange = (e) => {
            const isChecked = e.target.checked;
            if (inputDal) inputDal.disabled = isChecked;
            if (inputAl) inputAl.disabled = isChecked;
            if (btnOggi) btnOggi.disabled = isChecked;
            caricaStatisticheGenerali();
        };
    }

    // Gestione Bottone Oggi
    if (btnOggi) {
        btnOggi.onclick = () => {
            inputDal.value = today;
            inputAl.value = today;
            if (switchHist) switchHist.checked = false;
            
            inputDal.disabled = false;
            inputAl.disabled = false;
            
            caricaStatisticheGenerali();
            
            btnOggi.classList.add('active-click');
            setTimeout(() => btnOggi.classList.remove('active-click'), 200);
        };
    }
}

// Chiamata manuale dalle frecce delle card
function toggleCard(headerEl) {
    headerEl.classList.toggle('collapsed');
    const content = headerEl.nextElementSibling;
    content.classList.toggle('hide');
    setTimeout(() => {
        [chartCategorie, chartTipoOrdine, chartAfflusso, chartPrezzoMedio].forEach(c => { if(c) c.resize(); });
    }, 150);
}

function setupFiltriOperatori() {
    const inputDal = document.getElementById('filtro-operatori-dal');
    const inputAl = document.getElementById('filtro-operatori-al');
    const btnOggi = document.getElementById('btn-operatori-oggi');
    const switchHist = document.getElementById('filtro-storico-operatori');
    
    // Imposta data di oggi come default
    const today = new Date().toISOString().split('T')[0];

    if (inputDal && inputAl) {
        inputDal.value = today;
        inputDal.max = today;
        inputAl.value = today;
        inputAl.max = today;

        // Gestione cambio date
        const refreshStats = () => {
            if (switchHist) switchHist.checked = false;
            // Controllo congruenza date
            if(inputDal.value > inputAl.value) {
                inputAl.value = inputDal.value;
            }
            caricaStatisticheOperatori();
        };

        inputDal.onchange = refreshStats;
        inputAl.onchange = refreshStats;
    }

    // Gestione Pulsante OGGI
    if (btnOggi) {
        btnOggi.onclick = () => {
            inputDal.value = today;
            inputAl.value = today;
            if (switchHist) switchHist.checked = false;
            
            // Riabilita input se erano disabilitati
            inputDal.disabled = false;
            inputAl.disabled = false;
            
            caricaStatisticheOperatori();
            
            // Feedback visivo click
            btnOggi.classList.add('active-click');
            setTimeout(() => btnOggi.classList.remove('active-click'), 200);
        };
    }

    // Gestione Switch "Tutto"
    if (switchHist) {
        switchHist.onchange = (e) => {
            const isChecked = e.target.checked;
            if (inputDal) inputDal.disabled = isChecked;
            if (inputAl) inputAl.disabled = isChecked;
            if (btnOggi) btnOggi.disabled = isChecked;
            caricaStatisticheOperatori();
        };
    }
}

// --- GESTIONE ANALISI ---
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

function getParametriOperatori() {
    const h = document.getElementById('filtro-storico-operatori');
    
    // Se "Tutto" è attivo, ritorna flag speciale
    if (h && h.checked) return { mode: 'all' };

    const dal = document.getElementById('filtro-operatori-dal');
    const al = document.getElementById('filtro-operatori-al');
    
    const today = new Date().toISOString().split('T')[0];
    
    return {
        mode: 'range',
        dal: dal ? dal.value : today,
        al: al ? al.value : today
    };
}

function getParametriAnalisi() {
    const h = document.getElementById('filtro-storico-analisi');
    // Se storico attivo, ritorna modalità "all"
    if (h && h.checked) return { mode: 'all' };

    const dal = document.getElementById('filtro-analisi-dal');
    const al = document.getElementById('filtro-analisi-al');
    const today = new Date().toISOString().split('T')[0];

    return {
        mode: 'range',
        dal: dal ? dal.value : today,
        al: al ? al.value : today
    };
}

// --- STATISTICHE GENERALI ---
async function caricaStatisticheGenerali() {
    const inputDal = document.getElementById("resoconto-dal");
    const inputAl = document.getElementById("resoconto-al");
    const switchHist = document.getElementById("filtro-storico-resoconto");
    
    // Costruzione URL parametri
    let queryString = "";
    if (switchHist && switchHist.checked) {
        queryString = "&storico=true";
    } else if (inputDal && inputAl) {
        queryString = `&dal=${inputDal.value}&al=${inputAl.value}`;
    }

    // Assicurati che api_type corrisponda al tuo file PHP (es. api_statistiche_guadagno.php gestito dal proxy)
    const url = `${urlProxy}?api_type=statistiche_guadagno${queryString}`;

    try {
        const response = await fetch(url);
        const data = await response.json();

        const formatValuta = new Intl.NumberFormat('it-IT', { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const formatNumero = new Intl.NumberFormat('it-IT', { useGrouping: true });

        const tbody = document.getElementById("tableBodyGuadagno");
        if(tbody) tbody.innerHTML = '';

        let totGiorni = 0, totFatturato = 0, totOrdini = 0, totCoperti = 0, totAsporto = 0;

        if (data.statistiche_giorno && data.statistiche_giorno.length > 0) {
            data.statistiche_giorno.forEach(s => {
                totGiorni++;
                const fatturato = parseFloat(s.Guadagno) || 0;
                const nOrdini = parseInt(s.NumOrdini) || 0;
                const nCoperti = parseInt(s.NumCoperti) || 0;
                const nAsporto = parseInt(s.NumAsporto) || 0;
                const scontrinoMedio = nOrdini > 0 ? (fatturato / nOrdini) : 0;

                totFatturato += fatturato;
                totOrdini += nOrdini;
                totCoperti += nCoperti;
                totAsporto += nAsporto;

                if(tbody) tbody.innerHTML += `
                    <tr>
                        <td>${s.Data}</td>
                        <td class="text-right font-weight-bold">${formatValuta.format(fatturato)} €</td>
                        <td class="text-center">${formatNumero.format(nOrdini)}</td>
                        <td class="text-right">${formatValuta.format(scontrinoMedio)} €</td>
                        <td class="text-center">${formatNumero.format(nCoperti)}</td>
                        <td class="text-center">${formatNumero.format(nAsporto)}</td>
                    </tr>`;
            });
        } else {
            if(tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">Nessun dato nel periodo selezionato</td></tr>';
        }

        const mediaScontrinoTotale = totOrdini > 0 ? (totFatturato / totOrdini) : 0;

        if(document.getElementById("foot-count-data")) document.getElementById("foot-count-data").textContent = `${totGiorni} gg`;
        if(document.getElementById("foot-tot-fatturato")) document.getElementById("foot-tot-fatturato").textContent = `${formatValuta.format(totFatturato)} €`;
        if(document.getElementById("foot-tot-ordini")) document.getElementById("foot-tot-ordini").textContent = formatNumero.format(totOrdini);
        if(document.getElementById("foot-avg-scontrino")) document.getElementById("foot-avg-scontrino").textContent = `${formatValuta.format(mediaScontrinoTotale)} €`;
        if(document.getElementById("foot-tot-coperti")) document.getElementById("foot-tot-coperti").textContent = formatNumero.format(totCoperti);
        if(document.getElementById("foot-tot-asporto")) document.getElementById("foot-tot-asporto").textContent = formatNumero.format(totAsporto);

    } catch (e) { console.error(e); }
}

// --- OPERATORI E LOG ---
async function caricaStatisticheOperatori() {
    const params = getParametriOperatori();
    
    // Costruiamo la Query String in base ai parametri (Range o Tutto)
    let queryString = "";
    if (params.mode === 'all') {
        queryString = `&storico=true`; 
    } else {
        queryString = `&dal=${params.dal}&al=${params.al}`;
    }

    try {
        // NOTA: Aggiorna il tuo PHP per gestire 'dal' e 'al' invece di 'data'
        const response = await fetch(`${urlProxy}?api_type=operatori${queryString}`);
        const data = await response.json();
        
        const tbody = document.getElementById('stats-operatori-body');
        if(!tbody) return;

        tbody.innerHTML = '';
        
        if(!data.operatori || data.operatori.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">Nessun dato nel periodo selezionato</td></tr>';
        } else {
            data.operatori.forEach(op => {
                tbody.innerHTML += `
                    <tr>
                        <td><strong>${op.Username}</strong></td>
                        <td class="text-center">
                            <span class="badge badge-blue clickable-badge" onclick="mostraDettagliOperatore('${op.Username}', 'creati')">${op.OrdiniCreati}</span>
                        </td>
                        <td class="text-center">
                            <span class="badge badge-green clickable-badge" onclick="mostraDettagliOperatore('${op.Username}', 'incassati')">${op.OrdiniIncassati}</span>
                        </td>
                        <td class="text-right font-weight-bold">€ ${parseFloat(op.EuroIncassati).toFixed(2)}</td>
                    </tr>`;
            });
        }

        // Registro Anomalie
        const logList = document.getElementById('log-anomalie-list');
        logList.innerHTML = '';
        if (data.anomalie && data.anomalie.length > 0) {
            data.anomalie.forEach(log => {
                logList.innerHTML += `<div class="log-item"><i class="fa-solid fa-circle-exclamation text-danger"></i> <div><strong>${log.Operatore}</strong> ha annullato ordine #${log.IDOrdine} <br><small>${log.DataFormattata}</small></div></div>`;
            });
        } else {
            logList.innerHTML = '<div class="text-center p-3 text-muted">Nessuna anomalia recente.</div>';
        }
    } catch (e) { 
        console.error(e);
        // showNotification("Errore caricamento operatori", "error"); 
    }
}

// --- GRAFICI (CHART.JS) ---
function caricaStatisticheAnalisi() {
    if (typeof Chart !== 'undefined') {
        caricaGraficiTemporali();
        caricaApprofondimentiVendite();
    }
}

async function caricaGraficiTemporali() {
    const params = getParametriAnalisi();
    
    // COSTRUZIONE QUERY STRING CORRETTA
    let queryString = "";
    if (params.mode === 'all') {
        queryString = "&storico=true";
    } else {
        queryString = `&dal=${params.dal}&al=${params.al}`;
    }

    try {
        // Ora passiamo i parametri corretti invece di [object Object]
        const response = await fetch(`${urlProxy}?api_type=grafici${queryString}`);
        const data = await response.json();

        const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark';
        const gridColor = isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
        const textColor = isDarkMode ? '#94A3B8' : '#64748B';

        const ctxAfflusso = document.getElementById('chartAfflusso');
        if (ctxAfflusso) {
            if (chartAfflusso) chartAfflusso.destroy();
            // Controllo se ci sono dati negli array
            if (data.orari && data.orari.length > 0) {
                chartAfflusso = new Chart(ctxAfflusso.getContext('2d'), {
                    type: 'bar',
                    data: {
                        labels: data.orari,
                        datasets: [{ label: 'N. Ordini', data: data.conteggio_ordini, backgroundColor: '#3B82F6', borderRadius: 6, borderWidth: 0 }]
                    },
                    options: {
                        responsive: true, maintainAspectRatio: false,
                        plugins: { legend: { display: false }, title: { display: true, text: 'Afflusso Orario', color: textColor, font: {
                            family: "'Segoe UI', 'Roboto', sans-serif", // Font di sistema
                            size: 14,
                            weight: '600'
                        } } },
                        scales: { y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor } }, x: { grid: { display: false }, ticks: { color: textColor } } }
                    }
                });
            }
        }

        const ctxPrezzo = document.getElementById('chartPrezzoMedio');
if (ctxPrezzo) {
    if (chartPrezzoMedio) chartPrezzoMedio.destroy();
    if (data.orari && data.orari.length > 0) {
        chartPrezzoMedio = new Chart(ctxPrezzo.getContext('2d'), {
            type: 'line',
            data: {
                labels: data.orari,
                datasets: [{ 
                    label: 'Media', 
                    data: data.prezzi_medi, 
                    borderColor: '#10B981', 
                    backgroundColor: 'rgba(16, 185, 129, 0.15)', 
                    fill: true, 
                    tension: 0.4, 
                    borderWidth: 3, 
                    pointRadius: 4,      // Aumentato leggermente per renderlo più visibile al passaggio
                    pointHoverRadius: 6  // Diventa più grande quando ci passi sopra
                }]
            },
            options: {
                responsive: true, 
                maintainAspectRatio: false,
                
                /* --- NUOVA SEZIONE INTERAZIONE --- */
                interaction: {
                    mode: 'index',      // Mostra il valore quando sei allineato verticalmente (più facile da centrare)
                    intersect: false,   // Non devi toccare esattamente la linea col mouse
                },
                
                plugins: { 
                    legend: { display: false }, 
                    title: { 
                        display: true, 
                        text: 'Valore Medio Scontrino', 
                        color: textColor, 
                        font: {
                            family: "'Segoe UI', 'Roboto', sans-serif",
                            size: 14,
                            weight: '600'
                        } 
                    },
                    /* --- CONFIGURAZIONE TOOLTIP --- */
                    tooltip: {
                        enabled: true,
                        backgroundColor: 'rgba(15, 23, 42, 0.9)', // Sfondo scuro
                        titleColor: '#fff',
                        bodyColor: '#fff',
                        padding: 10,
                        cornerRadius: 8,
                        displayColors: false, // Nasconde il quadratino colorato
                        callbacks: {
                            // Formatta il numero come Euro €
                            label: function(context) {
                                let label = context.dataset.label || '';
                                if (label) {
                                    label += ': ';
                                }
                                if (context.parsed.y !== null) {
                                    label += new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(context.parsed.y);
                                }
                                return label;
                            }
                        }
                    }
                },
                scales: { 
                    y: { 
                        grid: { color: gridColor }, 
                        ticks: { color: textColor } 
                    }, 
                    x: { 
                        grid: { display: false }, 
                        ticks: { color: textColor } 
                    } 
                }
            }
        });
    }
}
    } catch (e) { console.error("Errore Grafici Temporali:", e); }
}

async function caricaApprofondimentiVendite() {
    const params = getParametriAnalisi();
    
    let queryString = "";
    if (params.mode === 'all') {
        queryString = "&storico=true";
    } else {
        queryString = `&dal=${params.dal}&al=${params.al}`;
    }

    try {
        const res = await fetch(`${urlProxy}?api_type=stat_avanzate${queryString}`);
        const data = await res.json();
        
        const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = isDarkMode ? '#94A3B8' : '#64748B';

        // --- 1. GRAFICO CATEGORIE (TORTA) ---
        const ctxCat = document.getElementById('chartCategorie');
        if (ctxCat) {
            if (chartCategorie) chartCategorie.destroy();
            
            // Verifica se ci sono dati reali
            const haDatiCat = data.categorie && data.categorie.length > 0 && data.categorie.some(x => parseFloat(x.Incasso) > 0);
            
            if (haDatiCat) {
                chartCategorie = new Chart(ctxCat, {
                    type: 'pie',
                    data: {
                        labels: data.categorie.map(x => x.Categoria),
                        datasets: [{ 
                            data: data.categorie.map(x => parseFloat(x.Incasso)), 
                            backgroundColor: ['#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6', '#06B6D4'], 
                            borderWidth: 0 
                        }]
                    },
                    options: { 
                        responsive: true, 
                        maintainAspectRatio: false, 
                        plugins: { legend: { position: 'right', labels: { color: textColor, font: {
                            family: "'Segoe UI', 'Roboto', sans-serif", // Font di sistema
                            size: 14,
                            weight: '600'
                        }} } } 
                    }
                });
            } else {
                // Opzionale: Disegna un grafico grigio "vuoto" o scrivi un messaggio nel canvas
                mostraMessaggioVuoto(ctxCat, "No Dati");
            }
        }

        // --- 2. GRAFICO DISTRIBUZIONE (CIAMBELLA) ---
        const ctxTipo = document.getElementById('chartTipoOrdine');
        if (ctxTipo && data.tipo_ordine) {
            const valAsporto = parseInt(data.tipo_ordine.Asporto) || 0;
            const valTavolo = parseInt(data.tipo_ordine.Tavolo) || 0;
            const tot = valAsporto + valTavolo;
            
            if (chartTipoOrdine) chartTipoOrdine.destroy();
            
            if (tot > 0) {
                chartTipoOrdine = new Chart(ctxTipo, {
                    type: 'doughnut',
                    data: {
                        labels: ['Tavolo', 'Asporto'],
                        datasets: [{ 
                            data: [valTavolo, valAsporto], 
                            backgroundColor: ['#3B82F6', '#F59E0B'], 
                            borderWidth: 0,
                            hoverOffset: 4
                        }]
                    },
                    options: { 
                        responsive: true, 
                        maintainAspectRatio: false, 
                        cutout: '70%', 
                        plugins: { 
                            legend: { position: 'bottom', labels: { color: textColor, font: {
                                family: "'Segoe UI', 'Roboto', sans-serif", // Font di sistema
                                size: 14,
                                weight: '600'
                            } } } 
                        } 
                    }
                });
            } else {
                // Se il totale è 0, mostriamo un placeholder grafico per non lasciare il buco
                chartTipoOrdine = new Chart(ctxTipo, {
                    type: 'doughnut',
                    data: {
                        labels: ['Nessun Dato'],
                        datasets: [{ data: [1], backgroundColor: [isDarkMode ? '#334155' : '#E2E8F0'], borderWidth: 0 }]
                    },
                    options: { 
                        responsive: true, 
                        maintainAspectRatio: false, 
                        cutout: '70%', 
                        events: [], // Disabilita hover
                        plugins: { 
                            legend: { display: false },
                            tooltip: { enabled: false },
                            title: { display: true, text: 'Nessun Ordine', position: 'bottom', color: textColor }
                        } 
                    }
                });
            }
        }

        // --- 3. TABELLA TOP PIATTI ---
        const tbody = document.getElementById('topPiattiBody');
        if (tbody) {
            tbody.innerHTML = '';
            if (!data.top_piatti || data.top_piatti.length === 0) {
                tbody.innerHTML = '<tr><td colspan="2" class="text-center text-muted" style="padding: 20px;">Nessun dato nel periodo</td></tr>';
            } else {
                data.top_piatti.forEach((item, index) => {
                    const icon = index === 0 ? '🥇' : (index === 1 ? '🥈' : (index === 2 ? '🥉' : ''));
                    tbody.innerHTML += `<tr><td class="font-weight-bold">${icon} ${item.Portata}</td><td class="text-right font-weight-bold text-accent-blue">${item.Qta}</td></tr>`;
                });
            }
        }
    } catch (e) { console.error("Errore Approfondimenti:", e); }
}

// Funzione helper per scrivere su canvas vuoti (per Categorie)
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

// --- POPUP DETTAGLI - FIX VISUALIZZAZIONE ---
async function mostraDettagliOperatore(username, tipo) {
    const popup = document.getElementById('popup-dettagli');
    const tbody = document.getElementById('popup-dettagli-body');
    const titolo = document.getElementById('popup-dettagli-titolo');
    
    popup.classList.remove('hidden');
    titolo.innerText = `Ordini ${tipo} da ${username}`;
    tbody.innerHTML = '<tr><td colspan="4" class="text-center">Caricamento in corso...</td></tr>';

    const params = getParametriOperatori();
    let queryString = `&user=${username}&type=${tipo}`;
    
    if (params.mode === 'all') {
        queryString += `&storico=true`;
    } else {
        queryString += `&dal=${params.dal}&al=${params.al}`;
    }

    try {
        // NOTA: Assicurati che api_dettagli_operatore.php supporti dal/al
        const url = `https://mtbg.altervista.org/sagra/api_dettagli_operatore.php?${queryString}`; // O usa urlProxy se preferisci
        const res = await fetch(url);
        const ordini = await res.json();
        
        tbody.innerHTML = '';
        if (!ordini || ordini.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">Nessun ordine trovato.</td></tr>';
            return;
        }

        ordini.forEach(o => {
            tbody.innerHTML += `
                <tr>
                    <td>#${o.IDOrdine}</td>
                    <td>${o.Cliente || '---'}</td>
                    <td>${o.DataFormattata}</td>
                    <td class="text-right"><strong>€ ${parseFloat(o.Totale).toFixed(2)}</strong></td>
                </tr>`;
        });
    } catch (e) { 
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="4" class="text-center text-danger">Errore API.</td></tr>';
    }
}

// --- LOGIN & UTILITIES ---
async function tentaLogin() {
    const userField = document.getElementById("login-username");
    const passField = document.getElementById("login-password");
    const errorDiv = document.getElementById("login-error");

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
            body: JSON.stringify({ username, password })
        });
        const data = await response.json();
        
        if (data.success) {
            if(data.privilegi == 0) {
                showNotification("Accesso Negato. Solo gli admin possono entrare qui.", "error");
                return;
            }
            operatoreCorrente = { username: username, nome: data.nome, cognome: data.cognome, privilegi: data.privilegi };
            sessionStorage.setItem('operatore', JSON.stringify(operatoreCorrente));
            document.getElementById("login-overlay").classList.add("hidden");
            document.getElementById("user-name-display").innerText = data.nome.toUpperCase();
            inizializzaApplicazione();
            showNotification(`Benvenuto ${data.nome}!`);
        } else {
            errorDiv.textContent = data.error;
            errorDiv.classList.remove("hidden");
            passField.value = "";
        }
    } catch (e) {
        errorDiv.textContent = "Errore di connessione: " + err.message;
        errorDiv.classList.remove("hidden");
    }
}

// --- DISPONIBILITA CIBO ---
async function caricaTuttePortate() {
    try {
        const res = await fetch(`${urlProxy}?api_type=portate`);
        const data = await res.json();
        data.forEach(p => {
            const input = document.querySelector(`input[name="${p.IDPortata}"]`);
            if(input) input.checked = (p.Disponibile == 1);
            else creaElementoPortata(p);
        });
    } catch (e) { console.error(e); }
}

function creaElementoPortata(p) {
    const div = document.createElement("div"); div.className = "disponibilita";
    div.innerHTML = `<label>${p.Descrizione}</label><label class="switch"><input type="checkbox" name="${p.IDPortata}" ${p.Disponibile==1?'checked':''} onclick="cambiaDisponibilita(${p.IDPortata})"><span class="slider round"></span></label>`;
    const cat = (p.Categoria||'varie').toLowerCase();
    const dest = cat.includes("bevan") ? ".bevandeContainer" : cat.includes("contor") ? ".contorniContainer" : cat.includes("varie") ? ".varieContainer" : ".portateContainer";
    const container = document.querySelector(dest);
    if(container) container.appendChild(div);
}

async function cambiaDisponibilita(id) { 
    try {
        const res = await fetch(`${urlProxy}?api_type=modifica_disponibilita`, { method: 'POST', body: JSON.stringify({ IDPortata: id }) });
        const d = await res.json();
        if(d.success) showNotification("Aggiornato!", "success");
    } catch(e) { showNotification("Errore", "error"); }
}

// --- GESTIONE UTENTI (Form) ---
async function registraNuovoOperatore(e) {
    e.preventDefault();
    const u = document.getElementById("username").value.trim();
    const n = document.getElementById("nome").value.trim();
    const c = document.getElementById("cognome").value.trim();
    const p = document.getElementById("password").value.trim();
    const cp = document.getElementById("conf-password").value.trim();
    const r = document.getElementById("ruolo").value;
    const adminPass = document.getElementById("admin-password").value.trim();

    if (!u || !n || !c || !p || !cp) return showNotification("Compila tutti i campi", "warning");
    if (p !== cp) return showNotification("Le Password non coincidono", "error");
    
    const sessione = JSON.parse(sessionStorage.getItem('operatore'));
    const adminUser = sessione ? sessione.username : null;

    try {
        const res = await fetch(`${urlProxy}?api_type=inserisci_utente`, { 
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username:u, nome:n, cognome:c, password:p, privilegi:r, adminUser, adminPass }) 
        });
        const data = await res.json();
        if(data.success) { showNotification("Utente creato!", "success"); document.getElementById("formRegistrazione").reset(); } 
        else { showNotification(data.message, "error"); }
    } catch(err) { showNotification("Errore connessione", "error"); }
}

async function eseguiCambioPassword(e) {
    e.preventDefault();
    const u = document.getElementById("target-username").value.trim();
    const old = document.getElementById("old-password").value.trim();
    const newP = document.getElementById("new-password").value.trim();
    const confP = document.getElementById("conf-new-password").value.trim();

    if (!u || !old || !newP || !confP) return showNotification("Compila tutto", "warning");
    if (newP !== confP) return showNotification("Nuove password diverse", "error");

    try {
        const res = await fetch(`${urlProxy}?api_type=cambia_password`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username:u, oldPass:old, newPass:newP })
        });
        const data = await res.json();
        if(data.success) { showNotification("Password cambiata!", "success"); document.getElementById("formCambiaPassword").reset(); document.getElementById("target-username").value = u; } 
        else { showNotification(data.message, "error"); }
    } catch(err) { showNotification("Errore", "error"); }
}

function setupAdminPasswordToggle() {
    const role = document.getElementById("ruolo");
    const box = document.getElementById("admin-confirm-box");
    const inp = document.getElementById("admin-password");
    if(role) {
        role.onchange = function() {
            if(this.value == "1") { box.classList.remove("hidden"); inp.required = true; }
            else { box.classList.add("hidden"); inp.required = false; inp.value=""; }
        };
    }
}

function setupVincoliDateResoconto() {
    const inputDal = document.getElementById("resoconto-dal");
    const inputAl = document.getElementById("resoconto-al");
    if(!inputDal || !inputAl) return;
    const today = new Date().toISOString().split('T')[0];
    inputDal.max = today; inputAl.max = today;
    inputDal.addEventListener('change', function() {
        inputAl.min = this.value;
        if (inputAl.value && inputAl.value < this.value) inputAl.value = this.value;
    });
    inputAl.addEventListener('change', function() {
        if (inputDal.value && inputDal.value > this.value) inputDal.value = this.value;
    });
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
        if(nw > 400 && nw < window.innerWidth*0.6) grid.style.gridTemplateColumns = `${nw}px 20px 1fr`;
    };
    const onUp = () => {
        resizer.classList.remove('resizing');
        document.body.classList.remove('resizing-cursor');
        document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp);
        document.removeEventListener('touchmove', onMove); document.removeEventListener('touchend', onUp);
    };
    const onDown = (e) => {
        startX = e.touches ? e.touches[0].clientX : e.clientX;
        startW = left.getBoundingClientRect().width;
        resizer.classList.add('resizing');
        document.body.classList.add('resizing-cursor');
        document.addEventListener('mousemove', onMove); document.addEventListener('mouseup', onUp);
        document.addEventListener('touchmove', onMove); document.addEventListener('touchend', onUp);
    };
    resizer.addEventListener('mousedown', onDown);
    resizer.addEventListener('touchstart', onDown);
}

function showNotification(msg, type = 'success') {
    const esistente = document.querySelector('.toast-notification');
    if (esistente) esistente.remove();

    const div = document.createElement("div");
    div.className = "toast-notification";
    div.style.cssText = `
        position: fixed; bottom: 30px; left: 50%; transform: translateX(-50%);
        background: ${type === 'error' ? 'var(--danger)' : (type === 'warning' ? 'var(--accent-orange)' : 'var(--success)')};
        color: white; padding: 12px 30px; border-radius: 30px;
        box-shadow: 0 10px 25px rgba(0,0,0,0.2); font-size: 1rem; font-weight: 600;
        z-index: 999999; animation: slideUpCenter 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        display: flex; align-items: center; gap: 10px; pointer-events: none;
    `;
    
    let iconaClass = type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-circle-exclamation' : 'fa-triangle-exclamation');
    div.innerHTML = `<i class="fa-solid ${iconaClass}"></i> <span>${msg}</span>`;
    
    document.body.appendChild(div);
    
    // Animazione fluida di uscita dopo 3 secondi
    setTimeout(() => {
        div.style.transition = "all 0.4s ease";
        div.style.opacity = "0";
        div.style.transform = "translate(-50%, 20px)";
        setTimeout(() => div.remove(), 400);
    }, 3000);
}

// --- KPI IN TEMPO REALE ---
async function aggiornaKPILive() {
    // Generiamo la data di oggi in formato dd/mm/yyyy per matchare il PHP
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = now.getFullYear();
    const oggiStr = `${d}/${m}/${y}`;

    try {
        const response = await fetch(`${urlProxy}?api_type=statistiche_guadagno`);
        const data = await response.json();
        
        let fatturato = 0, ordini = 0, coperti = 0;

        if (data.statistiche_giorno) {
            const datiOggi = data.statistiche_giorno.find(g => g.Data === oggiStr);
            if (datiOggi) {
                fatturato = parseFloat(datiOggi.Guadagno) || 0;
                ordini = parseInt(datiOggi.NumOrdini) || 0;
                coperti = parseInt(datiOggi.NumCoperti) || 0;
            }
        }

        const media = ordini > 0 ? (fatturato / ordini) : 0;
        const fmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });

        document.getElementById("kpi-incasso").textContent = fmt.format(fatturato);
        document.getElementById("kpi-ordini").textContent = ordini;
        document.getElementById("kpi-scontrino").textContent = fmt.format(media);
        document.getElementById("kpi-coperti").textContent = coperti;

    } catch (e) { console.error("Errore KPI:", e); }
}

/* ==========================================================================
   PREFERENZE JS E SALVATAGGIO
   ========================================================================== */
function initPreferenze() {
    const prefsBtn = document.getElementById("preferenze-btn");
    const closePrefsBtn = document.getElementById("close-prefs-btn");
    const prefsOverlay = document.getElementById("prefs-overlay");
    const prefsSidebar = document.getElementById("prefs-sidebar");

    if(prefsBtn) prefsBtn.onclick = () => { prefsSidebar.classList.add("open"); prefsOverlay.classList.remove("hidden"); };
    const chiudiPreferenze = () => { prefsSidebar.classList.remove("open"); prefsOverlay.classList.add("hidden"); };
    if(closePrefsBtn) closePrefsBtn.onclick = chiudiPreferenze;
    if(prefsOverlay) prefsOverlay.onclick = chiudiPreferenze;

    const customColorPicker = document.getElementById("custom-color-picker");
    if(customColorPicker) {
        customColorPicker.addEventListener("input", (e) => cambiaColore(e.target.value));
    }
}

function caricaPreferenzeAllAvvio() {
    // Tema
    const savedTheme = getPref("sagra_theme_pref", "system");
    applicaTema(savedTheme);

    // Colore
    const savedColor = getPref("sagra_accent", "#1E293B");
    cambiaColore(savedColor); 

    // Dimensioni Sidebar e Gap
    const sbW = getPref("sagra_sidebar_w", "260");
    const gap = getPref("sagra_sidebar_gap", "10");
    regolaLarghezza('sidebar', sbW);
    regolaSpaziaturaSidebar(gap);
    if (document.getElementById("range-sidebar")) document.getElementById("range-sidebar").value = sbW;
    if (document.getElementById("range-sidebar-gap")) document.getElementById("range-sidebar-gap").value = gap;

    // Font
    const savedFont = getPref("sagra_fontSize", 16);
    applicaDimensioneTesto(savedFont);
    const fontRange = document.getElementById("font-size-range");
    if (fontRange) fontRange.value = savedFont;
}

function applicaTema(tema) {
    if (tema === 'system') {
        if (window.matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.setAttribute('data-theme', 'dark');
        else document.documentElement.removeAttribute('data-theme');
    } else if (tema === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark');
    } else {
        document.documentElement.removeAttribute('data-theme');
    }
    
    if(document.getElementById('theme-dark')) document.getElementById('theme-dark').checked = (tema === 'dark');
    if(document.getElementById('theme-light')) document.getElementById('theme-light').checked = (tema === 'light');
    if(document.getElementById('theme-system')) document.getElementById('theme-system').checked = (tema === 'system');

    // Forza il ricaricamento dei grafici (Chart.js) se presenti, per aggiornare i colori
    setTimeout(() => {
        [chartCategorie, chartTipoOrdine, chartAfflusso, chartPrezzoMedio].forEach(c => { if(c) c.resize(); });
    }, 150);

    setPref("sagra_theme_pref", tema);
}

function cambiaColore(colore) {
    document.documentElement.style.setProperty('--accent-color', colore);
    // Imposta anche l'arancione se il colore è quello base, altrimenti usa lo stesso colore
    if(colore.toUpperCase() === '#1E293B') document.documentElement.style.setProperty('--accent-orange', '#F59E0B');
    else document.documentElement.style.setProperty('--accent-orange', colore);

    const picker = document.getElementById('custom-color-picker');
    if(picker && colore.toUpperCase() !== '#1E293B') picker.value = colore;

    setPref("sagra_accent", colore);
}

function applicaDimensioneTesto(val) {
    document.documentElement.style.setProperty('--app-font-size', `${val}px`);
    if(document.getElementById('font-size-value')) document.getElementById('font-size-value').innerText = `${val}px`;
    setPref("sagra_fontSize", val);
}

function regolaLarghezza(target, val) {
    if(target === 'sidebar') {
        document.documentElement.style.setProperty('--sidebar-width', `${val}px`);
        if(document.getElementById('sidebar-width-val')) document.getElementById('sidebar-width-val').innerText = `${val}px`;
        setPref("sagra_sidebar_w", val);
    }
}

function regolaSpaziaturaSidebar(val) {
    document.documentElement.style.setProperty('--sidebar-gap', `${val}px`);
    if(document.getElementById('sidebar-gap-val')) document.getElementById('sidebar-gap-val').innerText = `${val}px`;
    setPref("sagra_sidebar_gap", val);
}

// Resets
function resetAspetto() {
    const radioAuto = document.getElementById('theme-system');
    if(radioAuto) radioAuto.checked = true;
    applicaTema('system');
    cambiaColore('#1E293B');
}
function resetDimensioni() { 
    regolaLarghezza('sidebar', 260); 
    regolaSpaziaturaSidebar(10); 
    if(document.getElementById("range-sidebar")) document.getElementById("range-sidebar").value = 260; 
    if(document.getElementById("range-sidebar-gap")) document.getElementById("range-sidebar-gap").value = 10; 
}
function resetTesto() { 
    applicaDimensioneTesto(16); 
    if(document.getElementById("font-size-range")) document.getElementById("font-size-range").value = 16; 
}

// --- FUNZIONI DI SALVATAGGIO (DB + LOCAL) ---

async function salvaPreferenzaDB(tipoJS, valore) {
    const sessioneSalvata = sessionStorage.getItem('operatore');
    if (!sessioneSalvata) return; 

    const operatore = JSON.parse(sessioneSalvata);
    try {
        const response = await fetch('https://mtbg.altervista.org/sagra/api_salva_preferenze.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: operatore.username,
                tipo: tipoJS,
                valore: valore.toString(),
                pagina: NOME_PAGINA 
            })
        });
        const data = await response.json();
        if (!data.success) console.error("Errore salvataggio preferenza:", data.error);
    } catch (err) { console.error("Errore di rete salvataggio preferenze:", err); }
}

function setPref(chiave, valore) {
    localStorage.setItem(NOME_PAGINA + "_" + chiave, valore);
    if (typeof salvaPreferenzaDB === 'function') salvaPreferenzaDB(chiave, valore);
}

function getPref(chiave, valoreDiDefault) {
    const val = localStorage.getItem(NOME_PAGINA + "_" + chiave);
    return val !== null ? val : valoreDiDefault;
}

/* ==========================================================================
   GESTIONE AGGIORNAMENTI ELECTRON
   ========================================================================== */
try {
    const { ipcRenderer } = require('electron');

    const versionDisplay = document.getElementById('app-version');
    const popupUpdate = document.getElementById('popup-update');
    const updateTitle = document.getElementById('update-title');
    const updateVersionText = document.getElementById('update-version-text');
    const updateNotesText = document.getElementById('update-notes-text');
    const updateConfirmBtn = document.getElementById('update-confirm');
    const updateCancelBtn = document.getElementById('update-cancel-btn');

    let updateAvailable = false;
    let isReadyToInstall = false;
    let newReleaseNotes = "";

    const currentReleaseNotes = `
    <ul>
        <li><b>Miglioramenti grafici:</b> Adozione in tutte le pagine dei moderni design UX/UI.</li>
        <li><b>Interfaccia semplificata:</b> Ora gli elementi nella pagina sono studiati accuratamente per rendere meno faticosa la loro ricerca.</li>
        <li><b>Personalizzazione interfaccia:</b> Da ora è possibile personalizzare sulle le interfacce.</li>
        <li><b>Ottimizzazione dispositivi mobili:</b> E' stato ottimizzato l'uso dell'applicazione con i dispositivi mobili.</li>
        <li><b>Filtro date:</b> Migliorata la possiblità di ricerca tra date diverse nella pagina admin.</li>
        <li><b>Nuove animazioni:</b> Aggiunte nuove animazioni ai popup.</li>
        <li><b>Nuove icone animazioni:</b> Aggiunte icone ai pulsanti.</li>
        <li><b>Correzione errore:</b> Sistemata la visualizzazione errata nelle portate del carattere barra.</li>
        <li>Miglioramenti generali e correzione di bug.</li>
    </ul>
    `;

    ipcRenderer.on('app-version', (event, version) => {
        if(versionDisplay) {
            versionDisplay.setAttribute('data-version', version);
            versionDisplay.innerText = `v. ${version}`;
        }
    });

    ipcRenderer.on('update-notify', (event, data) => {
        updateAvailable = true;
        isReadyToInstall = false;
        newReleaseNotes = data.notes;
        updateVersionText.dataset.newVersion = data.version;

        if(versionDisplay) {
            versionDisplay.classList.add('update-available');
            versionDisplay.innerText = `Aggiornamento Disponibile (v.${data.version})`;
        }
    });

    ipcRenderer.on('update-progress', (event, percent) => {
        isReadyToInstall = false;
        if (updateConfirmBtn) {
            updateConfirmBtn.disabled = true;
            updateConfirmBtn.style.opacity = "0.6";
            updateConfirmBtn.innerText = `Scaricamento: ${Math.round(percent)}%...`;
        }
    });

    ipcRenderer.on('update-ready', (event, version) => {
        isReadyToInstall = true;
        if (updateConfirmBtn) {
            updateConfirmBtn.disabled = false;
            updateConfirmBtn.style.opacity = "1";
            updateConfirmBtn.style.background = "var(--success)";
            updateConfirmBtn.innerText = "AGGIORNA E RIAVVIA ORA";
        }
    });

    if (versionDisplay) {
        versionDisplay.addEventListener('click', () => {
            const currentV = versionDisplay.getAttribute('data-version') || '2.2.0';
            
            if (updateAvailable) {
                updateTitle.innerText = "Nuova Versione Disponibile!";
                updateTitle.style.color = "var(--accent-orange)";
                updateVersionText.innerText = `Versione in arrivo: ${updateVersionText.dataset.newVersion}`;
                let formattedNotes = (newReleaseNotes || "Miglioramenti generali.");
                formattedNotes = formattedNotes.replace(/\n/g, '<br><br>'); 
                updateNotesText.innerHTML = formattedNotes;

                updateConfirmBtn.style.display = "block";
                updateCancelBtn.innerText = "Più tardi";

                if (!isReadyToInstall) {
                    updateConfirmBtn.disabled = true;
                    if(!updateConfirmBtn.innerText.includes('%')) {
                        updateConfirmBtn.innerText = "In attesa del download...";
                    }
                }
            } else {
                updateTitle.innerText = "Informazioni Software";
                updateTitle.style.color = "var(--text-primary)";
                updateVersionText.innerText = `Versione installata: ${currentV}`;
                updateNotesText.innerHTML = currentReleaseNotes;
                
                updateConfirmBtn.style.display = "none";
                updateCancelBtn.innerText = "Chiudi";
            }
            popupUpdate.classList.remove('hidden');
        });
    }

    if(updateConfirmBtn) {
        updateConfirmBtn.addEventListener('click', () => {
            if (isReadyToInstall) ipcRenderer.send('install-update-now');
            else alert("Il file non è ancora pronto. Attendi che il download finisca.");
        });
    }

    if(updateCancelBtn) {
        updateCancelBtn.addEventListener('click', () => {
            popupUpdate.classList.add('hidden');
        });
    }

} catch (e) {
    console.log("Electron IPC non disponibile. Funzioni di aggiornamento ignorate.");
}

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

function eseguiLogoutCompleto() {
    sessionStorage.clear();
    const prefix = ['cassa_', 'pagamenti_', 'admin_', 'sagra_'];
    Object.keys(localStorage).forEach(key => {
        if (prefix.some(p => key.startsWith(p))) localStorage.removeItem(key);
    });
    window.location.href = "index.html"; 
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