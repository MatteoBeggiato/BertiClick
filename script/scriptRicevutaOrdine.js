document.addEventListener('DOMContentLoaded', () => {
    
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");

    const errorContainer = document.getElementById("error-msg");
    const mainContainer = document.getElementById("main-container");

    if (!id) {
        if(errorContainer) errorContainer.innerText = "ID ordine mancante nell'URL.";
        return;
    }

    fetch(`https://mtbg.altervista.org/sagra/api_ordine.php?id=${id}`)
    .then(response => {
        if (!response.ok) throw new Error("Errore nella risposta del server");
        return response.json();
    })
    .then(data => {
        if (data.error) {
            if(errorContainer) errorContainer.innerText = data.error;
            return;
        }

        if(mainContainer) { mainContainer.style.display = "flex"; document.body.style.display = "flex"; }

        // --- DATI COMUNI ---
        document.getElementById("cliente-numero-ordine").textContent = `#${data.IDOrdine}`;
        document.getElementById("cameriere-numero-ordine").textContent = `#${data.IDOrdine}`;
        
        const nomeCliente = data.Cliente || "Tavolo";
        document.getElementById("cliente-nome").innerHTML = `Cliente: <strong>${nomeCliente}</strong>`;
        document.getElementById("cliente-data").innerText = data.DataOrdine || "";
        document.getElementById("cameriere-nome").innerText = nomeCliente.toUpperCase();

        if (data.Totale) {
            document.getElementById("cliente-totale").innerText = `TOTALE: € ${parseFloat(data.Totale).toFixed(2)}`;
        }

        // --- GESTIONE CODICE RECENSIONE TELEGRAM ---
        const telegramContainer = document.getElementById("telegram-container");
        const codiceElement = document.getElementById("codice-recensione");

        // Verifica se il database ha restituito un codice (non null e non zero)
        if (data.CodTelegram && data.CodTelegram != 0) {
            telegramContainer.style.display = "block";
            
            // Aggiungiamo un # davanti per stile, se ti piace
            codiceElement.innerText = data.CodTelegram; 
        } else {
            // Se non c'è codice, nascondiamo il box per non occupare spazio inutile
            telegramContainer.style.display = "none";
        }

        // --- NOTE ---
        if(data.Note && data.Note !== "---" && data.Note.trim() !== "") {
            document.getElementById("cliente-note-generali").innerHTML = `<strong>Note Ordine:</strong> ${data.Note}`;
            const cameriereNote = document.getElementById("cameriere-note-generali");
            cameriereNote.style.display = "block";
            cameriereNote.innerText = `⚠️ NOTE: ${data.Note}`;
        }

        // --- RENDERING TABELLE ---
        const clientSectionsContainer = document.getElementById("cliente-sezioni");
        const waiterListContainer = document.getElementById("cameriere-lista");

        const renderClientTable = (title, items) => {
            if (!items || items.length === 0) return;
            const sectionDiv = document.createElement("div");
            let rows = items.map(item => `
                <tr>
                    <td class="col-qty">${item.quantita}</td>
                    <td>
                        <b>${item.descrizione}</b>
                        ${item.nota ? `<span class="item-note">${item.nota}</span>` : ''}
                    </td>
                    <td class="col-price">€${parseFloat(item.prezzo).toFixed(2)}</td>
                </tr>
            `).join('');
            sectionDiv.innerHTML = `<div class="section-title">${title}</div><table><thead><tr><th class="col-qty">Q.</th><th>Descrizione</th><th class="col-price">Prezzo</th></tr></thead><tbody>${rows}</tbody></table>`;
            clientSectionsContainer.appendChild(sectionDiv);
        };

        const renderWaiterList = (title, items) => {
            if (!items || items.length === 0) return;
            const header = document.createElement("div");
            header.className = "section-title";
            header.style.marginTop = "15px";
            header.innerText = title;
            waiterListContainer.appendChild(header);
            items.forEach(item => {
                const div = document.createElement("div");
                div.className = "waiter-item";
                div.innerHTML = `<span class="qty-circle">${item.quantita}</span>${item.descrizione.toUpperCase()}${item.nota ? `<br><span class="waiter-note-box">${item.nota}</span>` : ''}`;
                waiterListContainer.appendChild(div);
            });
        };

        renderClientTable("Portate", data.portate);
        renderWaiterList("Portate", data.portate);
        renderClientTable("Bevande", data.bevande);
        renderWaiterList("Bevande", data.bevande);
        renderClientTable("Varie", data.varie);
        renderWaiterList("Varie", data.varie);

       

    })
    .catch(error => {
        if(errorContainer) errorContainer.innerText = "Errore: " + error.message;
        console.error("Errore:", error);
    });
});

// Aggiungi questo in fondo al file scriptRicevutaOrdine.js

// Gestione della chiusura automatica o manuale
window.onafterprint = function() {
    // Opzionale: decommenta la riga sotto se vuoi che si chiuda da solo dopo aver stampato
    // window.close(); 
};

// Se window.close() fallisce (comune in alcune WebView Android), 
// proviamo a tornare indietro nella cronologia
const originalClose = window.close;
window.close = function() {
    originalClose();
    setTimeout(() => {
        if (!window.closed) {
            window.history.back();
        }
    }, 500);
};

function adattaRicevutaAlloSchermo() {
    const container = document.getElementById("main-container");
    if (!container || container.style.display === "none") return;

    const larghezzaReale = container.offsetWidth;
    const larghezzaDisponibile = window.innerWidth - 40; 

    // Scaliamo solo in base alla larghezza per garantire leggibilità
    let scalaFinale = larghezzaDisponibile / larghezzaReale;

    if (scalaFinale > 1) scalaFinale = 1;

    container.style.transform = `scale(${scalaFinale})`;
    
    // Se il foglio scalato è più alto dello schermo, il body (con overflow-y: auto)
    // permetterà naturalmente lo scorrimento.
}

// Chiamata esplicita dopo che i dati sono stati caricati e il display è diventato flex
// (Aggiungi questa riga nel tuo .then() dopo che mainContainer.style.display = "flex")
// setTimeout(adattaRicevutaAlloSchermo, 50);

// Eseguiamo l'adattamento all'avvio e ogni volta che cambia la dimensione della finestra
window.addEventListener('load', adattaRicevutaAlloSchermo);
window.addEventListener('resize', adattaRicevutaAlloSchermo);

// Aggiungi questo in fondo a scriptRicevutaOrdine.js
window.addEventListener('message', (event) => {
    if (event.data === 'print') {
        window.focus();
        window.print();
    }
});