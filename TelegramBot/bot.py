import telebot
import requests
import os
from datetime import datetime
from telebot import types

# Configurazione - Inserisci il tuo Token qui
TOKEN = os.environ.get('TELEGRAM_BOT_TOKEN', "7693942163:AAHINA6tiSX_2N2KSr7RRoxm-0C741KXD-I")
API_URL = "http://mtbg.altervista.org/sagra/api_telegram.php"

bot = telebot.TeleBot(TOKEN)
user_states = {}

class States:
    ATTESA_CODICE = 1
    ATTESA_VOTO = 2
    ATTESA_RECENSIONE = 3

# --- COMANDI BASE ---

@bot.message_handler(commands=['start', 'help'])
def send_welcome(message):
    help_text = (
        "🍻 <b>Sagra di San Mariano - Bot Ufficiale</b> 🍻\n"
        "-------------------------------------\n"
        "/collega - Associa un ordine tramite codice\n"
        "/scollega - Disassocia un ordine da questo account\n"
        "/dettagli - Visualizza lo scontrino digitale\n"
        "/recensione - Lascia un voto e un commento\n"
        "/rimuovi_recensione - Cancella una tua recensione\n"
        "/help - Mostra questa guida"
    )
    bot.send_message(message.chat.id, help_text, parse_mode='html')

# --- GESTIONE ORDINI (COLLEGA/SCOLLEGA) ---

@bot.message_handler(commands=['collega'])
def start_collega(message):
    bot.send_message(message.chat.id, "🔢 Inserisci il codice ordine (CodTelegram):", 
                     reply_markup=telebot.types.ForceReply(selective=True))
    user_states[message.chat.id] = States.ATTESA_CODICE

@bot.message_handler(func=lambda m: user_states.get(m.chat.id) == States.ATTESA_CODICE)
def handle_codice(message):
    chat_id = message.chat.id
    try:
        res = requests.get(API_URL, params={'codice': message.text.strip(), 'id_chat': chat_id}, timeout=10).json()
        if res.get("success"):
            bot.send_message(chat_id, "✅ Ordine collegato correttamente!")
        else:
            bot.send_message(chat_id, f"❌ Errore: {res.get('error', 'Codice non valido')}")
    except:
        bot.send_message(chat_id, "⚠️ Errore di comunicazione con il server.")
    finally:
        user_states.pop(chat_id, None)

@bot.message_handler(commands=['scollega'])
def inizia_scollega(message):
    try:
        res = requests.get(API_URL, params={'action': 'lista_ordini_chat', 'id_chat': message.chat.id}).json()
        if res.get("success") and res.get("ordini"):
            markup = types.InlineKeyboardMarkup()
            for o in res['ordini']:
                markup.add(types.InlineKeyboardButton(text=f"❌ Scollega #{o['IDOrdine']}", callback_data=f"unl_{o['IDOrdine']}"))
            bot.send_message(message.chat.id, "🔌 Seleziona l'ordine da rimuovere:", reply_markup=markup)
        else:
            bot.send_message(message.chat.id, "Nessun ordine collegato trovato.")
    except:
        bot.send_message(message.chat.id, "⚠️ Errore API.")

@bot.callback_query_handler(func=lambda call: call.data.startswith('unl_'))
def esegui_scollega(call):
    id_o = call.data.split('_')[1]
    requests.post(API_URL, data={'action': 'scollega_ordine', 'id_chat': call.message.chat.id, 'id_ordine': id_o})
    bot.edit_message_text(f"✅ Ordine #{id_o} scollegato.", call.message.chat.id, call.message.message_id)

# --- VISUALIZZAZIONE DETTAGLI (RAGGRUPPATI) ---

@bot.message_handler(commands=['dettagli'])
def mostra_dettagli(message):
    try:
        res = requests.get(API_URL, params={'action': 'lista_ordini_chat', 'id_chat': message.chat.id}).json()
        if res.get("ordini"):
            markup = types.InlineKeyboardMarkup()
            for o in res['ordini']:
                markup.add(types.InlineKeyboardButton(text=f"📋 Dettagli #{o['IDOrdine']}", callback_data=f"det_{o['IDOrdine']}"))
            bot.send_message(message.chat.id, "Scegli l'ordine per vedere lo scontrino:", reply_markup=markup)
        else:
            bot.send_message(message.chat.id, "Nessun ordine collegato.")
    except:
        bot.send_message(message.chat.id, "⚠️ Errore caricamento lista.")

@bot.callback_query_handler(func=lambda call: call.data.startswith('det_'))
def esegui_dettagli(call):
    try:
        res = requests.get(API_URL, params={'action': 'dettagli_ordine', 'id_ordine': call.data.split('_')[1]}).json()
        if res.get("success"):
            o = res['ordine']
            msg = f"📋 <b>Scontrino Ordine #{o['id']}</b>\n"
            msg += f"💰 Totale: <b>€{o['totale']}</b>\n"
            msg += "-------------------------------------\n\n"
            
            for cat, items in o['categorie'].items():
                if items:
                    msg += f"🔸 <b>{cat.upper()}</b>\n"
                    for i in items:
                        msg += f"  • {i['quantita']}x {i['nome']}\n"
                    msg += "\n"
            bot.send_message(call.message.chat.id, msg, parse_mode='html')
        else:
            bot.answer_callback_query(call.id, "Dettagli non trovati.")
    except:
        bot.answer_callback_query(call.id, "Errore tecnico.")
    bot.answer_callback_query(call.id)

# --- GESTIONE RECENSIONI (INSERIMENTO/RIMOZIONE) ---

@bot.message_handler(commands=['recensione'])
def inizia_recensione(message):
    try:
        res = requests.get(API_URL, params={'action': 'lista_ordini_chat', 'id_chat': message.chat.id}).json()
        if res.get("ordini"):
            markup = types.InlineKeyboardMarkup()
            for o in res['ordini']:
                r = requests.get(API_URL, params={'action': 'verifica_recensione', 'codice': o['CodTelegram']}).json()
                if not r.get("exists"):
                    markup.add(types.InlineKeyboardButton(text=f"✍️ Recensisci #{o['IDOrdine']}", callback_data=f"rec_{o['CodTelegram']}"))
            if not markup.keyboard:
                bot.send_message(message.chat.id, "Hai già recensito tutti i tuoi ordini! ✨")
                return
            bot.send_message(message.chat.id, "Seleziona l'ordine da valutare:", reply_markup=markup)
    except: pass

@bot.message_handler(commands=['rimuovi_recensione'])
def inizia_rimuovi_rec(message):
    try:
        res = requests.get(API_URL, params={'action': 'lista_ordini_chat', 'id_chat': message.chat.id}).json()
        if res.get("ordini"):
            markup = types.InlineKeyboardMarkup()
            for o in res['ordini']:
                r = requests.get(API_URL, params={'action': 'verifica_recensione', 'codice': o['CodTelegram']}).json()
                if r.get("exists"):
                    markup.add(types.InlineKeyboardButton(text=f"🗑 Cancella rec. #{o['IDOrdine']}", callback_data=f"delrec_{o['IDOrdine']}"))
            if not markup.keyboard:
                bot.send_message(message.chat.id, "Non hai ancora scritto recensioni.")
                return
            bot.send_message(message.chat.id, "Quale recensione vuoi eliminare?", reply_markup=markup)
    except: pass

@bot.callback_query_handler(func=lambda call: call.data.startswith('delrec_'))
def esegui_rimuovi_rec(call):
    id_o = call.data.split('_')[1]
    requests.post(API_URL, data={'action': 'rimuovi_recensione', 'id_ordine': id_o})
    bot.edit_message_text(f"🗑 Recensione dell'ordine #{id_o} eliminata.", call.message.chat.id, call.message.message_id)

@bot.callback_query_handler(func=lambda call: call.data.startswith('rec_'))
def sel_voto(call):
    user_states[call.message.chat.id] = {'state': States.ATTESA_VOTO, 'codice_ordine': call.data.split('_')[1]}
    markup = types.ReplyKeyboardMarkup(row_width=6, one_time_keyboard=True, resize_keyboard=True)
    markup.add(*[types.KeyboardButton(str(i)) for i in range(6)])
    bot.send_message(call.message.chat.id, "⭐ Dai un voto da 0 a 5:", reply_markup=markup)

@bot.message_handler(func=lambda m: user_states.get(m.chat.id, {}).get('state') == States.ATTESA_VOTO)
def handle_voto(message):
    user_states[message.chat.id]['voto'] = message.text
    user_states[message.chat.id]['state'] = States.ATTESA_RECENSIONE
    bot.send_message(message.chat.id, "✍️ Scrivi ora il tuo commento:", reply_markup=types.ReplyKeyboardRemove())

@bot.message_handler(func=lambda m: user_states.get(m.chat.id, {}).get('state') == States.ATTESA_RECENSIONE)
def handle_testo_rec(message):
    s = user_states[message.chat.id]
    requests.post(API_URL, data={
        'action': 'salva_recensione', 
        'codice': s['codice_ordine'], 
        'voto': s['voto'], 
        'testo': message.text, 
        'data': datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    })
    bot.send_message(message.chat.id, "🌟 Grazie! La tua recensione è stata salvata.")
    user_states.pop(message.chat.id, None)

if __name__ == '__main__':
    print("🤖 Bot in esecuzione...")
    bot.infinity_polling()