/* ============================================================
   CONFIGURAZIONE
   ============================================================ */
const urlProxy = "https://mtbg.altervista.org/sagra/proxy.php";
let tutteRecensioni = [];
let operatoreCorrente = null;

/* ============================================================
   INIZIALIZZAZIONE (DOMContentLoaded)
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
    console.log("Script Recensioni Caricato."); // Debug

    // 1. GESTIONE SESSIONE / LOGIN
    const sessioneSalvata = sessionStorage.getItem('operatore');
    
    if (sessioneSalvata) {
        operatoreCorrente = JSON.parse(sessioneSalvata);
        document.getElementById("login-overlay").classList.add("hidden");
        mostraInterfacciaUtente(operatoreCorrente.nome);
        inizializzaApplicazione();
    } else {
        document.getElementById("login-overlay").classList.remove("hidden");
    }

    // 2. EVENTI LOGIN (Colleghiamo i listener in modo sicuro)
    const btnLogin = document.getElementById("btn-esegui-login");
    if (btnLogin) {
        btnLogin.addEventListener("click", tentaLogin);
    }

    const inputPass = document.getElementById("login-password");
    if (inputPass) {
        inputPass.addEventListener("keypress", (e) => {
            if (e.key === "Enter") tentaLogin();
        });
    }

    const btnLogout = document.getElementById("logout-btn");
    if (btnLogout) {
        btnLogout.addEventListener("click", eseguiLogout);
    }

    // 3. DROPDOWN MENU
    const userDisplay = document.getElementById("user-display");
    if(userDisplay) {
        userDisplay.addEventListener("click", (e) => {
            e.stopPropagation();
            const menu = document.getElementById("dropdown-menu");
            if (menu) menu.classList.toggle("hidden");
        });
    }
    
    // Chiudi menu cliccando fuori
    window.addEventListener("click", () => {
        const menu = document.getElementById("dropdown-menu");
        if (menu) menu.classList.add("hidden");
    });
});

/* ============================================================
   FUNZIONI APPLICAZIONE (Dopo Login)
   ============================================================ */
function inizializzaApplicazione() {
    caricaDati();
    
    // Evento pulsante aggiorna
    const btnRefresh = document.getElementById('btn-refresh');
    if(btnRefresh) {
        // Rimuoviamo vecchi listener per evitare duplicati
        const newBtn = btnRefresh.cloneNode(true);
        btnRefresh.parentNode.replaceChild(newBtn, btnRefresh);
        newBtn.addEventListener('click', () => {
            caricaDati();
            // Animazione icona
            const icon = newBtn.querySelector('i');
            if(icon) icon.classList.add('fa-spin');
            setTimeout(() => icon?.classList.remove('fa-spin'), 1000);
        });
    }

    // Eventi filtri
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            filtraRecensioni(e.target.dataset.filter);
        });
    });

    // Refresh automatico ogni 30 secondi
    setInterval(caricaDati, 30000);
}

/* ============================================================
   LOGICA DATI E RENDERING
   ============================================================ */
async function caricaDati() {
    const grid = document.getElementById('grid-recensioni');
    
    try {
        const response = await fetch('https://mtbg.altervista.org/sagra/api_recensioni.php');
        const data = await response.json();
        
        // Verifica se i dati sono un array
        if (!Array.isArray(data)) throw new Error("Dati ricevuti non validi");

        tutteRecensioni = data;
        calcolaStatistiche(data);
        
        // Mantieni il filtro attivo corrente
        const activeBtn = document.querySelector('.filter-btn.active');
        const filtroAttivo = activeBtn ? activeBtn.dataset.filter : 'tutte';
        filtraRecensioni(filtroAttivo);

    } catch (err) {
        console.error(err);
        if(grid) grid.innerHTML = `<div class="loader" style="color:red"><i class="fa-solid fa-triangle-exclamation"></i> Errore caricamento dati.</div>`;
    }
}

function renderizza(lista) {
    const grid = document.getElementById('grid-recensioni');
    if(!grid) return;
    
    grid.innerHTML = '';

    if (lista.length === 0) {
        grid.innerHTML = '<div class="loader">Nessuna recensione trovata.</div>';
        return;
    }

    // Ordina per data decrescente
    lista.sort((a, b) => new Date(b.Data) - new Date(a.Data));

    lista.forEach(rec => {
        const voto = parseInt(rec.Voto);
        let borderClass = voto >= 4 ? 'border-positive' : (voto <= 2 ? 'border-negative' : 'border-neutral');

        let stelleHtml = '';
        for (let i = 1; i <= 5; i++) {
            stelleHtml += `<i class="fa-solid fa-star ${i <= voto ? 'star-filled' : ''}"></i>`;
        }

        // Formattazione data sicura
        let dataFmt = rec.Data;
        try {
            dataFmt = new Date(rec.Data).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute:'2-digit' });
        } catch(e) {}

        const card = document.createElement('div');
        card.className = `review-card ${borderClass}`;
        card.innerHTML = `
            <div class="card-header">
                <span class="order-badge">#${rec.IDOrdine}</span>
                <span class="review-date">${dataFmt}</span>
            </div>
            <div class="star-rating">${stelleHtml}</div>
            <div class="review-text">"${rec.Testo || 'Nessun commento.'}"</div>
        `;
        grid.appendChild(card);
    });
}

function filtraRecensioni(tipo) {
    if (tipo === 'tutte') renderizza(tutteRecensioni);
    else if (tipo === 'positive') renderizza(tutteRecensioni.filter(r => parseInt(r.Voto) >= 4));
    else if (tipo === 'negative') renderizza(tutteRecensioni.filter(r => parseInt(r.Voto) <= 3));
}

function calcolaStatistiche(data) {
    if (!data || data.length === 0) return;
    
    const media = (data.reduce((acc, curr) => acc + parseInt(curr.Voto), 0) / data.length).toFixed(1);
    const negative = data.filter(r => parseInt(r.Voto) <= 2).length;

    animateValue("media-voto", parseFloat(document.getElementById("media-voto").innerText || 0), parseFloat(media), 1000, true);
    animateValue("totale-recensioni", parseInt(document.getElementById("totale-recensioni").innerText || 0), data.length, 1000);
    
    const elNeg = document.getElementById("recensioni-negative");
    if(elNeg) elNeg.innerText = negative;
}

function animateValue(id, start, end, duration, isFloat = false) {
    const obj = document.getElementById(id);
    if (!obj || start === end) return;
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        const val = progress * (end - start) + start;
        obj.innerHTML = isFloat ? val.toFixed(1) : Math.floor(val);
        if (progress < 1) window.requestAnimationFrame(step);
        else obj.innerHTML = end;
    };
    window.requestAnimationFrame(step);
}

/* ============================================================
   LOGICA LOGIN / LOGOUT
   ============================================================ */

// Variabili per sicurezza Login
let tentativiLogin = 0;
let bloccoLoginFinoA = 0;
let timerBloccoLogin = null;

async function tentaLogin() {
    const userField = document.getElementById("login-username");
    const passField = document.getElementById("login-password");
    const errorDiv = document.getElementById("login-error");
    const btnLogin = document.getElementById("btn-esegui-login");

    // 1. Evita l'esecuzione se siamo già in blocco (nel caso forzino l'invio col tasto Invio)
    if (Date.now() < bloccoLoginFinoA) {
        return; 
    }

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
            // 2. Reset in caso di successo
            tentativiLogin = 0;
            bloccoLoginFinoA = 0;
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
            // 3. Gestione errori e contatore
            tentativiLogin++;
            
            if (tentativiLogin >= 5) {
                bloccoLoginFinoA = Date.now() + 30000; // 30 secondi
                
                // Disabilita il pulsante
                btnLogin.disabled = true;
                btnLogin.style.opacity = "0.5";
                btnLogin.style.cursor = "not-allowed";
                
                // Mostra subito il messaggio iniziale
                errorDiv.textContent = "Troppi tentativi falliti. Riprova tra 30 secondi.";
                
                // Avvia il timer per l'aggiornamento in tempo reale
                if (timerBloccoLogin) clearInterval(timerBloccoLogin);
                
                timerBloccoLogin = setInterval(() => {
                    const ora = Date.now();
                    if (ora >= bloccoLoginFinoA) {
                        // Tempo scaduto: ripristina tutto
                        clearInterval(timerBloccoLogin);
                        btnLogin.disabled = false;
                        btnLogin.style.opacity = "1";
                        btnLogin.style.cursor = "pointer";
                        errorDiv.classList.add("hidden");
                        tentativiLogin = 0; // Diamo all'utente un'altra chance di 5 tentativi
                    } else {
                        // Aggiorna i secondi
                        const secondiRimasti = Math.ceil((bloccoLoginFinoA - ora) / 1000);
                        errorDiv.textContent = `Troppi tentativi falliti. Riprova tra ${secondiRimasti} secondi.`;
                    }
                }, 1000);

            } else {
                const tentativiRimasti = 5 - tentativiLogin;
                errorDiv.textContent = `${data.error || "Credenziali errate"}. (Tentativi rimasti: ${tentativiRimasti})`;
            }
            
            errorDiv.classList.remove("hidden");
            passField.value = "";
        }
    } catch (err) {
        errorDiv.textContent = "Errore di connessione: " + err.message;
        errorDiv.classList.remove("hidden");
    }
}

function eseguiLogout() { 
    sessionStorage.clear(); 
    location.reload(); 
}

function mostraInterfacciaUtente(nome) { 
    const el = document.getElementById("user-display");
    if(el) el.innerHTML = `<i class='fa-regular fa-user'></i> ${nome.toUpperCase()}`;
    
    // Mostra link admin se necessario (privilegi 1 = Admin)
    const adminLink = document.getElementById("admin-link");
    if(adminLink && operatoreCorrente && operatoreCorrente.privilegi == 1) {
        adminLink.classList.remove("hidden");
        adminLink.style.display = "block"; // Forza visualizzazione
    }
}