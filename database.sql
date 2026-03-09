CREATE TABLE Portata
(
    IDPortata INT AUTO_INCREMENT PRIMARY KEY,
    Descrizione VARCHAR(100),
    Prezzo DECIMAL(6,2),
    Categoria VARCHAR(50),
    Disponibile SMALLINT DEFAULT 1,
    Allergeni VARCHAR(500)
);

CREATE TABLE BuonoSconto 
(
    IDBuono INT AUTO_INCREMENT PRIMARY KEY,
    Codice VARCHAR(50) UNIQUE NOT NULL,
    Tipo VARCHAR(20) NOT NULL, -- Valori previsti: 'FISSO' o 'PERCENTUALE'
    Valore DECIMAL(8,2) NOT NULL,
    SpesaMinima DECIMAL(8,2) DEFAULT 0.00,
    LimiteUtilizzi INT DEFAULT NULL, -- Se NULL, il buono è illimitato
    UtilizziAttuali INT DEFAULT 0,
    DataInizio DATETIME DEFAULT CURRENT_TIMESTAMP,
    DataScadenza DATETIME DEFAULT NULL,
    Attivo SMALLINT DEFAULT 1,
    Note VARCHAR(500) DEFAULT NULL
);

CREATE TABLE Ordine
(
    IDOrdine INT AUTO_INCREMENT PRIMARY KEY,
    Cliente VARCHAR(100),
    DataOrdine DATETIME DEFAULT CURRENT_TIMESTAMP,
    Note VARCHAR(500) DEFAULT NULL,
    Asporto BOOLEAN DEFAULT FALSE,
    Totale DECIMAL(8,2) DEFAULT 0,
    Pagato SMALLINT DEFAULT 0,
    CodTelegram INT UNIQUE,
    OperatoreInserimento VARCHAR(50), 
    OperatorePagamento VARCHAR(50)
);

CREATE TABLE Operatore
(
    Username VARCHAR (50) PRIMARY KEY,
    Nome VARCHAR(50),
    Cognome VARCHAR(50),
    Password VARCHAR(100),
    Privilegi INT DEFAULT 0
);

CREATE TABLE PreferenzeUtente (
    Username VARCHAR(50),
    Pagina VARCHAR(50) DEFAULT 'cassa',
    ColoreAccento VARCHAR(7) DEFAULT '#1E293B',
    Tema VARCHAR(10) DEFAULT 'system',
    FontSize INT DEFAULT 16,
    Layout VARCHAR(10) DEFAULT 'grid',
    Colonne VARCHAR(10) DEFAULT 'auto',
    Densita VARCHAR(10) DEFAULT 'normal',
    SidebarW INT DEFAULT 260,
    CartW INT DEFAULT 380,
    SidebarGap INT DEFAULT 10,
    Ordinamento VARCHAR(20) DEFAULT 'index',
    Giacenze VARCHAR(20) DEFAULT 'all',
    PRIMARY KEY (Username, Pagina),
    FOREIGN KEY (Username) REFERENCES Operatore(Username) ON DELETE CASCADE
);

CREATE TABLE LogEventi (
    IDLog INT AUTO_INCREMENT PRIMARY KEY,
    IDOrdine INT NOT NULL,
    Operatore VARCHAR(50),
    Azione VARCHAR(50), -- Es: 'PAGAMENTO', 'ANNULLO_PAGAMENTO', 'CREAZIONE'
    DataEvento DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (IDOrdine) REFERENCES Ordine(IDOrdine) ON DELETE CASCADE
);

CREATE TABLE OrdinePortata
(
    IDOrdine INT,
    Riga INT,
    IDPortata INT,
    Portata VARCHAR(100),
    Quantita INT DEFAULT 0,
    Prezzo DECIMAL(6,2) DEFAULT 0,
    Nota VARCHAR(500) DEFAULT NULL,
    PRIMARY KEY(IDOrdine, Riga),
    FOREIGN KEY (IDOrdine) REFERENCES Ordine(IDOrdine),
    FOREIGN KEY (IDPortata) REFERENCES Portata(IDPortata)
);

CREATE TABLE ChatOrdine (
    IDChat BIGINT NOT NULL,
    IDOrdine INT NOT NULL,
    PRIMARY KEY (IDChat),
    FOREIGN KEY (IDOrdine) REFERENCES Ordine(IDOrdine)
);

CREATE TABLE Recensioni (
    IDRecensione INT AUTO_INCREMENT PRIMARY KEY,
    IDOrdine INT,
    Voto INT CHECK(Voto >= 0 AND Voto <= 5),
    Testo TEXT,
    Data DATETIME,
    FOREIGN KEY (IDOrdine) REFERENCES Ordine(IDOrdine)
);

-- PRIMI PIATTI --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
("Gnocchi all'olio", 6.00, "Primo"),
("Gnocchi al pomodoro", 6.00, "Primo"),
("Gnocchi al ragù", 7.00, "Primo"),
("Gnocchi all'amatriciana", 7.00, "Primo"),
("Bigoli all'olio", 6.00, "Primo"),
("Bigoli al pomodoro", 6.00, "Primo"),
("Bigoli al ragù", 7.00, "Primo"),
("Bigoli all'amatriciana", 7.00, "Primo"),
("Fettuccine all'olio", 6.00, "Primo"),
("Fettuccine al pomodoro", 6.00, "Primo"),
("Fettuccine al ragù", 7.00, "Primo"),
("Fettuccine all'amatriciana", 7.00, "Primo");

-- SECONDI PIATTI --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
("Pollo (1/4) + polenta (2pz)", 8.50, "Secondo"),
("Ossetti (3pz) + polenta (2pz)", 8.50, "Secondo"),
("Grigliata mista + polenta (2pz)", 11.00, "Secondo"),
("Salsicce (2pz) + polenta (2pz)", 8.00, "Secondo"),
("Spezzatino di cavallo + polenta (2pz)", 11.00, "Secondo"),
("Costata di cavallo + polenta (2pz)", 12.00, "Secondo"),
("Costata di Sorana + polenta (2pz)", 12.00, "Secondo"),
("Baccalà alla vicentina + polenta", 12.00, "Secondo"),
("Menù Baby (Pollo + patatine)", 6.50, "Secondo"),
("Menù Baby (Salsiccia + patatine)", 6.50, "Secondo"),
("Polenta in più (3pz)", 0.70, "Secondo"),
("Pane (1pz)", 0.50, "Secondo");

-- CONTORNI --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
("Patatine fritte", 3.20, "Contorno"),
("Insalata mista", 3.00, "Contorno"),
("Fagioli (senza cipolla)", 3.00, "Contorno"),
("Fagioli (con cipolla)", 3.00, "Contorno"),
("Pomodori (senza cipolla)", 3.00, "Contorno"),
("Pomodori (con cipolla)", 3.00, "Contorno"),
("Pomodori e Fagioli", 3.00, "Contorno"),
('Maionese', 0, 'Contorno'),
('Ketchup', 0, 'Contorno');

-- BEVANDE --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
("Vino rosso (1L)", 6.00, "Bevande"),
("Vino rosso (1/2L)", 3.50, "Bevande"),
("Vino bianco (1L)", 6.00, "Bevande"),
("Vino bianco (1/2L)", 3.50, "Bevande"),
("Rabosello in caraffa (1L)", 7.00, "Bevande"),
("Rabosello in caraffa (1/2L)", 4.00, "Bevande"),
("Prosecco in caraffa (1L)", 7.00, "Bevande"),
("Prosecco in caraffa (1/2L)", 4.00, "Bevande"),
("Acqua gasata (1/2L)", 1.00, "Bevande"),
("Acqua naturale (1/2L)", 1.00, "Bevande"),
("Lattina Coca Cola", 2.80, "Bevande"),
("Lattina Fanta", 2.80, "Bevande"),
("Lattina The Pesca", 2.80, "Bevande"),
("Lattina The Limone", 2.80, "Bevande"),
("Lattina Acqua Brillante", 2.80, "Bevande"),
("Birra Bionda (0.3)", 3.50, "Bevande");

-- VARIE --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
("Dolce in fetta", 3.50, "Varie"),
("Sorbetto", 3.00, "Varie"),
("Caffè", 1.30, "Varie");

-- SENZA CATEGORIA --
INSERT INTO Portata(Descrizione, Prezzo) VALUES
('Coperto', 1.00),
('Asporto', 0.00);


-- UTOPIAN FESTIVAL --
-- Panini --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
('Utopian', 8, 'Panini'),
('Bunker', 8, 'Panini'),
('Pepper', 8, 'Panini'),
('Pulled', 8, 'Panini');

-- Pinse --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
('Margherita', 6, 'Pinse'),
('Patatosa', 7, 'Pinse'),
('Diavola', 7, 'Pinse');

-- Contorni --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
('Patatine Fritte', 3, 'Contorni'),
('Maionese', 0, 'Contorni'),
('Ketchup', 0, 'Contorni');

-- Bevande --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
('Acqua Naturale', 1, 'Bevande'),
('Acqua Frizzante', 1, 'Bevande'),
('Coca-Cola', 3, 'Bevande'),
('Tonica', 3, 'Bevande'),
('Fanta', 2.50, 'Bevande'),
('The Limone', 2.50, 'Bevande'),
('The Pesca', 2.50, 'Bevande'),
('Prosecco Bicchiere', 2, 'Bevande'),
('Prosecco Caraffa', 7, 'Bevande'),
('Spritz Bicchiere', 4, 'Bevande'),
('Spritz Caraffa', 15, 'Bevande'),
('Birra Bionda', 4, 'Bevande'),
('Birra Rossa', 5, 'Bevande');

-- Drinks --
INSERT INTO Portata(Descrizione, Prezzo, Categoria) VALUES
('Gin Lemon', 8, 'Drinks'),
('Gin Tonic', 8, 'Drinks'),
('Jager Bomb', 8, 'Drinks'),
('Cuba Libre', 8, 'Drinks');
